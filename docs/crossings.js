(() => {
  const clock = new Intl.DateTimeFormat('en-GB', {hour:'2-digit', minute:'2-digit', timeZone:'Asia/Singapore'});
  const ids = ['2701','4703'];
  let rows = [];
  let checked = 0;
  function draw() {
    const now = Date.now()/1000;
    document.querySelectorAll('.eta').forEach((box,i) => {
      box.replaceChildren();
      const recent = rows.filter(r => r.time <= now && now-r.time < 1800);
      for (const direction of ['JB','SG']) {
        const badge = document.createElement('div');
        badge.dataset.destination = direction;
        for (const route of [i,1-i]) {
          const latest = recent.filter(r => r.camera === ids[route] && r[direction]).at(-1);
          const line = document.createElement(route === i ? 'b' : 'span');
          const destination = route === i ? 'to ' + direction : 'via ' + (route ? 'Tuas' : 'Woodlands');
          line.textContent = latest ? latest[direction] + ' min ' + destination : '— ' + destination;
          if (latest) {
            const stamp = document.createElement('time');
            stamp.textContent = clock.format(latest.time * 1000);
            line.append(stamp);
          } else {
            line.append(' · ' + (checked ? 'stale' : 'loading'));
          }
          badge.append(line);
        }
        box.append(badge);
      }
    });
  }
  async function refresh() {
    try {
      const response = await fetch('crossings.json',{cache:'no-store'});
      if (response.ok) { rows = await response.json(); checked = Date.now(); }
    } catch { // Keep the previous observations until they expire.
    } finally { draw(); }
  }
  refresh();
  setInterval(refresh,120000);
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) refresh();});
})();
