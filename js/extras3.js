'use strict';
/* ================================================================
   SkyWatch 24 — extras, part 3
   White Christmas odds, season snowfall, snowfall forecast map, winter storm
   severity, storm reports, 24-hour temperature change, next-hours rain & snow,
   the week in review, desktop alerts, the split-screen side panel, the old-TV
   look and the screen order editor.
   Loaded before app.js; everything here runs only when app.js calls it.
   ================================================================ */

/* snow amounts arrive in inches */
function snowFmt(inch, dp = 1){
  if (inch == null || isNaN(inch)) return '--';
  if (inch > 0 && inch < 0.05) return 'Trace';
  return imp() ? `${inch < 10 ? inch.toFixed(dp) : Math.round(inch)}"` : `${Math.round(inch * 2.54)} cm`;
}
function snowRange(inch){
  if (inch < 0.1) return 'No snow';
  if (inch < 1) return imp() ? 'Less than 1"' : 'Less than 3 cm';
  const k = imp() ? 1 : 2.54, v = inch * k, lo = Math.max(1, Math.floor(v)), hi = Math.max(lo + 1, Math.round(v * 1.35));
  return `${lo}–${hi}${imp() ? '"' : ' cm'}`;
}
const snowSay = inch => snowRange(inch).replace('"', ' inches').replace('–', ' to ').replace('cm', 'centimeters');
const locMarker = () => L.marker([state.loc.lat, state.loc.lon], { interactive:false, icon: L.divIcon({ className:'', html:'<div class="loc-dot"></div>', iconSize:[14, 14], iconAnchor:[7, 7] }) });
const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

/* ================= one shared overlay for the new national/regional maps ================= */
let xLayer = null;
function xMap(legend, info, list){
  xLayer = xLayer || L.layerGroup();
  xLayer.clearLayers();
  setMap2('x');
  map2.invalidateSize();
  for (const [id, html] of [['#xLegend', legend], ['#xInfo', info], ['#xList', list]]){ const el = $(id); el.innerHTML = html || ''; el.classList.toggle('on', !!html); }
}

