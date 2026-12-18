"""
JomLah — NEA 2-hour forecast vs real rain-gauge readings, with checkpoint cameras.
Run with: pip install requests && python rain_watch.py
"""

import csv
import os
import json
import re
from datetime import datetime, timedelta, timezone

from html import escape
from pathlib import Path
import requests

from exchange import refresh_google

SGT = timezone(timedelta(hours=8))
LOG_PATH = "data/rain_watch_log.csv"
REPORT_PATH = "docs/index.html"
ICONS = [
    (["thunder"], "⛈️"),
    (["heavy rain", "moderate rain"], "🌧️"),
    (["rain", "shower", "drizzle"], "🌦️"),
    (["hazy", "mist", "fog"], "🌫️"),
    (["partly cloudy"], "⛅"),
    (["cloudy", "overcast"], "☁️"),
    (["fair", "sunny", "clear", "warm"], "☀️"),
]


def fetch(url):
    r = requests.get(url, timeout=15)
    r.raise_for_status()
    return r.json()["data"]


def pick(d, *keys):
    """NEA has changed field casing between camelCase and snake_case before —
    try each spelling in turn."""
    for k in keys:
        if k in d:
            return d[k]
    raise KeyError(f"none of {keys} found in {list(d.keys())}")


def icon_for(text):
    t = (text or "").lower()
    for keywords, icon in ICONS:
        if any(k in t for k in keywords):
            return icon
    return "❔"


def get_forecast():
    data = fetch("https://api-open.data.gov.sg/v2/real-time/api/two-hr-forecast")
    latest = data["items"][-1]
    area_meta = pick(data, "areaMetadata", "area_metadata")
    locations = {a["name"]: pick(a, "labelLocation", "label_location") for a in area_meta}

    areas = []
    for f in latest["forecasts"]:
        loc = locations.get(f["area"], {})
        areas.append({
            "name": f["area"],
            "text": f["forecast"],
            "icon": icon_for(f["forecast"]),
            "is_rain": any(k in f["forecast"].lower() for k in ("rain", "shower", "thunder", "drizzle")),
            "lat": loc.get("latitude"),
            "lon": loc.get("longitude"),
        })
    updated = latest.get("update_timestamp") or latest.get("timestamp")
    return updated, areas


def get_rainfall():
    data = fetch("https://api-open.data.gov.sg/v2/real-time/api/rainfall")
    latest = data["readings"][-1]
    stations = {s.get("id", s.get("deviceId")): s for s in data["stations"]}

    gauges = []
    for reading in latest["data"]:
        sid = reading.get("stationId", reading.get("station_id"))
        s = stations.get(sid, {})
        loc = s.get("location", s.get("labelLocation", {}))
        gauges.append({
            "name": s.get("name", sid),
            "mm": reading["value"],
            "wet": reading["value"] > 0.2,
            "lat": loc.get("latitude"),
            "lon": loc.get("longitude"),
        })
    return latest.get("timestamp"), gauges


def get_station_readings(url):
    """Shared logic for air-temperature and relative-humidity, which use the
    same station/reading shape as rainfall."""
    data = fetch(url)
    latest = data["readings"][-1]
    values = [reading["value"] for reading in latest["data"]]
    return latest.get("timestamp"), values


def get_temperature():
    return get_station_readings("https://api-open.data.gov.sg/v2/real-time/api/air-temperature")


def get_humidity():
    return get_station_readings("https://api-open.data.gov.sg/v2/real-time/api/relative-humidity")


def get_lightning_count():
    """Returns how many strikes were recorded in the last 30 minutes.
    Best-effort — NEA's lightning feed schema is less predictable than the
    others, so any parsing issue here just results in 0 rather than a crash."""
    try:
        data = fetch("https://api-open.data.gov.sg/v2/real-time/api/lightning")
        latest = data["records"][-1]
        cutoff = datetime.now(SGT) - timedelta(minutes=30)
        count = 0
        for reading in latest.get("readings", []):
            for feature in reading.get("features", []):
                ts = feature.get("properties", {}).get("datetime")
                if ts:
                    t = datetime.fromisoformat(ts.replace("Z", "+00:00")).astimezone(SGT)
                    if t >= cutoff:
                        count += 1
        return count
    except Exception:
        return 0


