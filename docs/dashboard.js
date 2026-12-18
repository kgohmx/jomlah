'use strict';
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

  async function fuelPrices() {
    const box = document.getElementById('fuel-prices');
    if (!box) return;
    try {
      const response = await fetch('fuel-prices.json', {cache:'no-store'});
      if (!response.ok) throw Error();
      const data = await response.json();
      box.replaceChildren();
      const table = document.createElement('table');
      const body = document.createElement('tbody');
      for (const item of data.prices) {
        const row = document.createElement('tr');
        const label = document.createElement('th'); label.scope = 'row'; label.textContent = item.label;
        const price = document.createElement('td');
        price.textContent = item.currency + item.price.toFixed(2) +
          (item.currency === 'RM' ? ' (≈S$' + data.malaysia_sgd.toFixed(2) + ')' : '');
        row.append(label, price); body.append(row);
      }
      table.append(body); box.append(table);
      const stamp = document.createElement('p');
      stamp.textContent = 'Checked ' + clock.format(data.checked * 1000) + ' SGT';
      box.append(stamp);
    } catch { box.textContent = 'Petrol prices temporarily unavailable.'; }
  }
  fuelPrices();
  setInterval(() => { if (!document.hidden) fuelPrices(); }, 3600000);
})();