/* ================= snow climatology: White Christmas & season snowfall (NOAA ACIS) ================= */
async function fetchSnowClim(loc){
  if (!inUS()) return null;
  return cached(`snowclim-${locKey(loc)}`, 12 * 3600e3, async () => {
    const st = await acisStation(loc); if (!st) return null;
    const n = locNow(), pad = v => String(v).padStart(2, '0'), S = n.m >= 7 ? n.y : n.y - 1, y0 = S - 30;
    const j = await getJSON('https://data.rcc-acis.org/StnData?' + new URLSearchParams({ params: JSON.stringify({
      sid: st.sid, sdate:`${y0}-07-01`, edate:`${n.y}-${pad(n.m)}-${pad(n.d)}`, elems:['snow', 'snwd'] }) }), 60000);
    const num = v => v === 'T' ? 0 : (v == null || v === 'M' || v === 'S') ? null : (isNaN(parseFloat(v)) ? null : parseFloat(v));
    const pos = (m, d) => ((m + 5) % 12) * 31 + d;        // place in the snow season, which starts July 1
    const nowPos = pos(n.m, n.d), seasons = {}, xmas = {};
    let trace = false;
    let biggest = null;
    for (const [date, sn, sd] of j.data || []){
      const y = +date.slice(0, 4), m = +date.slice(5, 7), d = +date.slice(8, 10), s = m >= 7 ? y : y - 1;
      if (sn === 'T' && (m >= 7 ? y : y - 1) === S) trace = true;
      const v = num(sn), dep = num(sd), k = seasons[s] ||= { tot:0, n:0, days:0, td:0, tdn:0, tdd:0 }, before = pos(m, d) <= nowPos;
      k.days++; if (before) k.tdd++;
      if (v != null){ k.tot += v; k.n++; if (before){ k.td += v; k.tdn++; } if (s === S && v > 0 && (!biggest || v > biggest.v)) biggest = { v, date }; }
      if (m === 12 && d === 25 && dep != null) xmas[y] = dep;
    }
    const past = Object.entries(seasons).filter(([s]) => +s < S), avg = a => a.length >= 10 ? a.reduce((x, y) => x + y, 0) / a.length : null;
    const full = past.filter(([, k]) => k.days >= 360 && k.n / k.days >= 0.85).map(([, k]) => k.tot);
    const toDate = past.filter(([, k]) => k.tdd > 0 && k.tdn / k.tdd >= 0.85).map(([, k]) => k.td);
    const cur = seasons[S], last = seasons[S - 1], xy = Object.entries(xmas).map(([y, v]) => [+y, v]), white = xy.filter(([, v]) => v >= 1);
    return {
      station: st.name, season: S, trace,
      now: cur && cur.tdn / Math.max(1, cur.tdd) >= 0.7 ? cur.td : null,
      normalToDate: avg(toDate), normalSeason: avg(full), years: full.length,
      lastSeason: last && last.days >= 360 && last.n / last.days >= 0.85 ? last.tot : null,
      biggest,
      xmas: { years: xy.length, hits: white.length, last: white.length ? Math.max(...white.map(([y]) => y)) : null,
        deepest: xy.reduce((a, b) => (b[1] > (a?.[1] ?? 0) ? b : a), null) },
    };
  });
}
/* --- White Christmas --- */
const xmasAvail = () => { const { m, d } = locNow(); return m === 12 && d <= 25 && (state.snowClim?.xmas.years || 0) >= 15 && state.snowClim.xmas.hits >= 2; };   // skip places that almost never see one
const xmasPct = () => { const x = state.snowClim.xmas; return Math.round(x.hits / x.years * 100); };
function xmasForecast(){         // forecast snow on the ground Christmas morning, once Christmas is inside the forecast
  const h = state.wx?.hourly; if (!h?.snow_depth) return null;
  const i = h.time.indexOf(`${locNow().y}-12-25T07:00`);
  return i < 0 ? null : (h.snow_depth[i] || 0) * 39.37;
}
function renderXmas(){
  const c = state.snowClim; if (!c || !state.wx) return;
  const x = c.xmas, f = xmasForecast(), now = (state.wx.hourly.snow_depth?.[currentHourIndex()] || 0) * 39.37, left = 25 - locNow().d;
  $('#xmas').innerHTML = `<div class="panel big-stat xmas-stat"><div class="bl">CHANCE OF A WHITE CHRISTMAS</div><div class="bn">${xmasPct()}%</div>
      <div class="bl" style="text-transform:none">${x.hits} of the last ${x.years} Christmases had ${snowFmt(1, 0)} or more of snow on the ground</div></div>
    <div class="panel side-rows">
      <div class="row"><span class="k">Snow on the ground now:</span><span>${now >= 0.5 ? snowFmt(now, 0) : 'None'}</span></div>
      ${f != null ? `<div class="row"><span class="k">Christmas morning forecast:</span><span>${f >= 1 ? snowFmt(f, 0) + ' on the ground' : 'Little or none'}</span></div>`
        : `<div class="row"><span class="k">Days until Christmas:</span><span>${left}</span></div>`}
      <div class="row"><span class="k">Last White Christmas:</span><span>${x.last || 'None in 30 years'}</span></div>
      ${x.deepest?.[1] >= 1 ? `<div class="row"><span class="k">Deepest on record:</span><span>${snowFmt(x.deepest[1], 0)} in ${x.deepest[0]}</span></div>` : ''}
      <div class="sub">Records from ${esc(titleCase(c.station))}</div></div>`;
}
function xmasSpeak(){
  const f = xmasForecast();
  return `Will it be a white Christmas? Historically, there's a ${xmasPct()} percent chance of at least an inch of snow on the ground here on Christmas morning.` +
    (f == null ? '' : f >= 1 ? ' And this year, the forecast says yes!' : ' So far, this year\'s forecast shows little or no snow on the ground.');
}
/* --- season snowfall so far --- */
const seasonSnowAvail = () => { const c = state.snowClim, m = locNow().m; return !!c && c.now != null && (c.normalSeason ?? 0) >= 3 && (m >= 11 || m <= 4); };
function renderSeasonSnow(){
  const c = state.snowClim; if (!c || c.now == null) return;
  const diff = c.normalToDate == null ? null : c.now - c.normalToDate, pct = c.normalSeason ? Math.min(100, c.now / c.normalSeason * 100) : 0;
  const diffTxt = diff == null ? '--' : Math.abs(diff) < 0.1 ? 'Right at normal' : `${snowFmt(Math.abs(diff))} ${diff > 0 ? 'above' : 'below'}`;
  const big = c.biggest ? `${snowFmt(c.biggest.v)} on ${new Date(c.biggest.date + 'T12:00').toLocaleDateString('en-US', { month:'short', day:'numeric' })}` : 'None yet';
  $('#seasnow').innerHTML = `<div class="panel big-stat"><div class="bl">SNOW SO FAR THIS SEASON</div><div class="bn">${c.now < 0.05 && c.trace ? 'Trace' : snowFmt(c.now)}</div>
      <div class="bl" style="text-transform:none">since July 1</div>
      <div class="ss-bar" title="share of an average season"><i style="width:${pct.toFixed(1)}%"></i></div>
      <div class="bl" style="text-transform:none">${Math.round(pct)}% of a typical season (${snowFmt(c.normalSeason, 0)})</div></div>
    <div class="panel side-rows">
      <div class="row"><span class="k">Normal by today:</span><span>${snowFmt(c.normalToDate)}</span></div>
      <div class="row"><span class="k">Compared to normal:</span><span class="${diff > 0 ? 'cyan' : 'yellow'}">${diffTxt}</span></div>
      <div class="row"><span class="k">Biggest snowfall:</span><span>${big}</span></div>
      <div class="row"><span class="k">All of last winter:</span><span>${snowFmt(c.lastSeason)}</span></div>
      <div class="sub">Records from ${esc(titleCase(c.station))}</div></div>`;
}
function seasonSnowSpeak(){
  const c = state.snowClim, d = c.normalToDate == null ? null : c.now - c.normalToDate, u = v => snowFmt(v).replace('"', ' inches').replace('cm', 'centimeters');
  return `So far this season, ${u(c.now)} of snow has fallen here.` + (d == null ? '' : Math.abs(d) < 0.1 ? ' That\'s right at normal.' : ` That's ${u(Math.abs(d))} ${d > 0 ? 'above' : 'below'} normal for this point in the season.`);
}

