(() => {
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone:'Asia/Singapore',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'
  });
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
      node('b').textContent = '—';
      node('.reading span').textContent = node('p').textContent = '';
      node('strong').textContent = 'Weather update unavailable';
    }
  }
  johor();
  setInterval(() => { if (!document.hidden) johor(); }, 900000);

})();
