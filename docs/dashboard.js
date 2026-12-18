'use strict';
(() => {
  const el = id => document.getElementById(id);
  const step = 300000;
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone:'Asia/Singapore', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'
  });
  const label = ms => clock.format(ms) + ' SGT';
  const delayed = ms => Date.now() - ms > 3 * step ? ' · Delayed' : '';
  const play = el('play'), slider = el('timeline'), times = el('times');
  let end, version = 0, playing = false, follow = true, timer;
  function load(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const timeout = setTimeout(reject, 8000);
      img.onload = () => { clearTimeout(timeout); resolve(img); };
      img.onerror = () => { clearTimeout(timeout); reject(); };
      img.src = url;
    });
  }
  function radar(ms) {
    const key = new Date(ms + 8*3600000).toISOString().replace(/\D/g,'').slice(0,12);
    return load('https://www.weather.gov.sg/files/rainarea/50km/v2/dpsri_70km_' + key + '0000dBR.dpsri.png');
  }
  function draw(img, ms) {
    img.id = 'rain';
    img.alt = 'Singapore rain radar at ' + label(ms);
    el('rain').replaceWith(img);
    el('stamp').textContent = label(ms) + (follow ? delayed(ms) : ' · Replay');
    el('notice').textContent = '2 hours to ' + label(end) + '.';
  }
  function stop() {
    clearTimeout(timer);
    playing = false;
    play.textContent = 'Play';
  }
  async function latest() {
    stop();
    follow = true;
    const token = ++version;
    el('notice').textContent = 'Checking for new observations…';
    const now = Math.floor(Date.now()/step)*step;
    for (let ms = now; ms >= now-6*step; ms -= step) {
      let img;
      try { img = await radar(ms); } catch { if (token !== version) return; continue; }
      if (token !== version) return;
      end = ms;
      times.replaceChildren();
      for (let i=0; i<=24; i++) {
        times.add(new Option(label(end-(24-i)*step).split(', ').pop().slice(0,5), i));
      }
      slider.value = times.value = '24';
      slider.disabled = times.disabled = play.disabled = false;
      draw(img, ms);
      return;
    }
    el('rain').hidden = true;
    el('stamp').textContent = 'Radar unavailable';
    el('notice').textContent = 'Try Latest again or open the official radar below.';
  }
  async function show(index) {
    follow = false;
    const token = ++version;
    slider.value = times.value = index;
    const ms = end-(24-index)*step;
    el('notice').textContent = 'Loading ' + label(ms) + '…';
    try {
      const img = await radar(ms);
      if (version !== token) return;
      draw(img, ms);
    } catch {
      if (version !== token) return;
      el('rain').hidden = true;
      el('stamp').textContent = label(ms) + ' · Missing';
      el('notice').textContent = 'No image available for this time.';
    }
    if (playing) {
      if (index === 24) stop();
      else timer = setTimeout(() => show(index+1), 850);
    }
  }
  slider.oninput = times.onchange = e => { stop(); show(+e.target.value); };
  play.onclick = () => {
    if (playing) return stop();
    playing = true;
    play.textContent = 'Pause';
    show((+slider.value+1)%25);
  };
  el('latest').onclick = latest;
  latest();
  setInterval(() => { if (follow && !document.hidden) latest(); }, 60000);

  document.querySelectorAll('.switch').forEach(group => {
    const cards = group.closest('section').querySelectorAll('.cams article[data-camera]');
    const buttons = [...group.children];
    const key = 'rain-watch.camera.' + cards[0].dataset.camera;
    function select(id) {
      buttons.forEach((item, i) => {
        const selected = cards[i].dataset.camera === id;
        cards[i].hidden = !selected;
        item.setAttribute('aria-pressed', String(selected));
      });
    }
    try {
      const saved = localStorage.getItem(key);
      if (saved && [...cards].some(card => card.dataset.camera === saved)) select(saved);
    } catch { /* Storage may be blocked in private browsing. */ }
    buttons.forEach((button, index) => {
      button.onclick = () => {
        const id = cards[index].dataset.camera;
        select(id);
        try { localStorage.setItem(key, id); } catch { /* Keep this session usable. */ }
      };
    });
  });

  async function cameras() {
    const button = el('refresh');
    if (button.disabled) return;
    button.disabled = true;
    let data = [];
    try {
      const response = await fetch('https://api.data.gov.sg/v1/transport/traffic-images',
        {cache:'no-store', signal:AbortSignal.timeout(12000)});
      data = (await response.json()).items[0].cameras;
    } catch { /* Show individual fallback messages below. */ }
    await Promise.all([...document.querySelectorAll('.cams article')].map(async card => {
      const caption = card.querySelector('span'), old = card.querySelector('img');
      try {
        const camera = data.find(c => String(c.camera_id) === card.dataset.camera);
        const ms = Date.parse(camera.timestamp);
        const img = await load(camera.image);
        caption.textContent = label(ms) + delayed(ms);
        img.alt = old.alt;
        old.replaceWith(img);
      } catch {
        old.hidden = true;
        caption.textContent = 'Camera unavailable';
      }
    }));
    button.disabled = false;
  }
  el('refresh').onclick = cameras;
  cameras();
  setInterval(() => { if (!document.hidden) cameras(); }, 120000);

  async function fuelPrices() {
    const box = el('fuel-prices');
    if (!box) return;
    try {
      const response = await fetch('fuel-prices.json', {cache:'no-store'});
      if (!response.ok) throw Error();
      const data = await response.json();
      box.replaceChildren();
      const table = document.createElement('table');
      table.innerHTML = '<thead><tr><th>Location / grade</th><th>Price / litre</th></tr></thead>';
      const body = document.createElement('tbody');
      for (const item of data.prices) {
        const row = document.createElement('tr');
        const name = document.createElement('th'); name.scope = 'row'; name.textContent = item.label;
        const price = document.createElement('td'); price.textContent = item.currency + item.price.toFixed(2) +
          (item.currency === 'RM' && data.malaysia_sgd ? ' (≈S$' + data.malaysia_sgd.toFixed(2) + ')' : '');
        row.append(name, price); body.append(row);
      }
      table.append(body); box.append(table);
      const stamp = document.createElement('p');
      stamp.textContent = 'Checked ' + clock.format(data.checked * 1000) + ' SGT · Malaysia price changes weekly';
      box.append(stamp);
    } catch { box.textContent = 'Prices are temporarily unavailable.'; }
  }
  fuelPrices();
  setInterval(() => { if (!document.hidden) fuelPrices(); }, 3600000);
})();