/* ================= snowfall forecast map (Open-Meteo grid, next 3 days) ================= */
const SNOWFC_STEPS = [[0.1, '#cfe3f5'], [1, '#9cc9ec'], [2, '#5fa6de'], [4, '#2f74c0'], [6, '#1b4a9a'], [8, '#5b3ea6'], [12, '#8d3fb8'], [18, '#c455b0'], [24, '#ee94d3']];
function snowGridDef(loc){
  const ny = 11, nx = 17, dLat = 4, dLon = Math.min(16, dLat * 1.8 / Math.cos(loc.lat * Math.PI / 180));
  return { nx, ny, s: loc.lat - dLat, n: loc.lat + dLat, w: loc.lon - dLon, e: loc.lon + dLon };
}
const snowFcWanted = () => snowSeason() && !!state.wx && state.loc.lat > 25 && (state.wx.daily.snowfall_sum || []).slice(0, 3).some(v => v > 0);
async function fetchSnowFc(loc){
  return cached(`snowfc2-${locKey(loc)}`, 3 * 3600e3, async () => {
    const g = snowGridDef(loc), pts = [];
    for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) pts.push({ lat: +(g.s + j * (g.n - g.s) / (g.ny - 1)).toFixed(3), lon: +(g.w + i * (g.e - g.w) / (g.nx - 1)).toFixed(3) });
    const data = await multiFetch(pts, { daily:'snowfall_sum', forecast_days:3, precipitation_unit:'inch' });
    return { ...g, v: data.map(d => (d.daily?.snowfall_sum || []).reduce((a, b) => a + (b || 0), 0)), end: data[0].daily.time.at(-1) };
  });
}
/* smooth (Catmull-Rom) interpolation between grid points, so the map shows soft bands rather than diamonds */
function snowAtLL(g, lat, lon){
  const fx = Math.max(0, Math.min(g.nx - 1, (lon - g.w) / (g.e - g.w) * (g.nx - 1))), fy = Math.max(0, Math.min(g.ny - 1, (lat - g.s) / (g.n - g.s) * (g.ny - 1)));
  const i = Math.min(g.nx - 2, Math.floor(fx)), j = Math.min(g.ny - 2, Math.floor(fy)), a = fx - i, b = fy - j;
  const v = (ii, jj) => g.v[Math.max(0, Math.min(g.ny - 1, jj)) * g.nx + Math.max(0, Math.min(g.nx - 1, ii))];
  const cr = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  const row = jj => cr(v(i - 1, jj), v(i, jj), v(i + 1, jj), v(i + 2, jj), a);
  return Math.max(0, cr(row(j - 1), row(j), row(j + 1), row(j + 2), b));
}
/* snow expected here over the same three days, from the main forecast (which is sharper than the grid) */
const snowHere = () => (state.wx?.daily.snowfall_sum || []).slice(0, 3).reduce((a, b) => a + (b || 0), 0) / 2.54;
const snowLab = v => v >= 1 ? snowFmt(v, 0) : v >= 0.1 ? (imp() ? '<1"' : '<3 cm') : (imp() ? '0"' : '0 cm');
const snowFcAvail = () => !!state.snowFc && Math.max(...state.snowFc.v) >= 1 && snowFcWanted();
const snowFcImg = new WeakMap();   // the picture only changes when new data arrives
function snowFcImage(g){
  if (snowFcImg.has(g)) return snowFcImg.get(g);
  const W = 480, H = 300, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(W, H), merc = la => Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360));
  const yN = merc(g.n), yS = merc(g.s), rgb = SNOWFC_STEPS.map(s => hex2rgb(s[1]));
  for (let py = 0; py < H; py++){
    const lat = (2 * Math.atan(Math.exp(yN + (yS - yN) * (py + .5) / H)) - Math.PI / 2) * 180 / Math.PI;
    for (let px = 0; px < W; px++){
      const v = snowAtLL(g, lat, g.w + (g.e - g.w) * (px + .5) / W);
      let k = -1; for (let q = 0; q < SNOWFC_STEPS.length; q++) if (v >= SNOWFC_STEPS[q][0]) k = q;
      if (k < 0) continue;
      const edge = Math.min(px, W - 1 - px, py, H - 1 - py) / (W * 0.06);       // fade out at the edges of the grid
      img.data.set([...rgb[k], Math.round(205 * Math.min(1, edge))], (py * W + px) * 4);
    }
  }
  ctx.putImageData(img, 0, 0);
  const url = cv.toDataURL(); snowFcImg.set(g, url);
  return url;
}
function showSnowFc(){
  const g = state.snowFc, here = snowHere(), steps = SNOWFC_STEPS.slice(1);
  xMap('<span class="leg-name">SNOW</span>' + steps.map(([v, c]) => `<span class="sw"><i style="background:${c}"></i>${imp() ? v + '"' : Math.round(v * 2.54) + ' cm'}</span>`).join(''),
    `<small>NEXT 3 DAYS · THROUGH ${esc(dayName(g.end, true).toUpperCase())}</small>Your area: ${esc(snowRange(here))}`);
  map2.fitBounds([[g.s, g.w], [g.n, g.e]], { padding:[0, 0], animate:false });
  L.imageOverlay(snowFcImage(g), [[g.s, g.w], [g.n, g.e]], { interactive:false, className:'snowfc-img', zIndex:2 }).addTo(xLayer);
  const minGap = map2.getSize().x * 0.11, placed = [map2.latLngToContainerPoint([state.loc.lat, state.loc.lon])];
  for (const c of state.regional || []){
    if (c.lat < g.s || c.lat > g.n || c.lon < g.w || c.lon > g.e) continue;
    const p = map2.latLngToContainerPoint([c.lat, c.lon]);
    if (placed.some(q => Math.abs(q.x - p.x) < minGap && Math.abs(q.y - p.y) < minGap * 0.45)) continue;
    placed.push(p);
    L.marker([c.lat, c.lon], { interactive:false, icon: L.divIcon({ className:'', iconSize:[0, 0],
      html:`<div class="xlab"><b>${esc(snowLab(snowAtLL(g, c.lat, c.lon)))}</b>${esc(c.name)}</div>` }) }).addTo(xLayer);
  }
  locMarker().addTo(xLayer);
  return explore(null, { bounds: [[g.s - 1, g.w - 2], [g.n + 1, g.e + 2]], min: Math.max(3, Math.floor(map2.getZoom()) - 1), max: 10 });
}
function snowFcSpeak(){
  const g = state.snowFc, here = snowHere();
  const top = (state.regional || []).map(c => ({ c, v: snowAtLL(g, c.lat, c.lon) })).sort((a, b) => b.v - a.v)[0];
  return `Here's the snowfall forecast for the next three days. ${here < 0.1 ? 'Your area should stay mostly dry' : `Your area could pick up ${snowSay(here)}`}.` +
    (top && top.v >= Math.max(2, here * 1.5) ? ` The heaviest totals nearby are around ${top.c.name}, with ${snowSay(top.v)} possible.` : '');
}

