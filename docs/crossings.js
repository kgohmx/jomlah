(() => {
  const clock = new Intl.DateTimeFormat('en-GB', {hour:'2-digit', minute:'2-digit', timeZone:'Asia/Singapore'});
  const ids = ['2701','4703'];
  let rows = [];
  function draw() {
    const now = Date.now()/1000;
    const start = Math.floor((now+28800)/86400)*86400-28800;
    document.querySelectorAll('.eta').forEach((box,i) => {
      box.replaceChildren();
      const recent = rows.filter(r => r.time <= now && now-r.time < 1800);
      for (const direction of ['JB','SG']) {
        const badge = document.createElement('div');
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
            line.append(' · unavailable');
          }
          badge.append(line);
        }
        box.append(badge);
      }
    });
    const charts = document.getElementById('charts');
    charts.replaceChildren();
    for (const dest of ['JB','SG']) {
      const heading = dest === 'JB' ? 'SG → JB' : 'JB → SG';
      const max = Math.max(60, ...rows.map(r => Math.ceil((r[dest]||0)/30)*30));
      let svg = '';
      for (const n of [0,max/2,max]) {
        const y = 124-n/max*112;
        svg += '<text x="0" y="'+(y+4)+'">'+n+'</text><path opacity=".25" d="M32 '+y+'H448"/>';
      }
      for (const h of [0,6,12,18,24]) svg += '<text text-anchor="middle" x="'+(32+h*17.33)+'" y="145">'+h+':00</text>';
      for (const days of [7,0]) ids.forEach((id,i) => {
        const offset = start-days*86400;
        let previous, line='', points='';
        for (const row of rows) {
          if (row.camera!==id || !row[dest] || row.time<offset || row.time>=offset+86400) continue;
          const x=32+(row.time-offset)/86400*416, y=124-row[dest]/max*112;
          line += (row.time-previous<=2100?'L':'M')+x+' '+y;
          points += '<circle cx="'+x+'" cy="'+y+'" r="2.6"><title>'+ (i?'Tuas':'Woodlands')+' · '+(days?'Last week':'Today')+' · '+clock.format(row.time*1000)+' · '+row[dest]+' min</title></circle>';
          previous=row.time;
        }
        if (line) svg += '<g class="route'+i+'" opacity="'+(days?.55:1)+'"><path stroke-width="2" stroke-dasharray="'+(days?'4 4':'none')+'" d="'+line+'"/>'+points+'</g>';
      });
      charts.insertAdjacentHTML('beforeend','<div><strong>'+heading+'</strong><svg viewBox="0 0 470 155" role="img" aria-label="'+heading+' minutes over the day">'+svg+'</svg></div>');
    }
    if (!rows.some(r=>r.time>=start-7*86400 && r.time<start-6*86400))
      charts.insertAdjacentHTML('beforeend','<span>Last week’s comparison will appear once observations are available.</span>');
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
