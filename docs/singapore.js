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
    if (button?.disabled) return;
    if (button) button.disabled = true;
    let data;
    try {
      const response = await fetch('https://api.data.gov.sg/v1/transport/traffic-images',
        {cache:'no-store', signal:AbortSignal.timeout(12000)});
      if (response.ok) data = (await response.json()).items[0].cameras;
    } catch { /* Show individual fallback messages below. */ }
    await Promise.all([...document.querySelectorAll('.cams article')].map(async card => {
      const caption = card.querySelector('span'), old = card.querySelector('img');
      function fallback(message) {
        old.hidden = true;
        const link = document.createElement('a');
        link.href = 'https://onemotoring.lta.gov.sg/content/onemotoring/home/driving/traffic_information/traffic-cameras.html';
        link.textContent = 'View traffic cameras on OneMotoring';
        caption.classList.add('fallback');
        caption.replaceChildren(message, link);
      }
      try {
        const camera = data.find(c => String(c.camera_id) === card.dataset.camera);
        if (!camera) return fallback('Not available in data.gov.sg');
        const ms = Date.parse(camera.timestamp);
        const img = await load(camera.image);
        caption.classList.remove('fallback');
        caption.textContent = label(ms) + delayed(ms);
        img.alt = old.alt;
        old.replaceWith(img);
      } catch {
        fallback('Could not load image from data.gov.sg');
      }
    }));
    if (button) button.disabled = false;
  }
  if (el('refresh')) el('refresh').onclick = cameras;
  cameras();
  setInterval(() => { if (!document.hidden) cameras(); }, 120000);
})();