/* ================= winter storm severity index (NOAA WPC) ================= */
const WSSI_URL = 'https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/wpc_wssi/MapServer/';
const WSSI = { 'WINTER WEATHER AREA':[0, 'Limited', '#a9d3f0'], MINOR:[1, 'Minor', '#ffe066'], MODERATE:[2, 'Moderate', '#ff9a3c'], MAJOR:[3, 'Major', '#e8382c'], EXTREME:[4, 'Extreme', '#b23ad1'] };
async function fetchWssi(){
  const q = id => getJSON(`${WSSI_URL}${id}/query?` + new URLSearchParams({ where:'1=1', outFields:'impact,start_time,end_time', outSR:4326, maxAllowableOffset:0.02, f:'geojson' }), 40000).catch(() => null);
  const [all, ...days] = await Promise.all([4, 1, 2, 3].map(q));
  if (!all) throw new Error('winter storm severity index unavailable');
  const keep = j => (j?.features || []).filter(f => f.geometry && WSSI[f.properties.impact]);
  return { all: keep(all), days: days.map(keep) };
}
const wssiLvl = f => WSSI[f.properties.impact][0];
function wssiAt(feats){ let best = -1; for (const f of feats || []) if (wssiLvl(f) > best && geomHas(f.geometry, state.loc.lon, state.loc.lat)) best = wssiLvl(f); return best; }
const wssiAvail = () => inLower48() && !!state.wssi && state.wssi.all.some(f => wssiLvl(f) >= 1);
function wssiLocal(){
  const lvl = wssiAt(state.wssi.all), byDay = state.wssi.days.map(wssiAt), day = byDay.indexOf(Math.max(...byDay));
  return { lvl, day: lvl >= 0 && day >= 0 ? day : null };
}
function wssiText(){
  const { lvl, day } = wssiLocal();
  if (lvl < 0) return 'No winter impacts expected for your area';
  const name = Object.values(WSSI).find(w => w[0] === lvl)[1], when = day == null || !state.wx ? '' : ` · peak ${day === 0 ? 'today' : dayName(state.wx.daily.time[day], true)}`;
  return lvl === 0 ? `Your area: limited winter impacts${when}` : `Your area: ${name} impacts${when}`;
}
function showWssi(){
  xMap('<span class="leg-name">IMPACT</span>' + Object.values(WSSI).map(([, n, c]) => `<span class="sw"><i style="background:${c}"></i>${n}</span>`).join(''),
    `<small>NEXT 3 DAYS · WINTER STORM SEVERITY</small>${esc(wssiText())}`);
  map2.fitBounds([[25, -124.5], [49, -67.5]], { padding:[10, 10], animate:false });
  [...state.wssi.all].sort((a, b) => wssiLvl(a) - wssiLvl(b)).forEach(f => {
    const c = WSSI[f.properties.impact][2];
    L.geoJSON(f, { interactive:false, style:{ color:c, weight:1.5, fillColor:c, fillOpacity: wssiLvl(f) === 0 ? 0.35 : 0.6 } }).addTo(xLayer);
  });
  locMarker().addTo(xLayer);
  return explore(null);
}
function wssiSpeak(){
  const { lvl, day } = wssiLocal(), top = Math.max(...state.wssi.all.map(wssiLvl)), topName = Object.values(WSSI).find(w => w[0] === top)[1].toLowerCase();
  const local = lvl < 0 ? 'No winter storm impacts are expected in your area over the next three days' :
    `Your area could see ${Object.values(WSSI).find(w => w[0] === lvl)[1].toLowerCase()} winter storm impacts${day != null && state.wx ? `, mainly ${day === 0 ? 'today' : dayName(state.wx.daily.time[day], true)}` : ''}`;
  return `Now, the winter storm severity outlook. ${local}.${top > Math.max(lvl, 0) ? ` Elsewhere, ${topName} impacts are expected.` : ''}`;
}

/* ================= local storm reports (NWS, past 48 hours) ================= */
const LSR_URL = 'https://mapservices.weather.noaa.gov/vector/rest/services/obs/nws_local_storm_reports/MapServer/1/query';
// kind: [label, symbol, weight]
const LSR_KIND = { Snow:['Snow', '❄', 5], 'Heavy Snow':['Heavy snow', '❄', 6], Blizzard:['Blizzard', '❄', 7], 'Ice Storm':['Ice storm', '🧊', 7], 'Freezing Rain':['Freezing rain', '🧊', 5],
  Sleet:['Sleet', '🧊', 4], Tornado:['Tornado', '🌪', 10], 'Funnel Cloud':['Funnel cloud', '🌪', 3], Waterspout:['Waterspout', '🌪', 3], Hail:['Hail', '⚪', 6],
  'Tstm Wnd Dmg':['Storm damage', '💨', 8], 'Non-Tstm Wnd Dmg':['Wind damage', '💨', 7], 'Tstm Wnd Gst':['Storm gust', '💨', 5], 'Non-Tstm Wnd Gst':['Wind gust', '💨', 4],
  'High Sust Winds':['High winds', '💨', 4], 'Flash Flood':['Flash flood', '🌊', 8], Flood:['Flooding', '🌊', 6], Rain:['Heavy rain', '💧', 2] };