RAIN_CHANCE = [
    (["thunder", "rain", "shower", "drizzle"], "High"),
    (["cloudy", "overcast", "hazy", "mist", "fog"], "Medium"),
    (["fair", "sunny", "clear", "warm", "partly cloudy"], "Low"),
]


def get_current_weather():
    """24-hour general outlook + live average temperature/humidity, for a
    'right now' summary for Singapore. Best-effort: if
    any piece fails, that piece is just skipped rather than breaking the report."""
    try:
        outlook_data = fetch("https://api-open.data.gov.sg/v2/real-time/api/twenty-four-hr-forecast")
        general = outlook_data["records"][-1]["general"]
        outlook = {
            "forecast": general["forecast"]["text"],
            "temp_low": general["temperature"]["low"],
            "temp_high": general["temperature"]["high"],
            "humidity_low": general["relativeHumidity"]["low"],
            "humidity_high": general["relativeHumidity"]["high"],
        }
    except Exception as e:
        print(f"  24hr outlook fetch failed (non-fatal): {e}")
        outlook = None

    try:
        _, temps = get_temperature()
        avg_temp = round(sum(temps) / len(temps), 1) if temps else None
    except Exception as e:
        print(f"  air temperature fetch failed (non-fatal): {e}")
        avg_temp = None

    try:
        _, humidities = get_humidity()
        avg_humidity = round(sum(humidities) / len(humidities)) if humidities else None
    except Exception as e:
        print(f"  humidity fetch failed (non-fatal): {e}")
        avg_humidity = None

    return outlook, avg_temp, avg_humidity


def log_run(areas, gauges, forecast_time, rainfall_time):
    os.makedirs(os.path.dirname(LOG_PATH), exist_ok=True)
    is_new = not os.path.exists(LOG_PATH)
    with open(LOG_PATH, "a", newline="") as f:
        w = csv.writer(f)
        if is_new:
            w.writerow(["logged_at", "forecast_updated", "rainfall_updated",
                        "areas_total", "areas_rain", "gauges_total", "gauges_wet"])
        w.writerow([datetime.now(SGT).isoformat(timespec="seconds"), forecast_time, rainfall_time,
                    len(areas), sum(a["is_rain"] for a in areas),
                    len(gauges), sum(g["wet"] for g in gauges)])


def build_report(lightning_count, outlook, avg_temp, avg_humidity):
    refresh_google(Path(REPORT_PATH).with_name("sgd-myr.json"))
    update_fuel_prices()
    template = Path(__file__).with_name("dashboard.html").read_text(encoding="utf-8")
    html = template.format(
        icon=icon_for(outlook["forecast"]) if outlook else "",
        temperature=f"{avg_temp}°C" if avg_temp is not None else "",
        forecast=escape(outlook["forecast"]) if outlook else "Singapore",
        humidity=f"{avg_humidity}% humidity · " if avg_humidity is not None else "",
        updated=datetime.now(SGT).strftime("%d %b, %H:%M"),
        alert=(f'<p class="alert">Lightning strikes in the last 30 minutes: {lightning_count}. '
               'Suspend outdoor activities.</p>') if lightning_count else "",
    )
    Path(REPORT_PATH).parent.mkdir(parents=True, exist_ok=True)
    Path(REPORT_PATH).write_text(html, encoding="utf-8")


def update_fuel_prices():
    """Cache latest Singapore RON95 and Malaysia RON97 pump prices."""
    path = Path(REPORT_PATH).with_name("fuel-prices.json")
    try:
<<<<<<< HEAD
        page = requests.get("https://carma.sg/tools/petrol-prices", timeout=15)
        page.raise_for_status()
        # Parse the semantic table rows. The summary markup and prose can change
        # independently of the grade/price cells used for the comparison.
=======
        page = requests.get("https://carsnap.sg/fuel-price", timeout=15,
                            headers={"User-Agent": "Mozilla/5.0 JomLah/1.0"})
        page.raise_for_status()
        # Parse each source's price table by row labels. Prices may change
        # independently of surrounding page copy.
>>>>>>> 1989e0b (Fix fuel prices and phone location flow)
        from html.parser import HTMLParser

        class PriceRows(HTMLParser):
            def __init__(self):
                super().__init__()
                self.rows, self.row, self.cell, self.parts = [], None, None, []
            def handle_starttag(self, tag, attrs):
                if tag == "tr": self.row = []
                elif tag in ("th", "td") and self.row is not None: self.cell, self.parts = tag, []
            def handle_data(self, data):
                if self.cell is not None: self.parts.append(data)
            def handle_endtag(self, tag):
                if tag == self.cell:
                    self.row.append((self.cell, " ".join(self.parts).strip()))
                    self.cell, self.parts = None, []
                elif tag == "tr" and self.row is not None:
                    self.rows.append(self.row)
                    self.row = None
