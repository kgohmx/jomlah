(() => {
  const clock = new Intl.DateTimeFormat('en-GB', {hour:'2-digit', minute:'2-digit', timeZone:'Asia/Singapore'});
  const ids = ['2701','4703'];
  let rows = [];
  const fresh = (r,now) => r.time <= now && now-r.time < 1800;
  function merge(data) {
    const now = Date.now()/1000;
    const latest = new Map();
    for (const r of [...rows,...data]) {
      if (!ids.includes(r.camera) || r.time > now || now-r.time >= 7200) continue;
      for (const dir of ['JB','SG']) {
        if (!(Number.isInteger(r[dir]) && r[dir] > 0 && r[dir] <= 360)) continue;
        const key = r.camera + dir;
        if (!latest.has(key) || latest.get(key).time <= r.time)
          latest.set(key,{camera:r.camera,time:r.time,[dir]:r[dir]});
      }
    }
    rows = [...latest.values()];
  }
  function draw() {
    const now = Date.now()/1000;
    merge([]);
    const summary = document.getElementById('routes');
    if (summary) {
      summary.replaceChildren();
      for (const direction of ['JB','SG']) {
        const group = document.createElement('div');
        const label = document.createElement('strong');
        label.textContent = direction === 'JB' ? 'Entering Johor Bahru' : 'Entering Singapore';
        group.append(label);
        ids.forEach((id,i) => {
          const row = rows.find(r => r.camera === id && r[direction]);
          const route = document.createElement('div');
          route.textContent = (i ? 'Tuas · ' : 'Woodlands · ') +
            (row ? (fresh(row,now) ? '' : 'Outdated · ') + row[direction] + ' min at ' +
              clock.format(row.time * 1000) + ' SGT' : 'No recent reading');
          group.append(route);
        });
        summary.append(group);
      }
      if (rows.filter(r => fresh(r,now)).length < 4) {
        const link = document.createElement('a');
        link.href = 'https://www.jalanow.com/johor-singapore-live-traffic-cam.htm';
        link.textContent = 'Updates delayed · Check the timestamped cameras on Jalanow';
        link.style.gridColumn = '1 / -1';
        link.style.color = 'inherit';
        summary.append(link);
      }
    }
  }
  async function refresh() {
    // Bot commits can reach main without triggering a Pages build.
    for (const url of ['crossings.json','https://raw.githubusercontent.com/kgohmx/jomlah/main/docs/crossings.json']) {
      try {
        const response = await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(8000)});
        if (response.ok) merge(await response.json());
      } catch { /* Keep previously verified readings until expiry. */ }
      draw();
      if (rows.filter(r => fresh(r,Date.now()/1000)).length === 4) break;
    }
  }
  refresh();
  setInterval(refresh,120000);
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) refresh();});
})();