async function fetchLsr(loc){
  const r = 3.4, rx = Math.min(9, r / Math.cos(loc.lat * Math.PI / 180));
  const j = await getJSON(LSR_URL + '?' + new URLSearchParams({ where:'1=1', geometry:[loc.lon - rx, loc.lat - r, loc.lon + rx, loc.lat + r].map(v => v.toFixed(3)).join(','),
    geometryType:'esriGeometryEnvelope', inSR:4326, spatialRel:'esriSpatialRelIntersects', outFields:'descript,loc_desc,state,magnitude,units,valid_time', outSR:4326, f:'geojson', resultRecordCount:500 }), 30000);
  return (j.features || []).map(f => { const p = f.properties, c = f.geometry?.coordinates || [];
    const t = typeof p.valid_time === 'number' ? p.valid_time : Date.parse(String(p.valid_time).replace(' ', 'T').replace(/\+00(:00)?$/, 'Z'));
    return { kind: p.descript, place: String(p.loc_desc || '').replace(/^\d+(\.\d+)?\s+[NSEW]{1,3}\s+/, ''), st: p.state, mag: parseFloat(p.magnitude), units: String(p.units || '').toLowerCase(), at: t, lat: c[1], lon: c[0] };
  }).filter(x => LSR_KIND[x.kind] && isFinite(x.lat) && Date.now() - x.at < 50 * 3600e3);
}
function lsrMag(x){
  if (!isFinite(x.mag) || x.mag <= 0) return '';
  if (/mph|kt|knot/.test(x.units)){ const mph = /kt|knot/.test(x.units) ? x.mag * 1.151 : x.mag; return imp() ? `${Math.round(mph)} mph` : `${Math.round(mph * 1.609)} km/h`; }
  if (/inch|in/.test(x.units)) return x.kind === 'Hail' ? (imp() ? `${x.mag.toFixed(2)}"` : `${(x.mag * 2.54).toFixed(1)} cm`) : (imp() ? `${x.mag.toFixed(1)}"` : `${Math.round(x.mag * 2.54)} cm`);
  return '';
}
const lsrScore = x => LSR_KIND[x.kind][2] * 100 + (isFinite(x.mag) ? x.mag : 0);
const lsrTop = () => [...state.lsr].sort((a, b) => lsrScore(b) - lsrScore(a));
const lsrAvail = () => inUS() && (state.lsr?.length || 0) >= 3;
const lsrAgo = t => { const h = (Date.now() - t) / 3600e3; return h < 1 ? `${Math.max(1, Math.round(h * 60))} min ago` : `${Math.round(h)} hr ago`; };
function showLsr(){
  const top = lsrTop(), rows = top.slice(0, 7).map(x => `<div class="lsr-row"><span class="lsr-s">${LSR_KIND[x.kind][1]}</span><span class="lsr-p">${esc(titleCase(x.place))}${x.st ? ', ' + esc(x.st) : ''}<small>${esc(LSR_KIND[x.kind][0])} · ${lsrAgo(x.at)}</small></span><b>${esc(lsrMag(x))}</b></div>`).join('');
  xMap(null, null, `<div class="lsr-head">LATEST REPORTS</div>${rows}<div class="lsr-src">${state.lsr.length} reports · NWS spotters &amp; observers</div>`);
  const pts = top.slice(0, 150);
  map2.fitBounds(L.latLngBounds([...pts.map(x => [x.lat, x.lon]), [state.loc.lat, state.loc.lon]]).pad(0.08), { paddingTopLeft:[20, 20], paddingBottomRight:[map2.getSize().x * 0.44, 20], animate:false, maxZoom:9 });
  for (const x of [...pts].reverse()){
    const m = lsrMag(x);
    L.marker([x.lat, x.lon], { interactive:false, icon: L.divIcon({ className:'', iconSize:[0, 0], html:`<div class="lsr-pin"><i>${LSR_KIND[x.kind][1]}</i>${m ? `<b>${esc(m)}</b>` : ''}</div>` }) }).addTo(xLayer);
  }
  locMarker().addTo(xLayer);
  return explore(null);
}
function lsrSpeak(){
  const snow = state.lsr.filter(x => /Snow|Blizzard/.test(x.kind) && x.mag > 0).sort((a, b) => b.mag - a.mag)[0], t = lsrTop()[0];
  if (snow) return `Here are the latest storm reports. The heaviest snow reported nearby was ${lsrMag(snow).replace('"', ' inches').replace('cm', 'centimeters')} at ${titleCase(snow.place)}.`;
  return `Here are the latest storm reports from the past two days, including ${LSR_KIND[t.kind][0].toLowerCase()} near ${titleCase(t.place)}.`;
}