<<<<<<< HEAD
        parser = PriceRows()
        parser.feed(page.text)
        parsed = {}
        for row in parser.rows:
            if not row or row[0][0] != "th": continue
            grade = re.fullmatch(r"RON\s*(95|97)", row[0][1], re.I)
            prices = [re.fullmatch(r"([0-9]+\.[0-9]{2})", value) for tag, value in row[1:] if tag == "td"]
            prices = [float(value[1]) for value in prices if value]
            if grade and len(prices) >= 2:
                parsed[grade[1]] = (prices[0], prices[1])
        rates = json.loads(Path(REPORT_PATH).with_name("sgd-myr.json").read_text())
        if "95" not in parsed or "97" not in parsed or rates["rate"] <= 0:
            raise ValueError("Petrol price data format changed")
        # Carma's tables have a fixed grade-specific shape. The RON95 row lists
        # SG operator prices. Malaysia's RON97 row gives MYR then converted SGD.
        singapore_sgd = min(parsed["95"])
        malaysia_myr = parsed["97"][0]
=======
        sg_parser = PriceRows()
        sg_parser.feed(page.text)
        sg_prices = []
        for row in sg_parser.rows:
            if row and row[0][0] == "td" and row[0][1] == "95":
                sg_prices = [float(value) for tag, value in row[1:]
                             if tag == "td" and re.fullmatch(r"[0-9]+\.[0-9]{2}", value)]
                break
        my_page = requests.get("https://carma.sg/tools/petrol-prices", timeout=15,
                               headers={"User-Agent": "Mozilla/5.0"})
        my_page.raise_for_status()
        my_parser = PriceRows()
        my_parser.feed(my_page.text)
        malaysia_myr = malaysia_sgd = None
        for row in my_parser.rows:
            if row and row[0][0] == "th" and re.fullmatch(r"RON\s*97", row[0][1], re.I):
                values = [float(value) for tag, value in row[1:]
                          if tag == "td" and re.fullmatch(r"[0-9]+\.[0-9]{2}", value)]
                if len(values) >= 2:
                    malaysia_myr, malaysia_sgd = values[:2]
                    break
        rates = json.loads(Path(REPORT_PATH).with_name("sgd-myr.json").read_text())
        if not sg_prices or malaysia_myr is None or rates["rate"] <= 0:
            raise ValueError("Petrol price data format changed")
        singapore_sgd = min(sg_prices)
>>>>>>> 1989e0b (Fix fuel prices and phone location flow)
        checked = int(datetime.now(timezone.utc).timestamp())

        data = {"checked": checked, "source": "Carsnap and Carma", "prices": [
            {"label": "Singapore RON 95", "currency": "S$", "price": singapore_sgd},
            {"label": "Malaysia RON 97", "currency": "RM", "price": malaysia_myr}],
            "exchange_sgd_myr": rates["rate"], "malaysia_sgd": malaysia_sgd}
        path.write_text(json.dumps(data) + "\n", encoding="utf-8")
    except (requests.RequestException, OSError, ValueError, KeyError) as error:
        print("Keeping last fuel prices:", error)


def main():
    forecast_time, areas = get_forecast()
    rainfall_time, gauges = get_rainfall()
    lightning_count = get_lightning_count()
    outlook, avg_temp, avg_humidity = get_current_weather()

    log_run(areas, gauges, forecast_time, rainfall_time)
    build_report(lightning_count, outlook, avg_temp, avg_humidity)

    print(f"Forecast: {len(areas)} towns, {sum(a['is_rain'] for a in areas)} showing rain")
    print(f"Gauges: {len(gauges)} stations, {sum(g['wet'] for g in gauges)} currently wet")
    print(f"Lightning strikes in last 30 min: {lightning_count}")
    print(f"Current weather: {outlook}, avg temp {avg_temp}, avg humidity {avg_humidity}")
    print(f"Report: {os.path.abspath(REPORT_PATH)}")


if __name__ == "__main__":
    main()
