"use strict";
const vehicles = (() => {
  let panel, map, controller, expiry;

  function close() {
    controller?.abort();
    clearTimeout(expiry);
    map?.remove();
    map = null;
    panel?.remove();
  }

  // Only decode the GTFS Realtime fields used by this view.
  function johor(buffer, number) {
    const schema = protobuf.parse(`
      syntax = "proto3";
      message Feed { repeated Entity entity = 2; }
      message Entity { Vehicle vehicle = 4; }
      message Vehicle { Trip trip = 1; Point position = 2; uint64 timestamp = 5; }
      message Trip { string route = 5; }
      message Point { float lat = 1; float lng = 2; }
    `).root.lookupType("Feed");
    const feed = schema.decode(new Uint8Array(buffer));
    // BAS.MY JB routes.txt uses route_short_name followed by agency_id.
    return feed.entity.map(e => e.vehicle)
      .filter(v => v?.trip?.route === number + "CWLMYJB")
      .map(v => ({lat:v.position?.lat, lng:v.position?.lng, age:Date.now()/1000 - Number(v.timestamp)}))
      .filter(p => p.age >= -5 && p.age < 180);
  }

  async function show(number, stop) {
    close();
    controller = new AbortController();
    const request = controller;
    const {signal} = request;
    panel = document.createElement("section");
    document.getElementById("results").before(panel);
    add(panel, "h2", number + (stop ? " · Approaching " + stop.name : " · Both directions"));
    add(panel, "button", "Refresh positions").onclick = () => show(number, stop);
    add(panel, "button", "Close").onclick = close;
    const note = add(panel, "p", "Checking vehicle positions…");
    note.setAttribute("role", "status");
    panel.scrollIntoView({block:"start"});
    const timeout = setTimeout(() => request.abort(), 12000);
    try {
      const url = stop ? "https://arrivelah2.busrouter.sg/?id=" + encodeURIComponent(stop.code)
        : "https://api.data.gov.my/gtfs-realtime/vehicle-position/mybas-johor/";
      const response = await fetch(url, {cache:"no-store", signal});
      if (!response.ok) {
        note.textContent = response.status === 429 ? "Request limit reached. Try again later." : "Positions unavailable. Try again later.";
        return;
      }
      let points;
      if (stop) {
        const service = (await response.json()).services.find(s => s.no === number);
        points = [service?.next, service?.next2, service?.next3].filter(p => p?.monitored === 1);
      } else {
        points = johor(await response.arrayBuffer(), number);
      }
      if (signal.aborted) return;
      points = points.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng)
        && p.lat > 1 && p.lat < 3 && p.lng > 102 && p.lng < 105);
      const source = stop ? "ArriveLah · Next three only. GPS age unknown."
        : "BAS.MY · Reports under 3 minutes old.";
      note.textContent = (points.length ? points.length + " reported · " : "No recent vehicle positions reported · ")
        + new Date().toLocaleTimeString("en-SG", {timeZone:"Asia/Singapore"}) + " SGT · " + source;
      if (!points.length) return;
      const canvas = add(panel, "div", "");
      canvas.style.cssText = "height:300px;isolation:isolate;margin-bottom:16px";
      map = L.map(canvas);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }).addTo(map);
      const coords = points.map(p => [p.lat,p.lng]);
      coords.forEach(position => {
        const label = document.createElement("b");
        label.textContent = number;
        L.circleMarker(position, {radius:9,color:"#fff",fillColor:"#1251be",fillOpacity:1})
          .addTo(map).bindTooltip(label, {permanent:true});
      });
      map.fitBounds(coords, {padding:[40,40], maxZoom:16});
      panel.scrollIntoView({block:"nearest"});
      const seconds = stop ? 60 : Math.min(60, ...points.map(p => 180-p.age));
      expiry = setTimeout(() => {
        map.remove();
        map = null;
        canvas.remove();
        note.textContent = "Snapshot expired. Refresh positions for a new report.";
      }, seconds*1000);
    } catch {
      note.textContent = "Vehicle locations unavailable. Try refreshing positions.";
    } finally {
      clearTimeout(timeout);
    }
  }

  function button(parent, number, stop) {
    add(parent, "button", number + " · Map").onclick = () => show(number, stop);
  }
  return {button, close};
})();

