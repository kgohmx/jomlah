"""Build the BAS.MY Johor Bahru timetable with Python 3.12."""
import csv
import io
import json
import sys
import urllib.request
import zipfile
from pathlib import Path

URL = "https://api.data.gov.my/gtfs-static/mybas-johor/"


def build(feed):
    def rows(name):
        with feed.open(name + ".txt") as raw:
            yield from csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig"))

    # Reject changes to the service model until we can interpret them safely.
    if {"frequencies.txt", "calendar_dates.txt"}.intersection(feed.namelist()):
        raise ValueError("Review new GTFS service rules")
    calendar = next(r for r in rows("calendar") if r["service_id"] == "ALLDAY")
    if any(calendar[d] != "1" for d in "monday tuesday wednesday thursday friday saturday sunday".split()):
        raise ValueError("ALLDAY no longer daily")
    routes = {r["route_id"]: r["route_short_name"] for r in rows("routes")}
    trips = {}
    for r in rows("trips"):
        if r["service_id"] != "ALLDAY":
            raise ValueError("Review new service calendar")
        trips[r["trip_id"]] = routes[r["route_id"]] + " · " + r["trip_headsign"]
    stops = {}
    for r in rows("stops"):
        stop = dict(code=r["stop_code"] or r["stop_id"], name=r["stop_name"],
                    lat=float(r["stop_lat"]), lon=float(r["stop_lon"]), times={})
        road, separator, _ = r.get("stop_desc", "").partition("- Johor ")
        if separator and road.startswith(("Jalan ", "Lebuhraya ", "Persiaran ")):
            stop["road"] = road.strip()
        stops[r["stop_id"]] = stop
    for r in rows("stop_times"):
        if r["pickup_type"] == "1":
            continue
        h, m, s = map(int, r["arrival_time"].split(":"))
        if h >= 48:
            raise ValueError("Unexpected service day")
        key = trips[r["trip_id"]]
        stops[r["stop_id"]]["times"].setdefault(key, []).append(h*3600 + m*60 + s)
    active = [stop for stop in stops.values() if stop["times"]]
    if not active:
        raise ValueError("No stops")
    return dict(start=calendar["start_date"], end=calendar["end_date"], stops=active)


if __name__ == "__main__":
    source = sys.argv[1] if len(sys.argv) > 1 else io.BytesIO(urllib.request.urlopen(URL, timeout=45).read())
    with zipfile.ZipFile(source) as archive:
        data = build(archive)
    print(len(data["stops"]), data["start"], data["end"])
    Path("docs/jb.json").write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
