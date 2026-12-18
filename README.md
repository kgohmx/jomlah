# JomLah

[Open JomLah](https://kgohmx.github.io/jamlah/) to check the Woodlands Causeway and Tuas Second Link before travelling between Singapore and Johor Bahru.

## Plan a crossing

- **Traffic** — Switch between five timestamped [LTA cameras](https://onemotoring.lta.gov.sg/content/onemotoring/home.html). JomLah remembers your preferred view for each checkpoint. Direction links open Google Maps. The main views show [Jalanow](https://www.jalanow.com/johor-singapore-live-traffic-cam.htm) driving estimates in both directions when available. Check the image timestamp. Actual immigration waits vary. Estimates are read from timestamped images and expire after 30 minutes. The LTA images refresh independently.
- **Weather** — Compare Singapore’s station averages and general forecast with [Open-Meteo](https://open-meteo.com/) conditions for Johor Bahru. Use the [Singapore radar](https://www.weather.gov.sg/weather-rain-area-50km/) to replay the last two hours in five-minute steps.
- **Exchange rates** — The table shows SGD to MYR and its reciprocal using the indicative [Google Finance quote](https://www.google.com/finance/quote/SGD-MYR). Banks and shops may offer different prices.
- **Appearance** — The dashboard follows your device theme until you choose Light or Dark.

## Data updates

Times are in Singapore and Malaysia local time (UTC+8). The browser checks cameras every two minutes, looks for the latest radar frame every minute and updates Johor Bahru weather every 15 minutes while visible.

GitHub Actions schedules the Singapore weather report four times an hour. Runs can be delayed. The generator checks each currency quote after 12 hours and keeps the previous value if Google Finance is unavailable or its page format changes. Check the displayed timestamps before travelling.

## Run locally

Use Python 3.12 from the repository root. Install Tesseract OCR with English data for the optional crossing time collector.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python rain_watch.py
python crossing.py
python -m http.server 3000 --directory docs
```

Open [localhost:3000](http://localhost:3000/). To preview the last generated dashboard without updating the weather log, run just the server command.

## Maintain the site

Edit `dashboard.html` for the layout. The generator overwrites `docs/index.html` and appends weather observations to `data/rain_watch_log.csv`. The browser loads the styles and scripts from `docs/`. Currency extraction and caching live in `exchange.py`.

GitHub Pages serves `/docs` on `main`. To regenerate the dashboard manually, open **Actions → JomLah → Run workflow**. The workflow needs write access to commit the generated files.

## Singapore buses

Open [Singapore buses](docs/bus.html) over HTTPS or localhost. Choose location for the three nearest stops within 1 km, or search by name, road or five-digit code. Distances are straight-line estimates. The browser sends stop codes to [ArriveLah](https://github.com/cheeaun/arrivelah) and uses the [SG Bus Data directory](https://github.com/cheeaun/sgbusdata) derived from LTA. Directory coverage depends on upstream updates. A dash means no current estimate.

No project key is required. While visible, the page requests each displayed stop every 30 seconds (up to six scheduled calls per minute per tab). HTTP 429 pauses automatic arrivals until manual refresh. The shared proxy has no verified quota or reset schedule. For dedicated capacity, register at [LTA DataMall](https://datamall.lta.gov.sg/), configure AccountKey on a server, and proxy v3/BusArrival with the ArriveLah response format. Never put credentials in Pages assets.

The nearby flow follows [MyTransport.SG](https://apps.apple.com/sg/app/mytransport-sg/id1306661188) and [Singabus](https://apps.apple.com/us/app/singabus-bus-timing-mrt/id1044984870). Quick stop search follows [SG Bus Leh](https://apps.apple.com/us/app/sg-bus-leh/id6761675749).