/* ================= 24-hour temperature change map ================= */
async function fetchTchange(loc){
  return cached(`tchange2-${locKey(loc)}-${settings.units}`, 60 * 60e3, async () => {
    const [d] = await multiFetch([loc], { hourly:'temperature_2m', past_days:1, forecast_days:1, timezone:'GMT' });   // just this spot; the cities come with the national map
    const t = d.hourly.time, i = Math.floor((Date.now() - Date.parse(t[0] + 'Z')) / 3600e3), a = d.hourly.temperature_2m[i], b = d.hourly.temperature_2m[i - 24];
    return { local: a == null || b == null ? null : { now: a, chg: a - b } };
  });
}
const tchBig = () => imp() ? 10 : 6;
const tchCities = () => (state.natmap || []).filter(c => c.chg != null);
const tchangeAvail = () => inLower48() && tchCities().some(c => Math.abs(c.chg) >= tchBig());
function tchColor(v){
  const k = Math.min(1, Math.abs(v) / (imp() ? 25 : 14));
  if (Math.abs(v) < (imp() ? 3 : 1.7)) return '#8c93a8';
  return v > 0 ? `hsl(${18 - k * 14} ${70 + k * 25}% ${58 - k * 14}%)` : `hsl(${205 + k * 20} ${70 + k * 25}% ${60 - k * 16}%)`;
}
const tchSigned = v => (v > 0.5 ? '+' : v < -0.5 ? '−' : '') + Math.abs(Math.round(v)) + '°';
function tchLocalText(){
  const l = state.tchange?.local; if (!l) return '';
  const v = Math.round(l.chg); return Math.abs(v) < 2 ? 'Your area: about the same as yesterday' : `Your area: ${Math.abs(v)}° ${v > 0 ? 'warmer' : 'colder'} than yesterday`;
}
function renderTchange(){
  if (!xLayer || map2Mode !== 'x' || state.segId !== 'tchange') return;
  xLayer.clearLayers();
  const minGap = map2.getSize().x * 0.075, placed = [];
  for (const c of tchCities()){
    const p = map2.latLngToContainerPoint([c.lat, c.lon]);
    if (placed.some(q => Math.abs(q.x - p.x) < minGap && Math.abs(q.y - p.y) < minGap * 0.7)) continue;
    placed.push(p);
    L.marker([c.lat, c.lon], { interactive:false, icon: L.divIcon({ className:'', iconSize:[0, 0],
      html:`<div class="tch"><b style="background:${tchColor(c.chg)}">${tchSigned(c.chg)}</b><span>${esc(c.name)}</span></div>` }) }).addTo(xLayer);
  }
  locMarker().addTo(xLayer);
}
function showTchange(){
  const v = imp() ? [-20, -10, 0, 10, 20] : [-11, -6, 0, 6, 11];
  xMap('<span class="leg-name">CHANGE</span>' + v.map(x => `<span class="sw"><i style="background:${tchColor(x)}"></i>${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x)}°</span>`).join(''),
    `<small>SINCE THIS TIME YESTERDAY</small>${esc(tchLocalText())}`);
  map2.fitBounds([[25, -124.5], [49, -67.5]], { padding:[10, 10], animate:false });
  renderTchange();
  return explore(renderTchange);
}
function tchangeSpeak(){
  const c = tchCities(), hot = c.reduce((a, b) => b.chg > a.chg ? b : a), cold = c.reduce((a, b) => b.chg < a.chg ? b : a), l = state.tchange?.local;
  const loc = !l || Math.abs(l.chg) < 2 ? "it's about the same temperature as yesterday at this time" : `it's ${Math.abs(R(l.chg))} degrees ${l.chg > 0 ? 'warmer' : 'colder'} than yesterday at this time`;
  return `Here in ${placeShort()}, ${loc}.` + (hot.chg >= tchBig() ? ` The biggest warm-up is in ${hot.name}, up ${R(hot.chg)} degrees.` : '') + (cold.chg <= -tchBig() ? ` ${cold.name} is ${R(-cold.chg)} degrees colder.` : '');
}

/* ================= next few hours: rain & snow timeline (Open-Meteo 15-minute data) ================= */
function nowcast(){
  const m = state.wx?.minutely_15; if (!m?.precipitation) return null;
  const off = (state.wx.utc_offset_seconds || 0) * 1000, now = Date.now();
  const rows = m.time.map((t, i) => ({ iso: t, at: Date.parse(t + 'Z') - off, p: m.precipitation[i] || 0, s: m.snowfall?.[i] || 0 })).filter(r => r.at + 15 * 60e3 > now).slice(0, 12);
  if (rows.length < 6) return null;
  const wet = r => r.p >= 0.1, anyWet = rows.slice(0, 8).some(wet);
  if (!anyWet && !wet(rows[0])) return { rows, head:null };
  const wetRows = rows.filter(wet), snowy = wetRows.filter(r => r.s > 0).length >= wetRows.length / 2;
  const kind = snowy ? (wetRows.some(r => r.s * 10 < r.p * 0.6) ? 'Mixed snow and rain' : 'Snow') : 'Rain';
  const heavy = Math.max(...wetRows.map(r => r.p)) >= 1.5 ? 'Heavy ' + kind.toLowerCase() : kind;
  const start = rows.findIndex(wet), stop = rows.findIndex((r, i) => i > start && !wet(r) && rows.slice(i, i + 2).every(x => !wet(x)));
  let head, say;
  if (start > 0){ head = `${heavy} starting around ${clock12(rows[start].iso)}`; say = `${heavy.toLowerCase()} should begin around ${clock12(rows[start].iso)}`; }
  else if (stop > 0){ head = `${heavy} ending around ${clock12(rows[stop].iso)}`; say = `${heavy.toLowerCase()} should taper off around ${clock12(rows[stop].iso)}`; }
  else { head = `${heavy} continuing for the next few hours`; say = `${heavy.toLowerCase()} continues for at least the next few hours`; }
  return { rows, head, say, snowy };
}
const nowcastAvail = () => !!nowcast()?.head;
function renderNowcast(){
  const n = nowcast(); if (!n?.head) return;
  const bars = n.rows.map((r, i) => { const h = r.p < 0.05 ? 0 : Math.max(8, Math.min(100, Math.sqrt(r.p / 3) * 100));
    return `<div class="nc-col"><div class="nc-bar"><i class="${r.s > 0 ? 'snow' : ''}" style="height:${h}%"></i></div><span>${i === 0 ? 'NOW' : i % 2 ? '' : clock12(r.iso).replace(':00', '').replace(' ', '')}</span></div>`; }).join('');
  $('#nowcast').innerHTML = `<div class="panel nc-head">${n.snowy ? '❄' : '💧'} ${esc(n.head)}</div>
    <div class="panel nc-chart"><div class="nc-scale"><span>HEAVY</span><span>MODERATE</span><span>LIGHT</span></div><div class="nc-bars">${bars}</div></div>
    <div class="hcap">Every 15 minutes · ${n.snowy ? 'white bars are snow' : 'blue bars are rain'}</div>`;
}
const nowcastSpeak = () => { const n = nowcast(); return `Looking at the next few hours, ${n.say}.`; };

