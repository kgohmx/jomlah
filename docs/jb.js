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

function render() {
  results.replaceChildren();
  // Malaysia uses UTC+8 year-round. GTFS hours can extend past midnight.
  const now = Date.now() / 1000 + 28800;
  const day = Math.floor(now / 86400);
  const valid = d => {
    const date = new Date(d * 86400000).toISOString().slice(0,10).replaceAll("-", "");
    return date >= feed.start && date <= feed.end;
  };
  if (!valid(day)) {
    add(results, "p", "No current timetable. Stop search is still available.");
    for (const label of selected) add(results, "h2", label.title);
    return;
  }
  for (const {stop, title} of selected) {
    add(results, "h2", title);
    let count = 0;
    for (const [route, times] of Object.entries(stop.times).sort()) {
      const minutes = [];
      for (const d of [day-1, day, day+1].filter(valid)) {
        for (const time of times) {
          const delta = d * 86400 + time - now;
          if (delta >= 0 && delta <= 7200) minutes.push(Math.ceil(delta / 60));
        }
      }
      const row = add(results, "article", "");
      const [number, destination] = route.split(" · ");
      vehicles.button(row, number);
      row.append(" " + destination);
      if (!minutes.length) continue;
      add(row, "strong", minutes.sort((a,b) => a-b).slice(0,3).map(m => m + " min").join(" · "));
      count++;
    }
    if (!count) add(results, "p", "No scheduled arrivals listed within 2 hours.");
  }
}

function reset(message) {
  vehicles.close();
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
  statusLine.textContent = hits.length ? "Choose a stop (up to 12 matches shown)." : "No matching BAS.MY JB stops.";
  for (const stop of hits.slice(0,12)) {
    const title = titleFor(stop);
    add(matches, "button", title).onclick = () => {
      reset("Selected stop");
      selected = [{stop, title}];
      render();
    };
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
    statusLine.textContent = selected.length ? "Nearest stops by straight-line distance" : "No BAS.MY JB stops within 1 km. Search manually.";
    render();
  }, fallback, {timeout:10000});
};

fetch("jb.json").then(response => {
  if (!response.ok) throw Error();
  return response.json();
}).then(data => {
  feed = data;
  const date = s => s.slice(0,4) + "-" + s.slice(4,6) + "-" + s.slice(6);
  byId("dates").textContent = "Next 2 hours · Timetable " + date(feed.start) + " to " + date(feed.end) + " (MYT). Delays and cancellations excluded.";
  reset("Enter a name or code, or use your location.");
  locate.disabled = query.disabled = false;
  setInterval(render, 30000);
}).catch(() => { statusLine.textContent = "Stops unavailable. Reload to retry."; });
