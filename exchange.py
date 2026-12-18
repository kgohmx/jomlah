"""Cache Google Finance currency quotes for the dashboard."""
from datetime import datetime, timezone
import json
import re

import requests

GOOGLE_URL = "https://www.google.com/finance/quote/{base}-MYR?hl=en"
REFRESH_SECONDS = 12 * 3600


def google_quote(page, base):
    # Match only the currency quote record, excluding charts and related pairs.
    match = re.search(
        r'"(SGD|USD) / MYR",3,null,\[([0-9.]+),[^\]]+\],null,[0-9.]+,null,null,null,'
        r'\[(\d{10})\],null,0,"[^"]+",\["\1","MYR"', page)
    if not match or match[1] != base or not 0 < float(match[2]) < 100:
        raise ValueError("Missing Google Finance currency quote")
    return {"rate": float(match[2]), "quoted": int(match[3])}


def refresh_google(path, base):
    now = int(datetime.now(timezone.utc).timestamp())
    try:
        previous = json.loads(path.read_text())
        if 0 <= now - int(previous["checked"]) < REFRESH_SECONDS:
            return
    except (OSError, ValueError, KeyError, TypeError):
        pass
    try:
        response = requests.get(GOOGLE_URL.format(base=base), timeout=10)
        response.raise_for_status()
        quote = google_quote(response.text, base)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(dict(quote, checked=now)) + "\n")
    except (requests.RequestException, ValueError, OSError) as error:
        print("Keeping last Google Finance quote:", error)