/* ================= the week in review (past 7 days) ================= */
const recapDay = () => { const wd = locNow().wd; return wd === 0 || wd === 1; };
async function fetchWeekRecap(loc){
  return cached(`week-${locKey(loc)}-${settings.units}-${locNow().d}`, 3 * 3600e3, async () => {
    const j = await getJSON('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({ latitude: loc.lat, longitude: loc.lon, ...unitParams(), timezone:'auto',
      past_days:7, forecast_days:1, precipitation_unit: imp() ? 'inch' : 'mm', daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum' }));
    const d = j.daily, n = d.time.length - 1;
    return [...Array(7)].map((_, k) => n - 7 + k).map(i => ({ date: d.time[i], code: d.weather_code[i], hi: d.temperature_2m_max[i], lo: d.temperature_2m_min[i], p: d.precipitation_sum[i] || 0, s: d.snowfall_sum[i] || 0 }));
  });
}
const recapAvail = () => recapDay() && (state.week?.length || 0) === 7;
function renderRecap(){
  const w = state.week; if (!w) return;
  const pf = v => imp() ? `${v.toFixed(2)}"` : `${v.toFixed(v < 10 ? 1 : 0)} mm`, sf = v => imp() ? `${v.toFixed(1)}"` : `${v.toFixed(1)} cm`;
  const hot = w.reduce((a, b) => b.hi > a.hi ? b : a), cold = w.reduce((a, b) => b.lo < a.lo ? b : a), rain = w.reduce((a, b) => a + b.p, 0), snow = w.reduce((a, b) => a + b.s, 0);
  const wet = w.filter(x => x.p >= (imp() ? 0.01 : 0.3)).length;
  $('#recap').innerHTML = `<div class="rc-days">${w.map(x => `<div class="panel rc-day"><div class="dn">${dayName(x.date)}</div><div class="di icon-wrap">${icon(x.code, 1)}</div>
      <div class="rc-t"><b class="yellow">${T(x.hi)}</b><b class="cyan">${T(x.lo)}</b></div><div class="rc-p">${x.s >= 0.1 ? '❄ ' + sf(x.s) : x.p >= (imp() ? 0.01 : 0.3) ? '💧 ' + pf(x.p) : '—'}</div></div>`).join('')}</div>
    <div class="panel rc-sum"><span>Warmest <b class="yellow">${T(hot.hi)}</b> ${dayName(hot.date)}</span><span>Coldest <b class="cyan">${T(cold.lo)}</b> ${dayName(cold.date)}</span>
      <span>Precipitation <b>${pf(rain)}</b></span>${snow >= 0.1 ? `<span>Snow <b>${sf(snow)}</b></span>` : `<span>Wet days <b>${wet} of 7</b></span>`}</div>`;
}
function recapSpeak(){
  const w = state.week, hot = w.reduce((a, b) => b.hi > a.hi ? b : a), cold = w.reduce((a, b) => b.lo < a.lo ? b : a), snow = w.reduce((a, b) => a + b.s, 0);
  return `Looking back at the past week: the warmest day was ${dayName(hot.date, true)} at ${R(hot.hi)} degrees, and the coldest morning was ${dayName(cold.date, true)} at ${R(cold.lo)}.` +
    (snow >= 0.5 ? ` About ${snowFmt(imp() ? snow : snow / 2.54).replace('"', ' inches').replace('cm', 'centimeters')} of snow fell.` : '');
}

/* ================= desktop alerts (browser notifications) ================= */
const canNotify = () => 'Notification' in window;
function notifyAlerts(){
  if (!settings.notify || !canNotify() || Notification.permission !== 'granted') return;
  const seen = new Set(store.get('sw24.notified') || []);
  const fresh = state.alerts.filter(a => a.id && a.id !== 'sw24-test' && !seen.has(a.id));
  for (const a of fresh.slice(0, 3)){
    try{ const n = new Notification(`⚠ ${a.event} — ${placeShort()}`, { body: trim(a.headline || a.description || '', 180), tag: a.id, icon:'icon.svg', requireInteraction: a.severity === 'Extreme' });
      n.onclick = () => { window.focus(); n.close(); }; }catch{}
  }
  if (fresh.length) store.set('sw24.notified', [...seen, ...fresh.map(a => a.id)].slice(-100));
}
async function setNotify(on){
  if (on && canNotify() && Notification.permission !== 'granted') on = (await Notification.requestPermission()) === 'granted';
  settings.notify = on; saveSettings();
  $('#setNotify').checked = on;
  $('#notifyNote').textContent = !canNotify() ? 'This browser does not support desktop alerts.' : Notification.permission === 'denied' ? 'Notifications are blocked for this site — allow them in your browser\'s site settings.' : '';
  if (on){
    store.set('sw24.notified', [...new Set([...(store.get('sw24.notified') || []), ...state.alerts.map(a => a.id)])].slice(-100));   // don't repeat what's already on screen
    try{ new Notification('SkyWatch 24 desktop alerts are on', { body:`You'll get a pop-up when a new weather alert is issued for ${state.loc?.name || 'your area'} while SkyWatch is open.`, icon:'icon.svg' }); }catch{}
  }
}

/* ================= split screen: the side panel for wide monitors ================= */
function renderSidecar(){
  const box = $('#sidecar'); if (!box || settings.shape !== 'split' || !state.wx) return;
  const c = state.wx.current, d = state.wx.daily, n = nowcast(), a = state.alerts[0];
  const days = [0, 1, 2, 3].map(i => `<div class="sc-day"><span class="sc-dn">${i === 0 ? 'Today' : dayName(d.time[i])}</span><span class="sc-di icon-wrap">${icon(d.weather_code[i], 1)}</span>
    <span class="yellow">${T(d.temperature_2m_max[i])}</span><span class="cyan">${T(d.temperature_2m_min[i])}</span><span class="sc-pp">💧${d.precipitation_probability_max[i] ?? 0}%</span></div>`).join('');
  const aq = state.aq ? aqiCat(state.aq.us_aqi) : null;
  box.innerHTML = `<div class="sc-top">AT A GLANCE<small>${esc(state.loc.name)}</small></div>
    ${a ? `<div class="sc-alert">⚠ ${esc(a.event)}${state.alerts.length > 1 ? ` <small>+${state.alerts.length - 1} more</small>` : ''}</div>` : ''}
    <div class="sc-panel sc-now"><span class="sc-icon icon-wrap">${icon(c.weather_code, c.is_day)}</span><span class="sc-temp">${T(c.temperature_2m)}</span>
      <span class="sc-cond">${esc(cond(c.weather_code))}<small>Feels like ${T(c.apparent_temperature)} · ${c.wind_speed_10m < 1 ? 'Calm' : `${compass(c.wind_direction_10m)} ${R(c.wind_speed_10m)} ${spdUnit()}`}</small></span></div>
    ${n?.head ? `<div class="sc-panel sc-nc">${n.snowy ? '❄' : '💧'} ${esc(n.head)}</div>` : ''}
    <div class="sc-panel sc-days">${days}</div>
    <div class="sc-panel sc-foot"><span>☀ ${clock12(d.sunrise[0])}</span><span>☾ ${clock12(d.sunset[0])}</span>${aq ? `<span><i class="dot" style="background:${aq[2]}"></i>AQI ${R(state.aq.us_aqi)}</span>` : ''}</div>`;
}
setInterval(() => { try{ renderSidecar(); }catch{} }, 60e3);

/* ================= old-TV look ================= */
function applyCrt(){ document.body.classList.toggle('crt', !!settings.crt); }

/* ================= screen order ================= */
/* SEGS in the order the person chose. Screens they never placed (new ones) keep their spot next to their usual neighbor. */
function orderedSegs(){
  const o = (settings.order || []).filter(id => SEGS.some(s => s.id === id && !s.fixed));
  if (!o.length) return SEGS;
  const list = [...o];
  SEGS.forEach((s, i) => {
    if (list.includes(s.id)) return;
    let at = 0; for (let k = i - 1; k >= 0; k--){ const p = list.indexOf(SEGS[k].id); if (p >= 0){ at = p + 1; break; } }
    list.splice(at, 0, s.id);
  });
  return list.map(id => SEGS.find(s => s.id === id));
}
const SEG_NAMES = { national:'National Radar', travel:'Travel Forecast', tropical:'Tropical Update', holiday:'Holiday Travel' };
const segName = s => typeof s.title === 'function' ? (SEG_NAMES[s.id] || s.id) : s.title;
function renderSegOrder(){
  $('#segChecks').innerHTML = orderedSegs().filter(s => !s.fixed).map(s => `<div class="seg-row" draggable="true" data-id="${s.id}"><span class="grip" aria-hidden="true">⠿</span>
    <label><input type="checkbox" data-seg="${s.id}" ${settings.disabled.includes(s.id) ? '' : 'checked'}> ${esc(segName(s))}</label>
    <button type="button" class="btn small" data-mv="-1" aria-label="Move ${esc(segName(s))} up">▲</button><button type="button" class="btn small" data-mv="1" aria-label="Move ${esc(segName(s))} down">▼</button></div>`).join('');
}
function saveSegOrder(){ settings.order = [...$$('#segChecks .seg-row')].map(r => r.dataset.id); saveSettings(); }
function setupSegOrder(){
  const box = $('#segChecks');
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-mv]'); if (!b) return;
    const row = b.closest('.seg-row'), sib = +b.dataset.mv < 0 ? row.previousElementSibling : row.nextElementSibling;
    if (!sib) return;
    +b.dataset.mv < 0 ? box.insertBefore(row, sib) : box.insertBefore(sib, row);
    saveSegOrder(); b.focus();
  });
  let drag = null;
  box.addEventListener('dragstart', e => { drag = e.target.closest('.seg-row'); drag?.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
  box.addEventListener('dragend', () => { drag?.classList.remove('dragging'); drag = null; saveSegOrder(); });
  box.addEventListener('dragover', e => {
    if (!drag) return; e.preventDefault();
    const over = e.target.closest('.seg-row'); if (!over || over === drag) return;
    const r = over.getBoundingClientRect();
    box.insertBefore(drag, e.clientY > r.top + r.height / 2 ? over.nextElementSibling : over);
  });
  $('#segReset').onclick = () => { settings.order = []; saveSettings(); renderSegOrder(); };
}

/* Spanish titles for the new screens */
Object.assign(ES, { 'Next Few Hours':'Próximas Horas', 'Snowfall Forecast':'Pronóstico de Nieve', 'Winter Storm Severity':'Severidad de Tormentas Invernales',
  'Storm Reports':'Reportes de Tormentas', '24-Hour Temp Change':'Cambio en 24 Horas', 'Season Snowfall':'Nieve de la Temporada',
  'White Christmas Watch':'¿Navidad Blanca?', 'The Week in Review':'Resumen de la Semana', 'AT A GLANCE':'DE UN VISTAZO' });
