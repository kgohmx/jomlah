'use strict';
const byId = id => document.getElementById(id);
const query = byId('query'), locate = byId('locate'), refresh = byId('refresh');
const statusLine = byId('status'), results = byId('results'), matches = byId('matches');
let stops, selection = [], version = 0, timer, limited = false, pendingLocation = false;

function add(parent, tag, text = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
  return element;
}

async function loadStops() {
  byId('retry').hidden = true;
  statusLine.textContent = 'Loading Singapore stops…';
  try {
    const response = await fetch('https://data.busrouter.sg/v1/stops.min.json',
      {signal: AbortSignal.timeout(12000)});
    if (!response.ok) throw Error();
    stops = Object.entries(await response.json()).map(([code, [lng, lat, name, road]]) =>
      ({code, lng, lat, name, road}));
    if (!stops.length) throw Error();
    query.disabled = false;
    locate.disabled = false;
    statusLine.textContent = 'Choose location or search by stop.';
    if (pendingLocation) locate.click();
  } catch {
    statusLine.textContent = 'Cannot load stops. Check your connection and retry.';
    byId('retry').hidden = false;
  }
}

function clearSelection() {
  version++;
  clearTimeout(timer);
  selection = [];
  results.replaceChildren();
  matches.replaceChildren();
  refresh.hidden = true;
  locate.disabled = false;
}

query.oninput = () => {
  pendingLocation = false;
  clearSelection();
  const term = query.value.trim().toLowerCase();
  const found = term ? stops.filter(s =>
    [s.code, s.name, s.road].some(value => value?.toLowerCase().includes(term))) : [];
  statusLine.textContent = !term ? 'Choose location or search by stop.' :
    !found.length ? 'No matching stops. Try another road or code.' :
    found.length > 10 ? 'First 10 matches. Type more to narrow the list.' : 'Choose a stop.';
  for (const stop of found.slice(0, 10)) {
    add(matches, 'button', stop.code + ' · ' + stop.name + ' · ' + stop.road).onclick = () => {
      query.value = stop.code;
      clearSelection();
      statusLine.textContent = 'Selected stop';
      show([stop]);
    };
  }
};

locate.onclick = () => {
  clearSelection();
  query.value = '';
  const current = version;
  function failed(error) {
    if (current !== version) return;
    locate.disabled = false;
    statusLine.textContent = (error?.code === 1 ? 'Allow location in browser settings' :
      'Location unavailable. Try again on HTTPS') + ' or search above.';
  }
  if (!navigator.geolocation) return failed();
  if (!stops) {
    pendingLocation = true;
    locate.disabled = true;
    statusLine.textContent = 'Loading stops first… your browser will then ask for location.';
    return;
  }
  locate.disabled = true;
  statusLine.textContent = 'Finding nearby stops…';
  navigator.geolocation.getCurrentPosition(({coords}) => {
    if (current !== version) return;
    locate.disabled = false;
    const nearby = stops.map(stop => ({...stop, metres: 111195 * Math.hypot(
      stop.lat - coords.latitude, (stop.lng - coords.longitude) * Math.cos(coords.latitude * Math.PI / 180)
    )})).filter(s => s.metres <= 1000).sort((a,b) => a.metres - b.metres).slice(0,3);
    statusLine.textContent = nearby.length ? 'Nearby · Straight-line distances · GPS accuracy ±' +
      Math.round(coords.accuracy) + ' m' : 'No stops within 1 km. Search above or retry location.';
    if (nearby.length) show(nearby);
  }, error => {
    failed(error);
    if (error?.code === 1) byId('location-help').textContent = 'Location access is blocked. Allow location for this site in your browser or phone settings, then tap Use my location again. You can search for a stop below.';
  }, {timeout: 20000, maximumAge: 60000, enableHighAccuracy: false});
};

function show(list) {
  selection = list.map(stop => {
    const section = add(results, 'section');
    add(section, 'small', stop.code + (stop.metres == null ? '' : ' · ' + Math.round(stop.metres) + ' m'));
    add(section, 'h2', stop.name);
    add(section, 'div', stop.road);
    const note = add(section, 'p');
    note.setAttribute('role', 'status');
    return {stop, note, content: add(section, 'div')};
  });
  refresh.hidden = false;
  if (limited) {
    refresh.disabled = false;
    for (const item of selection) item.note.textContent = 'Request limit reached. Try refreshing later.';
  } else update();
}

const capacity = {SEA:'Seats', SDA:'Standing', LSD:'Limited'};
async function arrivals({stop, note, content}) {
  note.textContent = 'Checking arrivals…';
  try {
    const response = await fetch('https://arrivelah2.busrouter.sg/?id=' + encodeURIComponent(stop.code),
      {cache:'no-store', signal: AbortSignal.timeout(12000)});
    if (response.status === 429) limited = true;
    if (!response.ok) throw Error();
    const {services} = await response.json();
    if (!Array.isArray(services)) throw Error();
    content.replaceChildren();
    note.textContent = services.length ? 'Updated ' + new Date().toLocaleTimeString('en-SG',
      {timeZone:'Asia/Singapore'}) + ' SGT · Next three (min)' : 'No estimates available for this stop.';
    const table = add(content, 'table');
    table.setAttribute('aria-label', stop.name + ' arrivals in minutes');
    for (const service of services) {
      const row = add(table, 'tr');
      const heading = add(row, 'th', service.no);
      heading.scope = 'row';
      const destination = service.next?.destination_code;
      if (destination) add(heading, 'span', 'To ' + (stops.find(s => s.code === destination)?.name || destination));
      for (const bus of [service.next, service.next2, service.next3]) {
        const minutes = Math.floor((Date.parse(bus?.time) - Date.now()) / 60000);
        const cell = add(row, 'td');
        add(cell, 'strong', !(minutes >= -1) ? '—' : minutes < 1 ? 'Due' : minutes + ' min');
        if (minutes >= -1 && bus?.time) add(cell, 'span', new Date(bus.time).toLocaleTimeString('en-SG',
          {timeZone:'Asia/Singapore', hour:'2-digit', minute:'2-digit'}));
        if (minutes >= -1 && capacity[bus?.load]) add(cell, 'span', capacity[bus.load] + ' available');
      }
    }
  } catch {
    content.replaceChildren();
    note.textContent = limited ? 'Request limit reached. Updates paused. Try refreshing later.' :
      'Arrivals unavailable. Check your connection or refresh.';
  }
}

async function update() {
  clearTimeout(timer);
  if (!selection.length || document.hidden) return;
  const current = version;
  refresh.disabled = true;
  await Promise.all(selection.map(arrivals));
  if (version !== current) return;
  refresh.disabled = false;
  if (!limited && !document.hidden) timer = setTimeout(update, 30000);
}
refresh.onclick = () => { limited = false; update(); };
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !refresh.disabled && !limited) update();
});
byId('retry').onclick = loadStops;
loadStops();
