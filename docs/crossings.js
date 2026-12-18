(() => {
  const clock = new Intl.DateTimeFormat('en-GB', {hour:'2-digit', minute:'2-digit', timeZone:'Asia/Singapore'});
  const ids = ['2701','4703'];
  let rows = [];
  function draw() {
    const now = Date.now()/1000;
    const recent = rows.filter(r => r.time <= now && now-r.time < 1800);
    const summary = document.getElementById('routes');
    if (summary) {
      summary.replaceChildren();
      for (const direction of ['JB','SG']) {
        const group = document.createElement('div');
        const label = document.createElement('strong');
        label.textContent = direction === 'JB' ? 'Entering Johor Bahru' : 'Entering Singapore';
        group.append(label);
        ids.forEach((id,i) => {
          const row = recent.filter(r => r.camera === id && r[direction]).at(-1);
          const route = document.createElement('div');
          route.textContent = (i ? 'Tuas · ' : 'Woodlands · ') +
            (row ? row[direction] + ' min at ' + clock.format(row.time * 1000) : 'Unavailable');
          group.append(route);
        });
        summary.append(group);
      }
    }
  }
  async function refresh() {
    try {
      const response = await fetch('crossings.json',{cache:'no-store'});
      if (response.ok) rows = await response.json();
    } catch { // Keep the previous observations until they expire.
    } finally { draw(); }
  }
  refresh();
  setInterval(refresh,120000);
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) refresh();});
})();
