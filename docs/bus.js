'use strict';
const byId = id => document.getElementById(id);
const query = byId('query'), locate = byId('locate'), refresh = byId('refresh');
const statusLine = byId('status'), results = byId('results'), matches = byId('matches');
let stops, selection = [], version = 0, timer, limited = false;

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
    query.disabled = locate.disabled = false;
    statusLine.textContent = 'Choose location or search by stop.';
  } catch {
    statusLine.textContent = 'Cannot load stops. Check your connection and retry.';
    byId('retry').hidden = false;
    return;
  }
  initMap();
}

let map, markers;
function initMap() {
  const help = byId('map-help');
  help.hidden = false;
  if (!window.L) {
    help.textContent = 'Map unavailable. Search above to select a stop.';
    return;
  }
  byId('map').hidden = false;
  map = L.map('map', {minZoom:11, maxZoom:19, preferCanvas:true,
    maxBounds:[[1.12,103.52],[1.52,104.12]]}).setView([1.293,103.852],16);
  L.tileLayer('https://www.onemap.gov.sg/maps/tiles/Grey_HD/{z}/{x}/{y}.png', {
    minZoom:11, maxZoom:19, attribution:'<a href="https://www.onemap.gov.sg/">OneMap</a> &copy; Singapore Land Authority'
  }).addTo(map);
  markers = L.layerGroup().addTo(map);
  map.on('moveend', drawStops);
  drawStops();
}

function drawStops() {
  if (!map) return;
  markers.clearLayers();
  const zoom = map.getZoom();
  byId('map-help').textContent = zoom < 14 ? 'Zoom in to see bus stops.' :
    'Move the map and tap a blue stop for arrivals below. Orange marks your selection.';
  const bounds = map.getBounds().pad(0.1);
  for (const stop of stops) {
    const point = [stop.lat, stop.lng];
    const selected = selection.some(item => item.stop.code === stop.code);
    if ((!selected && zoom < 14) || !bounds.contains(point)) continue;
    const label = document.createElement('b');
    label.textContent = stop.code + ' · ' + stop.name;
    L.circleMarker(point, {radius:selected ? 11 : zoom >= 16 ? 8 : 5,
      color:'#fff', weight:2, fillColor:selected ? '#d94d00' : '#145abe', fillOpacity:1})
      .addTo(markers).bindTooltip(label, {direction:'top', offset:[0,-8], permanent:selected && selection.length === 1})
      .on('click', () => chooseStop(stop));
  }
}

function chooseStop(stop) {
  query.value = stop.code;
  clearSelection();
  statusLine.textContent = 'Selected ' + stop.code + ' · ' + stop.name;
  show([stop]);
}

function clearSelection() {
  vehicles.close();
  version++;
  clearTimeout(timer);
  selection = [];
  drawStops();
  results.replaceChildren();
  byId('legend').hidden = true;
  matches.replaceChildren();
  refresh.hidden = true;
  locate.disabled = false;
}

query.oninput = () => {
  clearSelection();
  const term = query.value.trim().toLowerCase();
  const found = term ? stops.filter(s =>
    [s.code, s.name, s.road].some(value => value?.toLowerCase().includes(term))) : [];
  statusLine.textContent = !term ? 'Choose location or search by stop.' :
    !found.length ? 'No matching stops. Try another road or code.' :
    found.length > 10 ? 'First 10 matches. Type more to narrow the list.' : 'Choose a stop.';
  for (const stop of found.slice(0, 10)) {
    add(matches, 'button', stop.code + ' · ' + stop.name + ' · ' + stop.road).onclick = () => chooseStop(stop);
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
  }, failed, {timeout: 12000, enableHighAccuracy: true});
};

function show(list) {
  byId('legend').hidden = false;
  selection = list.map(stop => {
    const section = add(results, 'section');
    add(section, 'small', stop.code + (stop.metres == null ? '' : ' · ' + Math.round(stop.metres) + ' m'));
    add(section, 'h2', stop.name);
    add(section, 'div', stop.road);
    const note = add(section, 'p');
    note.setAttribute('role', 'status');
    return {stop, note, content: add(section, 'div')};
  });
  if (map) {
    map.fitBounds(list.map(s => [s.lat,s.lng]), {padding:[45,45], maxZoom:list.length === 1 ? Math.max(17,map.getZoom()) : 17, animate:false});
    drawStops();
  }
  refresh.hidden = false;
  if (limited) {
    refresh.disabled = false;
    for (const item of selection) item.note.textContent = 'Request limit reached. Try refreshing later.';
  } else update();
}

const capacity = {SEA:'Seats', SDA:'Standing only', LSD:'Packed'};
for (const [code, label] of Object.entries(capacity)) {
  const item = add(byId('legend'), 'span');
  add(item, 'span').className = 'load ' + code;
  item.append(label);
}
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
      const heading = add(row, 'th');
      vehicles.button(heading, service.no, stop);
      heading.scope = 'row';
      const destination = service.next?.destination_code;
      if (destination) add(heading, 'span', 'To ' + (stops.find(s => s.code === destination)?.name || destination));
      for (const bus of [service.next, service.next2, service.next3]) {
        const remaining = Number.isFinite(bus?.duration_ms) ? bus.duration_ms : Date.parse(bus?.time) - Date.now();
        const minutes = Math.floor(remaining / 60000);
        const cell = add(row, 'td');
        if (!Number.isFinite(minutes) || minutes < -1) {
          cell.textContent = '—';
          continue;
        }
        if (capacity[bus.load]) {
          const marker = add(cell, 'span');
          marker.className = 'load ' + bus.load;
          marker.title = capacity[bus.load];
          marker.setAttribute('role', 'img');
          marker.setAttribute('aria-label', marker.title);
        }
        add(cell, 'strong', minutes < 1 ? 'Due' : minutes + ' min');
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
