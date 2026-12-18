"""Extract dated estimates from the annotated Jalanow camera frames."""
from datetime import datetime, timedelta, timezone
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess

from PIL import Image, ImageFilter
import requests

SGT = timezone(timedelta(hours=8))
# Rectangles on the 1920 x 1080 frames, in JB, Singapore order.
REGIONS = {
    '2701': [(915, 220, 1655, 294), (1180, 942, 1920, 1014)],
    '4703': [(10, 361, 708, 431), (1140, 241, 1870, 311)],
}


def read_line(image, cutoff):
    mask = image.convert('L').point(lambda v: 0 if v >= cutoff else 255)
    mask = mask.filter(ImageFilter.MedianFilter(3))
    data = BytesIO()
    mask.save(data, format='PNG')
    return subprocess.run(['tesseract', 'stdin', 'stdout', '--psm', '7'],
                          input=data.getvalue(), capture_output=True,
                          check=True, timeout=6).stdout.decode().strip()


def minutes(text, destination):
    match = re.fullmatch(r'[^0-9]{0,5}(?:(\d)\s*hours?\s*)?(?:(\d{1,3})\s*mins?\s*)?to\s*' + destination, text, re.I)
    if not match:
        return None
    hours, mins = (int(v or 0) for v in match.groups())
    total = 60 * hours + mins
    if 0 < total <= 360 and (not hours or mins < 60):
        return total


def inspect_frame(frame, camera):
    if frame.size != (1920, 1080):
        raise ValueError('Unexpected camera resolution')
    stamp = read_line(frame.crop((1230, 0, 1910, 76)), 140)
    observed = datetime.strptime(stamp, '%d/%m/%Y %I:%M:%S %p').replace(tzinfo=SGT)
    if not timedelta(0) <= datetime.now(SGT) - observed < timedelta(minutes=30):
        raise ValueError('Old or invalid image timestamp')
    entry = dict(camera=camera, time=int(observed.timestamp()))
    for dest, box in zip(('JB','SG'), REGIONS[camera]):
        # Require agreement across at least two contrast settings.
        values = [minutes(read_line(frame.crop(box), n), dest) for n in (232,242,245,246,248)]
        for value in values:
            if not value:
                continue
            agree = values.count(value)
            # A single noisy digit should not override four matching readings.
            if agree >= 4 or (agree >= 2 and all(v in (None, value) for v in values)):
                entry[dest] = value
                break
    return entry


def collect(frames=None):
    path = Path('docs/crossings.json')
    cutoff = datetime.now(SGT).timestamp() - 30 * 60
    rows = json.loads(path.read_text()) if path.exists() else []
    history = {(r['camera'],r['time']): r for r in rows if r['time'] > cutoff}
    for camera in REGIONS:
        try:
            if frames is None:
                response = requests.get(f'https://g11.fgies.com/bucket2/{camera}.jpg',timeout=10)
                response.raise_for_status()
                source = BytesIO(response.content)
            else:
                source = frames[camera]
            with Image.open(source) as image:
                entry = inspect_frame(image, camera)
            print(entry)
            if 'JB' in entry or 'SG' in entry:
                history[camera,entry['time']] = entry
        except (requests.RequestException, OSError, ValueError, subprocess.SubprocessError) as error:
            print('Estimate unavailable',camera,error)
    path.write_text(json.dumps(sorted(history.values(),key=lambda row:row['time']))+'\n', encoding='utf-8')


if __name__ == '__main__':
    collect()