(() => {
  const caption = document.getElementById('quote-time');
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone:'Asia/Singapore',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'
  });
  const interval = 12 * 3600;
  async function readRate() {
    try {
      const response = await fetch('sgd-myr.json', {cache:'no-store'});
      if (!response.ok) return null;
      const data = await response.json();
      if (data.rate > 0 && data.checked && data.quoted) return data;
    } catch { /* Allow the other currency to load independently. */ }
    return null;
  }
  let next = 0;
  async function update() {
    if (Date.now() < next) return;
    next = Date.now() + 900000;
    const quote = await readRate();
    document.getElementById('sgd-myr').textContent = quote ? quote.rate.toFixed(4) : '—';
    document.getElementById('myr-sgd').textContent = quote ? (1 / quote.rate).toFixed(4) : '—';
    if (!quote) {
      caption.textContent = 'Rates unavailable';
    } else {
      const oldest = quote.quoted;
      const due = (quote.checked + interval) * 1000;
      const delayed = Date.now() >= due || Date.now() > (oldest + interval) * 1000;
      caption.textContent = (delayed ? 'Older quote · ' : 'As of ') + clock.format(oldest*1000) + ' SGT';
      if (due > Date.now()) next = due;
    }
    setTimeout(update, Math.max(1000, next - Date.now()));
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });
  update();

  function conditions(code, day) {
    if (code === 0) return ['Clear', day ? '☀️' : '🌙'];
    if (code <= 2) return ['Partly cloudy', day ? '⛅' : '☁️'];
    if (code === 3) return ['Overcast','☁️'];
    if (code <= 48) return ['Fog','🌫️'];
    if (code <= 57) return ['Drizzle','🌦️'];
    if (code >= 95) return ['Thunderstorms','⛈️'];
    return ['Rain','🌧️'];
  }
  async function johor() {
    const node = selector => document.querySelector('#jb ' + selector);
    try {
      const response = await fetch('https://api.open-meteo.com/v1/forecast?latitude=1.46&longitude=103.76&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,is_day&timezone=Asia%2FSingapore',
        {signal:AbortSignal.timeout(12000)});
      const {current} = await response.json();
      const [text,icon] = conditions(current.weather_code,current.is_day);
      node('b').textContent = current.temperature_2m.toFixed(1) + '°C';
      node('.reading span').textContent = icon;
      node('strong').textContent = text;
      node('p').textContent = current.relative_humidity_2m + '% humidity · ' + clock.format(new Date(current.time + '+08:00'));
    } catch {
      node('strong').textContent = 'Weather update unavailable';
    }
  }
  johor();
  setInterval(() => { if (!document.hidden) johor(); }, 900000);
})();
