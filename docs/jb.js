"use strict";
const byId = id => document.getElementById(id);
const query = byId("query"), locate = byId("locate"), statusLine = byId("status");
const results = byId("results"), matches = byId("matches");
let feed, selected = [], request = 0;

function add(parent, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

let map, highlight;

function focusStop(stop) {
  if (!map) return;
  const point = [stop.lat, stop.lon];
  if (!map.getBounds().contains(point) || map.getZoom() < 16) {
    map.setView(point, Math.max(map.getZoom(), 16), {animate:false});
  }
  highlight = L.circleMarker(point, {
    radius:12, color:"#b43a00", weight:4, fill:false, interactive:false
  }).addTo(map);
}

function selectStop(stop) {
  reset("Selected stop");
  query.value = titleFor(stop);
  selected = [{stop, title:titleFor(stop)}];
  focusStop(stop);
  render();
  results.scrollIntoView({block:"start"});
}

function initMap() {
  if (!window.L) throw Error("Leaflet unavailable");
  map = L.map("stop-map", {preferCanvas:true, maxZoom:19}).setView([1.46352,103.76496], 16);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom:19,
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);
}

function addStops() {
  for (const stop of feed.stops) {
    const label = document.createElement("span");
    label.textContent = titleFor(stop);
    L.circleMarker([stop.lat, stop.lon], {
      radius:8, weight:2, color:"#fff", fillColor:"#0756ad", fillOpacity:1
    }).addTo(map).bindTooltip(label).on("click", () => selectStop(stop));
  }
}

function render() {
  results.replaceChildren();
  // Malaysia uses UTC+8 year-round. GTFS hours can extend past midnight.
  const now = Date.now() / 1000 + 28800;
  const day = Math.floor(now / 86400);
  const valid = d => {
    const date = new Date(d * 86400000).toISOString().slice(0,10).replaceAll("-", "");
    return date >= feed.start && date <= feed.end;
  };
  for (const {stop, distance} of selected) {
    const card = add(results, "section", "");
    add(card, "small", stop.code + (distance == null ? "" : " · " + Math.round(distance) + " m"));
    add(card, "h2", stop.name);
    add(card, "div", stop.road || "Road unavailable");
    if (!valid(day)) {
      add(card, "p", "No current timetable.");
      continue;
    }
    add(card, "p", "Next scheduled arrivals · MYT");
    const table = add(card, "table", "");
    const days = [day-1, day, day+1].filter(valid);
    for (const [route, times] of Object.entries(stop.times).sort()) {
      const upcoming = new Set();
      for (const d of days) {
        for (const time of times) {
          const arrival = d * 86400 + time;
          if (arrival >= now && arrival < (day+2)*86400) upcoming.add(Math.floor(arrival / 60));
        }
      }
      const minutes = [...upcoming].sort((a,b) => a-b).slice(0,3);
      const row = add(table, "tr", "");
      const [number, headsign] = route.split(" · ");
      const heading = add(row, "th", number);
      heading.scope = "row";
      const path = headsign.trim().replace(/ \d+\.0$/, "").split(" - ");
      const destination = path.pop();
      const via = path.slice(1).join(", ");
      add(heading, "span", "To " + destination + (via ? " via " + via : ""));
      for (let i = 0; i < 3; i++) {
        const minute = minutes[i];
        const cell = add(row, "td", minute == null ? "—" :
          new Date(minute * 60000).toISOString().slice(11,16));
        if (minute >= (day+1)*1440) add(cell, "small", "+1 day");
      }
    }
  }
}
function reset(message) {
  highlight?.remove();
  highlight = null;
  request++;
  selected = [];
  matches.replaceChildren();
  statusLine.textContent = message;
  render();
}

const titleFor = stop => stop.name + " · " + stop.code;
query.oninput = () => {
  const term = query.value.trim().toLowerCase();
  reset("Enter a name or code, or use your location.");
  if (!term) return;
  const hits = feed.stops.filter(stop => titleFor(stop).toLowerCase().includes(term));
  const exact = stop => stop.name.toLowerCase() === term || stop.code === term;
  hits.sort((a,b) => Number(exact(b)) - Number(exact(a)));
  statusLine.textContent = hits.length ? "Choose a stop (up to 12 matches shown)." : "No matching BAS.MY JB stops.";
  for (const stop of hits.slice(0,12)) {
    const title = titleFor(stop);
    add(matches, "button", title).onclick = () => selectStop(stop);
  }
};

locate.onclick = () => {
  query.value = "";
  reset("Finding nearby stops…");
  const id = request;
  const fallback = () => {
    if (id === request) statusLine.textContent = "Location unavailable. Allow location access or search manually.";
  };
  if (!navigator.geolocation) return fallback();
  navigator.geolocation.getCurrentPosition(({coords}) => {
    if (id !== request) return;
    selected = feed.stops.map(stop => {
      const distance = 111195 * Math.hypot(stop.lat - coords.latitude,
        (stop.lon - coords.longitude) * Math.cos(coords.latitude * Math.PI / 180));
      return {stop, distance, title: titleFor(stop) + " · " + Math.round(distance) + " m"};
    }).filter(s => s.distance <= 1000).sort((a,b) => a.distance-b.distance).slice(0,3);
    if (selected.length) focusStop(selected[0].stop);
    statusLine.textContent = selected.length ? "Nearest stops by straight-line distance" : "No BAS.MY JB stops within 1 km. Search manually.";
    render();
  }, fallback, {timeout:10000});
};

function mapError(error) {
  map = null;
  byId("map-panel").textContent = "Map unavailable. Search below and choose a stop for its schedule.";
  console.warn(error);
}

try { initMap(); } catch (error) { mapError(error); }

fetch("jb.json?v=4").then(response => {
  if (!response.ok) throw Error();
  return response.json();
}).then(data => {
  feed = data;
  const date = s => s.slice(0,4) + "-" + s.slice(4,6) + "-" + s.slice(6);
  byId("dates").textContent = "Next 2 hours · Timetable " + date(feed.start) + " to " + date(feed.end) + " (MYT). Delays and cancellations excluded.";
  reset("Enter a name or code, or use your location.");
  locate.disabled = query.disabled = false;
  setInterval(render, 30000);
  const central = feed.stops.find(stop => stop.name === "JB Sentral");
  if (central) {
    selected = [{stop:central, title:titleFor(central)}];
    statusLine.textContent = "Showing JB Sentral. Choose another stop to change the schedule.";
    render();
  }
  if (map) {
    try {
      addStops();
      if (central) focusStop(central);
    } catch (error) { mapError(error); }
  }
}).catch(() => { statusLine.textContent = "Stops unavailable. Reload to retry."; });
