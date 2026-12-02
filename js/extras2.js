'use strict';
/* ================================================================
   SkyWatch 24 — extras, part 2
   Phone remote, share link, saved places, river gauges, smoke & drought,
   tides, golden hour, frost dates, holiday travel, Spanish, hunting &
   ice fishing, and the Weather Story opener.
   Loaded after extras.js and before app.js.
   ================================================================ */

/* ================= weather story: one big headline for the days ahead ================= */
function weatherStory(){
  const d = state.wx.daily, n = Math.min(7, d.time.length), day = i => i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayName(d.time[i], true);
  const hiF = i => toF(d.temperature_2m_max[i]), cm2in = v => (v || 0) / 2.54;
  const sev = typeof severeAlerts === 'function' ? severeAlerts() : [];
  if (sev.length) return { icon: 95, head: sev[0].event.toUpperCase(), sub: 'Stay alert and be ready to act', tone: 'bad' };
  const winter = state.alerts.find(a => /Winter Storm Warning|Blizzard|Ice Storm/.test(a.event || ''));
  if (winter) return { icon: 75, head: winter.event.toUpperCase(), sub: trim(winter.headline || 'Travel could be difficult', 90), tone: 'bad' };
  for (let i = 0; i < Math.min(4, n); i++){
    const s = cm2in(d.snowfall_sum?.[i]) + (i + 1 < n ? cm2in(d.snowfall_sum?.[i + 1]) * 0.5 : 0);
    if (cm2in(d.snowfall_sum?.[i]) >= 2.5){
      const lo = Math.max(1, Math.floor(cm2in(d.snowfall_sum[i]) * 0.7)), hi = Math.ceil(cm2in(d.snowfall_sum[i]) * 1.3);
      return { icon: 75, head: i <= 1 ? 'SNOW ON THE WAY' : `SNOW ARRIVES ${day(i).toUpperCase()}`, sub: imp() ? `${lo}–${hi} inches possible ${i === 0 ? 'today' : i === 1 ? 'tomorrow' : 'on ' + day(i)}` : `${R(lo * 2.54)}–${R(hi * 2.54)} cm possible`, tone: 'snow' };
    }
    void s;
  }
  for (let i = 1; i < Math.min(5, n); i++){
    const drop = hiF(i - 1) - hiF(i), rise = hiF(i) - hiF(i - 1);
    if (drop >= 15) return { icon: 3, head: `COLD SNAP ARRIVES ${day(i).toUpperCase()}`, sub: `Highs fall from ${T(d.temperature_2m_max[i - 1])} to ${T(d.temperature_2m_max[i])}`, tone: 'cold' };
    if (rise >= 15) return { icon: 1, head: `BIG WARM-UP ${i === 1 ? 'TOMORROW' : 'BY ' + day(i).toUpperCase()}`, sub: `Highs jump from ${T(d.temperature_2m_max[i - 1])} to ${T(d.temperature_2m_max[i])}`, tone: 'warm' };
  }
  for (let i = 0; i < Math.min(3, n); i++){
    if (d.weather_code[i] >= 95 && (d.precipitation_probability_max[i] ?? 0) >= 50) return { icon: 95, head: `STORMS ${i === 0 ? 'TODAY' : day(i).toUpperCase()}`, sub: 'Thunder and lightning possible — stay weather-aware', tone: 'bad' };
    if (hiF(i) >= 95) return { icon: 0, head: 'HEAT WAVE', sub: `Highs near ${T(d.temperature_2m_max[i])} — stay cool and hydrated`, tone: 'warm' };
    if ((d.precipitation_probability_max[i] ?? 0) >= 75 && d.weather_code[i] >= 61 && !SNOW_CODES.includes(d.weather_code[i]))
      return { icon: 65, head: `SOAKING RAIN ${i === 0 ? 'TODAY' : day(i).toUpperCase()}`, sub: 'Keep the umbrella handy', tone: 'rain' };
    if (toF(d.temperature_2m_min[i]) <= 0) return { icon: 3, head: 'BITTER COLD', sub: `Lows near ${T(d.temperature_2m_min[i])} — dress in layers`, tone: 'cold' };
  }
  let dry = 0; while (dry < n && (d.precipitation_probability_max[dry] ?? 0) < 30) dry++;
  if (dry >= 3) return { icon: d.weather_code[0] <= 2 ? 1 : 2, head: 'QUIET WEATHER', sub: `Dry ${dry >= n ? 'all week' : 'through ' + dayName(d.time[dry - 1], true)}, with highs ${T(Math.min(...d.temperature_2m_max.slice(0, dry)))}–${T(Math.max(...d.temperature_2m_max.slice(0, dry)))}`, tone: 'calm' };
  return { icon: d.weather_code[1], head: 'UNSETTLED WEATHER', sub: 'Several chances for rain or snow this week', tone: 'rain' };
}
// The Weather Story screen: the headline and explanation, plus a 3-day strip.
function renderStory(){
  const s = weatherStory(), d = state.wx.daily;
  const strip = [0, 1, 2].map(i => `<div class="st-day"><b>${i === 0 ? 'Today' : dayName(d.time[i])}</b><span class="icon-wrap">${icon(d.weather_code[i], 1)}</span>
    <span><i class="yellow">${T(d.temperature_2m_max[i])}</i> <i class="cyan">${T(d.temperature_2m_min[i])}</i></span></div>`).join('');
  $('#story').innerHTML = `<div class="panel story ${s.tone}"><div class="st-icon icon-wrap">${icon(s.icon, 1)}</div>
    <div class="st-text"><div class="st-kicker">THE WEATHER STORY</div><div class="st-head">${esc(s.head)}</div><div class="st-sub">${esc(s.sub)}</div></div></div>
    <div class="st-strip">${strip}</div>`;
}

/* ================= saved places at a glance ================= */
async function fetchFavs(){
  const favs = state.favs.slice(0, 8);
  if (favs.length < 2) return null;
  return cached(`favs-${favs.map(f => locKey(f)).join('|')}-${settings.units}`, 20 * 60e3, async () => {
    const data = await multiFetch(favs, { current:'temperature_2m,weather_code,is_day', daily:'temperature_2m_max,temperature_2m_min', forecast_days:1 });
    return favs.map((f, i) => ({ name: f.name, key: locKey(f), t: data[i].current.temperature_2m, code: data[i].current.weather_code, day: data[i].current.is_day,
      hi: data[i].daily.temperature_2m_max[0], lo: data[i].daily.temperature_2m_min[0] }));
  });
}
// Your Places screen: conditions now at each saved location.
function renderFavs(){
  const f = state.favData; if (!f) return;
  $('#favGrid').innerHTML = f.map(p => `<div class="panel fav${p.key === locKey() ? ' here' : ''}"><div class="fn">${esc(p.name.split(',')[0])}<small>${esc(p.name.split(',').slice(1).join(',').trim())}</small></div>
    <div class="fi icon-wrap">${icon(p.code, p.day)}</div><div class="ft">${T(p.t)}</div>
    <div class="fc">${cond(p.code)}</div><div class="fhl"><span class="yellow">${T(p.hi)}</span> / <span class="cyan">${T(p.lo)}</span></div></div>`).join('');
  $('#favGrid').style.setProperty('--n', Math.min(4, f.length));
}

/* ================= river gauges (NOAA National Water Prediction Service) ================= */
const FLOOD = { no_flooding:['Normal', '#3ccf4e', 0], action:['Near flood', '#ffd400', 1], minor:['Minor flood', '#ff9a1f', 2], moderate:['Moderate flood', '#ff3b30', 3], major:['Major flood', '#d61ad6', 4] };
// River gauges near the location with their stage, flood levels and forecast (NOAA NWPS, cached 30 minutes).
async function fetchRivers(loc){
  return cached(`rivers-${locKey(loc)}`, 30 * 60e3, async () => {
    const box = r => getJSON('https://api.water.noaa.gov/nwps/v1/gauges?' + new URLSearchParams({ 'bbox.xmin': loc.lon - r * 1.4, 'bbox.ymin': loc.lat - r, 'bbox.xmax': loc.lon + r * 1.4, 'bbox.ymax': loc.lat + r, srid:'EPSG_4326' }));
    let g = [];
    for (const r of [0.5, 1]){ g = ((await box(r)).gauges || []).filter(x => x.status?.observed?.primary > -900 && x.status.observed.primaryUnit === 'ft'); if (g.length >= 3) break; }
    if (!g.length) return null;
    g = g.map(x => ({ ...x, d: km(loc.lat, loc.lon, x.latitude, x.longitude) })).sort((a, b) => a.d - b.d).slice(0, 6);
    // flood stages and forecast trend come from each gauge's detail page
    const details = await Promise.all(g.map(x => getJSON('https://api.water.noaa.gov/nwps/v1/gauges/' + x.lid).catch(() => null)));
    return g.map((x, i) => {
      const fc = details[i]?.flood?.categories || {}, st = s => (s?.stage > -900 ? s.stage : null);
      const obs = x.status.observed, fcs = x.status.forecast;
      return { lid: x.lid, name: x.name, d: x.d, stage: obs.primary, cat: obs.floodCategory || 'no_flooding', at: obs.validTime,
        fcStage: fcs?.primary > -900 ? fcs.primary : null, fcCat: fcs?.floodCategory,
        action: st(fc.action), minor: st(fc.minor), moderate: st(fc.moderate), major: st(fc.major) };
    });
  });
}
// Worst flood category among nearby gauges, now or forecast (0 = normal).
const riverWorst = () => (state.rivers || []).reduce((m, r) => Math.max(m, FLOOD[r.cat]?.[2] ?? 0, FLOOD[r.fcCat]?.[2] ?? 0), 0);
// Tidy a gauge name: "MISSISSIPPI RIVER AT LA CROSSE" -> lowercase "at", "near"...
function riverName(n){ return n.replace(/\s+(at|near|above|below)\s+/i, m => ' ' + m.trim().toLowerCase() + ' ').replace(/\b(State Highway|Highway|Hwy)\b/g, 'Hwy'); }
// River Levels screen.
function renderRivers(){
  const rv = state.rivers; if (!rv) return;
  const ft = v => v == null ? '--' : `${v.toFixed(1)} ft`;
  $('#rivers').innerHTML = `<div class="rv-head"><span>RIVER / LOCATION</span><span>STAGE</span><span>FLOOD STAGE</span><span>STATUS</span></div>` +
    rv.map(r => { const [lbl, c] = FLOOD[r.cat] || FLOOD.no_flooding, rising = r.fcStage != null && r.fcStage > r.stage + 0.3;
      const fcBad = FLOOD[r.fcCat]?.[2] > FLOOD[r.cat]?.[2];
      return `<div class="rv-row"><span class="rv-n">${esc(riverName(r.name))}</span><span class="rv-s">${ft(r.stage)}${rising ? ' <b class="up">▲</b>' : ''}</span>
        <span class="rv-f">${ft(r.minor)}</span><span class="rv-c" style="background:${c}">${lbl}${fcBad ? ' → ' + FLOOD[r.fcCat][0] : ''}</span></div>`; }).join('') +
    `<div class="qsrc">Source: NOAA National Water Prediction Service · ▲ forecast to rise</div>`;
}

/* ================= wildfire smoke & drought ================= */
const SMOKE = 'https://mapservices.weather.noaa.gov/raster/rest/services/air_quality/ndgd_smoke_sfc_1hr_avg_time/ImageServer/exportImage';
// Show the smoke map only when fine particles from smoke are elevated here.
const smokeAvail = () => inLower48() && (state.aq?.pm2_5 ?? 0) >= 20;
let smokeLayer = null, droughtShown = false;
// Wildfire Smoke screen: NOAA's near-surface smoke forecast image over the U.S.
function showSmoke(){
  smokeLayer = smokeLayer || L.layerGroup();
  setMap2('smoke'); map2.invalidateSize();
  map2.fitBounds([[25, -124.5], [49, -67.5]], { padding:[10, 10], animate:false });
  smokeLayer.clearLayers();
  const b = map2.getBounds(), sw = L.CRS.EPSG3857.project(b.getSouthWest()), ne = L.CRS.EPSG3857.project(b.getNorthEast()), sz = map2.getSize();
  const url = SMOKE + '?' + new URLSearchParams({ bbox:[sw.x, sw.y, ne.x, ne.y].join(','), bboxSR:3857, imageSR:3857, size:`${Math.min(1400, sz.x)},${Math.round(Math.min(1400, sz.x) * sz.y / sz.x)}`,
    format:'png', transparent:true, time: Date.now(), renderingRule: JSON.stringify({ rasterFunction:'smoke_don_0921' }), f:'image' });
  L.imageOverlay(url, b, { opacity:0.85, interactive:false, className:'smoke-img' }).addTo(smokeLayer);
  L.marker([state.loc.lat, state.loc.lon], { interactive:false, icon: L.divIcon({ className:'', html:'<div class="loc-dot"></div>', iconSize:[14, 14], iconAnchor:[7, 7] }) }).addTo(smokeLayer);
  return () => setMap2('obs');
}
// Drought Monitor screen (this week's U.S. Drought Monitor map).
function renderDrought(){
  if (droughtShown) return; droughtShown = true;
  $('#drought').innerHTML = `<img src="https://droughtmonitor.unl.edu/data/png/current/current_usdm.png?w=${Math.floor(Date.now() / 864e5)}" alt="U.S. Drought Monitor map" loading="lazy">
    <div class="qsrc">U.S. Drought Monitor · updated every Thursday · map: National Drought Mitigation Center</div>`;
}

/* ================= tides (NOAA CO-OPS) ================= */
async function tideStations(){
  const k = 'sw24.tidestations', c = store.get(k);
  if (c && Date.now() - c.at < 30 * 864e5) return c.list;
  const j = await getJSON('https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=tidepredictions', 45000);
  const list = (j.stations || []).map(s => [s.id, +(+s.lat).toFixed(3), +(+s.lng).toFixed(3), s.name]);
  store.set(k, { at: Date.now(), list });
  return list;
}
// Next high and low tides from the nearest NOAA tide station within 60 km (cached 6 hours).
async function fetchTides(loc){
  if (!inUS()) return null;
  return cached(`tides-${locKey(loc)}`, 6 * 3600e3, async () => {
    const st = (await tideStations()).map(s => ({ id:s[0], lat:s[1], lon:s[2], name:s[3], d: km(loc.lat, loc.lon, s[1], s[2]) })).sort((a, b) => a.d - b.d)[0];
    if (!st || st.d > 60) return null;
    const j = await getJSON('https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?' + new URLSearchParams({ product:'predictions', station: st.id, datum:'MLLW',
      interval:'hilo', units: imp() ? 'english' : 'metric', time_zone:'lst_ldt', format:'json', date:'today', range:48, application:'SkyWatch24' }));
    return { station: st.name, list: (j.predictions || []).map(p => ({ t: p.t, v: +p.v, hi: p.type === 'H' })) };
  });
}
// "Next High Tide 3:42 pm · 5.1 ft" rows for the Marine screen.
function tideRows(){
  const t = state.tides; if (!t?.list?.length) return [];
  const now = Date.now(), off = (state.wx?.utc_offset_seconds || 0) * 1000;
  const up = t.list.filter(p => Date.parse(p.t.replace(' ', 'T') + 'Z') - off > now).slice(0, 2);
  return up.map(p => [p.hi ? 'Next High Tide' : 'Next Low Tide', `${clock12(p.t.replace(' ', 'T'))} · ${p.v.toFixed(1)} ${imp() ? 'ft' : 'm'}`]);
}

/* ================= golden hour ================= */
function goldenHours(dayIdx){
  const d = state.wx.daily, off = (state.wx.utc_offset_seconds || 0) * 1000;
  const start = Date.parse(d.time[dayIdx] + 'T00:00:00Z') - off;
  const amStart = nextCross('Sun', start, -4, true), amEnd = amStart && nextCross('Sun', amStart, 6, true);
  const pmStart = nextCross('Sun', start + 12 * 3600e3, 6, false), pmEnd = pmStart && nextCross('Sun', pmStart, -4, false);
  return { am: [amStart, amEnd], pm: [pmStart, pmEnd] };
}
// Golden hour range text ("7:05 am–7:41 am").
const ghFmt = r => r[0] && r[1] ? `${fmtTime(r[0])}–${fmtTime(r[1])}` : '--';

/* ================= first & last frost (NOAA ACIS, 30 years of daily lows) ================= */
async function fetchFrost(loc){
  if (!inUS()) return null;
  return cached(`frost-${locKey(loc)}`, 30 * 864e5, async () => {
    const st = await acisStation(loc); if (!st) return null;
    const y1 = new Date().getUTCFullYear() - 1, y0 = y1 - 29;
    const j = await getJSON('https://data.rcc-acis.org/StnData?' + new URLSearchParams({ params: JSON.stringify({ sid: st.sid, sdate:`${y0}-01-01`, edate:`${y1}-12-31`, elems:['mint'] }) }), 60000);
    const last = [], first = [], doy = s => (Date.parse(s) - Date.parse(s.slice(0, 4) + '-01-01')) / 864e5;
    const byYear = {};
    for (const [date, v] of j.data || []){ const n = +v; if (isNaN(n)) continue; (byYear[date.slice(0, 4)] ||= []).push([date, n]); }
    for (const rows of Object.values(byYear)){
      if (rows.length < 300) continue;
      const spring = rows.filter(([dt, n]) => n <= 32 && +dt.slice(5, 7) <= 7).pop(), fall = rows.find(([dt, n]) => n <= 32 && +dt.slice(5, 7) >= 8);
      if (spring) last.push(doy(spring[0])); if (fall) first.push(doy(fall[0]));
    }
    const med = a => { if (a.length < 10) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
    return { last: med(last), first: med(first), years: Object.keys(byYear).length, station: st.name };
  });
}
// Average last spring and first fall frost dates, days until each, and the growing season length.
function frostInfo(){
  const f = state.frost; if (!f || f.last == null || f.first == null) return null;
  const { y, m, d } = locNow(), today = Date.UTC(y, m - 1, d), toDate = (yr, doy) => new Date(Date.UTC(yr, 0, 1) + doy * 864e5);
  const fmt = dt => dt.toLocaleDateString(settings.lang === 'es' ? 'es-US' : 'en-US', { month:'long', day:'numeric', timeZone:'UTC' });
  let lastD = toDate(y, f.last), firstD = toDate(y, f.first);
  const nextLast = lastD < today ? toDate(y + 1, f.last) : lastD, nextFirst = firstD < today ? toDate(y + 1, f.first) : firstD;
  const days = dt => Math.round((dt - today) / 864e5);
  const growing = Math.round(f.first - f.last);
  return { last: fmt(lastD), first: fmt(firstD), growing, toLast: days(nextLast), toFirst: days(nextFirst), inSeason: today > lastD && today < firstD, f };
}
// Show Frost & Growing Season in spring (Feb–May) and fall (Aug–Oct).
function frostAvail(){ const fi = frostInfo(); if (!fi) return false; const m = locNow().m; return [2, 3, 4, 5, 8, 9, 10].includes(m); }
// Frost & Growing Season screen.
function renderFrost(){
  const fi = frostInfo(); if (!fi) return;
  const big = fi.inSeason ? [fi.toFirst, 'days until the average first fall frost'] : [fi.toLast, 'days until the average last spring frost'];
  $('#frost').innerHTML = `<div class="panel big-stat"><div class="bl">${fi.inSeason ? 'FALL FROST COUNTDOWN' : 'SPRING FROST COUNTDOWN'}</div>
      <div class="bn">${big[0]}</div><div class="bl" style="text-transform:none">${big[1]}</div></div>
    <div class="panel side-rows"><div class="row"><span class="k">Average last frost:</span><span>${fi.last}</span></div>
      <div class="row"><span class="k">Average first frost:</span><span>${fi.first}</span></div>
      <div class="row"><span class="k">Growing season:</span><span>${fi.growing} days</span></div>
      <div class="sub">Based on ${fi.f.years} years at ${esc(fi.f.station.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()))}</div></div>`;
}

/* ================= holiday travel: weather at major airports ================= */
const AIRPORTS = [['ATL','Atlanta',33.64,-84.43],['ORD','Chicago',41.98,-87.90],['DFW','Dallas–Fort Worth',32.90,-97.04],['DEN','Denver',39.86,-104.67],
  ['LAX','Los Angeles',33.94,-118.41],['JFK','New York',40.64,-73.78],['LGA','New York',40.78,-73.87],['MSP','Minneapolis',44.88,-93.22],
  ['DTW','Detroit',42.21,-83.35],['SEA','Seattle',47.45,-122.31],['SFO','San Francisco',37.62,-122.38],['BOS','Boston',42.36,-71.01],
  ['CLT','Charlotte',35.21,-80.94],['PHX','Phoenix',33.43,-112.01],['IAH','Houston',29.98,-95.34],['MCO','Orlando',28.43,-81.31],
  ['EWR','Newark',40.69,-74.17],['MIA','Miami',25.79,-80.29],['LAS','Las Vegas',36.08,-115.15],['SLC','Salt Lake City',40.79,-111.98]]
  .map(([iata, city, lat, lon]) => ({ iata, city, lat, lon }));
// Name of a holiday travel period happening now (Thanksgiving, Christmas…), or null.
function holidayTrip(){
  if (!inUS()) return null;
  const { y, m, d } = locNow(), today = Date.UTC(y, m - 1, d);
  const tg = nthWd(y, 11, 4, 4), mem = lastWd(y, 5, 1), lab = nthWd(y, 9, 1, 1);
  const list = [['Thanksgiving', 11, tg, 3, 4], ['Christmas', 12, 25, 4, 2], ["New Year's", 1, 1, 3, 2], ["New Year's", 12, 31, 2, 3],
    ['Memorial Day', 5, mem, 3, 1], ['Independence Day', 7, 4, 3, 2], ['Labor Day', 9, lab, 3, 1]];
  for (const [name, hm, hd, before, after] of list){
    const diff = (today - Date.UTC(y, hm - 1, hd)) / 864e5;
    if (diff >= -before && diff <= after) return name;
  }
  return params.get('holiday') || null;
}
// Weather now and tomorrow at major U.S. airports (holiday travel).
async function fetchAirports(){
  return cached(`airports2-${settings.units}`, 30 * 60e3, async () => {
    const data = await multiFetch(AIRPORTS, { current:'temperature_2m,weather_code,is_day,wind_gusts_10m,visibility', daily:'weather_code,precipitation_probability_max', forecast_days:2 });
    return AIRPORTS.map((a, i) => ({ ...a, t: data[i].current.temperature_2m, code: data[i].current.weather_code, day: data[i].current.is_day,
      gust: data[i].current.wind_gusts_10m, vis: data[i].current.visibility, code1: data[i].daily.weather_code[1], pp1: data[i].daily.precipitation_probability_max[1] }));
  });
}
// Weather delay risk at an airport: snow/ice, storms, low visibility or strong wind.
function delayRisk(a){
  const gustMph = imp() ? a.gust : a.gust / 1.609, c = a.code;
  if (SNOW_CODES.includes(c) || [56, 57, 66, 67].includes(c)) return ['Delays likely', '#ff4b3e', 'Snow/ice'];
  if (c >= 95) return ['Delays likely', '#ff4b3e', 'Storms'];
  if (a.vis != null && a.vis < 1600 || c === 45 || c === 48) return ['Delays possible', '#ffd400', 'Low visibility'];
  if (gustMph >= 40) return ['Delays possible', '#ffd400', 'Strong winds'];
  if (c >= 63) return ['Minor delays', '#ffd400', 'Rain'];
  return ['On time', '#3ccf4e', ''];
}
// Holiday Travel screen.
function renderAirports(){
  const a = state.airports; if (!a) return;
  $('#airports').innerHTML = `<div class="rv-head ap"><span>AIRPORT</span><span></span><span>NOW</span><span>OUTLOOK</span></div>` +
    a.map(x => { const [lbl, c, why] = delayRisk(x);
      return `<div class="rv-row ap"><span class="rv-n"><b>${x.iata}</b> ${esc(x.city)}</span><span class="ti icon-wrap">${icon(x.code, x.day)}</span>
        <span class="rv-s">${T(x.t)}</span><span class="rv-c" style="background:${c}">${lbl}${why ? ' · ' + why : ''}</span></div>`; }).join('');
}

/* ================= deer hunting & ice fishing (added to the Outdoor Outlook) ================= */
async function fetchIceHist(loc){
  return cached(`icehist-${locKey(loc)}`, 6 * 3600e3, async () => {
    const j = await getJSON('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({ latitude: loc.lat, longitude: loc.lon, daily:'temperature_2m_mean',
      past_days: 60, forecast_days: 1, temperature_unit:'fahrenheit', timezone:'auto' }));
    return j.daily?.temperature_2m_mean || null;
  });
}
/* rough new-ice estimate from "freezing degree days" (°F below 32, summed; thaws melt it back) */
function iceInches(){
  const t = state.iceHist; if (!t) return null;
  let fdd = 0;
  for (const v of t){ if (v == null) continue; fdd = v < 32 ? fdd + (32 - v) : Math.max(0, fdd - (v - 32) * 2); }
  return { fdd, inches: 0.5 * Math.sqrt(fdd) };
}
// Deer hunting rating for a day (fall and winter, northern places): cold fronts, wind and rain.
function huntingRow(i){
  const m = locNow().m; if (!(state.loc.lat > 35 && (m >= 9 || m <= 1))) return null;
  const d = state.wx.daily, wind = imp() ? d.wind_speed_10m_max[i] : d.wind_speed_10m_max[i] / 1.609, code = d.weather_code[i];
  const drop = i > 0 ? toF(d.temperature_2m_max[i - 1]) - toF(d.temperature_2m_max[i]) : toF(d.temperature_2m_max[0]) - toF(d.temperature_2m_max[1]);
  const dir = d.wind_direction_10m_dominant?.[i];
  if (code >= 95 || code === 65 || code === 82 || wind >= 22) return ['Deer Hunting', 'Poor', wind >= 22 ? 'Very windy — deer bed down' : 'Heavy rain/storms'];
  if (drop >= 8) return ['Deer Hunting', 'Good', `Cold front — deer on the move${dir != null ? `, wind from ${compass(dir)}` : ''}`];
  if (wind < 12 && code < 61) return ['Deer Hunting', 'Good', `Light winds${dir != null ? ` from ${compass(dir)}` : ''} — good for stands`];
  return ['Deer Hunting', 'Fair', wind >= 12 ? `Breezy from ${dir != null ? compass(dir) : 'varying directions'}` : 'Some precipitation'];
}
// Ice fishing rating from estimated ice thickness (northern places in winter).
function iceRow(){
  const m = locNow().m; if (!(state.loc.lat > 38 && (m >= 11 || m <= 3))) return null;
  const ice = iceInches(); if (!ice || ice.fdd < 20) return null;
  const inch = ice.inches, txt = imp() ? `${inch.toFixed(0)}"` : `${R(inch * 2.54)} cm`;
  if (inch < 4) return ['Ice Fishing', 'Poor', `Est. ice ~${txt} — unsafe, stay off`];
  if (inch < 6) return ['Ice Fishing', 'Fair', `Est. ice ~${txt} — on foot only, check it`];
  return ['Ice Fishing', 'Good', `Est. new ice ~${txt} — always check thickness`];
}

/* ================= share this forecast ================= */
function shareLink(){
  const u = new URL(location.origin + location.pathname);
  u.searchParams.set('q', state.loc.name);
  if (state.segId && state.segId !== 'current') u.searchParams.set('seg', state.segId);
  return u.toString();
}
// Brief message at the bottom of the window ("Link copied").
function toast(msg){
  let t = $('#toast'); if (!t){ t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3500);
}
// Share or copy a link to this city and screen.
async function shareNow(){
  const url = shareLink(), title = `SkyWatch 24 — ${state.loc.name}`;
  try{ if (navigator.share && matchMedia('(pointer:coarse)').matches){ await navigator.share({ title, url }); return; } }catch{ return; }
  try{ await navigator.clipboard.writeText(url); toast('Link copied — paste it anywhere to share this forecast'); }
  catch{ prompt('Copy this link to share:', url); }
}

/* ================= phone remote (via the free ntfy.sh relay) =================
   The TV listens on a private, random channel name; the phone page sends commands to it.
   Anyone who knows the channel name could send commands, so it's long and random, and you can make a new one. */
const NTFY = 'https://ntfy.sh/';
// This screen's private remote-control channel name (random, saved in settings).
function remoteId(){
  if (!settings.remoteId){ settings.remoteId = 'sw24-' + [...crypto.getRandomValues(new Uint8Array(10))].map(b => b.toString(16).padStart(2, '0')).join(''); saveSettings(); }
  return settings.remoteId;
}
// Link that opens the phone remote for this screen.
const remoteUrl = () => `${location.origin}${location.pathname}?remote=${remoteId()}`;
let remoteES = null;
// Listen for phone-remote commands on this screen's ntfy.sh channel.
function listenRemote(){
  if (params.has('remote') || !location.protocol.startsWith('http')) return;
  try{ remoteES?.close(); }catch{}
  remoteES = new EventSource(NTFY + remoteId() + '/sse');
  remoteES.onmessage = e => { try{ const m = JSON.parse(e.data); if (m.event === 'message') remoteCommand(JSON.parse(m.message)); }catch{} };
}
// Carry out a command from the phone remote.
function remoteCommand(c){
  if (!c || !c.cmd) return;
  const seg = id => { const s = buildRotation().find(x => x.id === id); if (s){ if (!state.paused) togglePause(); showSegment(s); } };
  ({ next: () => goSeg(1), prev: () => goSeg(-1), hold: () => togglePause(), music: () => $('#btnMusic').click(), narrator: () => $('#btnVoice').click(),
     units: () => $('#btnUnits').click(), kiosk: () => { const on = !document.body.classList.contains('kiosk'); setKiosk(on, true); c.label = on ? 'Kiosk on' : 'Kiosk off'; }, skip: () => Music.next(),
     city: () => c.q && search(String(c.q).slice(0, 80)), seg: () => seg(c.id), home: () => { if (state.paused) togglePause(); showSegment(buildRotation()[0]); } }[c.cmd] || (() => {}))();
  toast(`📱 Remote: ${c.label || c.cmd}`);
}
// Show the phone-remote QR code and link.
async function openRemoteDialog(){
  const dlg = $('#remoteDlg'), url = remoteUrl();
  $('#remoteLink').textContent = url; $('#remoteLink').href = url;
  const box = $('#remoteQR'); box.innerHTML = '';
  if (!window.QRCode) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); }).catch(() => {});
  if (window.QRCode) new QRCode(box, { text: url, width: 220, height: 220, colorDark:'#000000', colorLight:'#ffffff', correctLevel: QRCode.CorrectLevel.M });
  else box.textContent = 'QR code unavailable — open the link below on your phone.';
  dlg.showModal();
}
/* the phone side: a simple remote control page instead of the channel */
function startRemotePage(id){
  document.body.classList.add('remote-mode');
  document.title = 'SkyWatch 24 Remote';
  const send = (cmd, extra = {}) => fetch(NTFY + id, { method:'POST', body: JSON.stringify({ cmd, ...extra }) })
    .then(r => { if (!r.ok) throw 0; flash('Sent ✓'); }).catch(() => flash('Not sent — check your connection'));
  const flash = t => { const f = $('#rmStatus'); f.textContent = t; clearTimeout(f._h); f._h = setTimeout(() => f.textContent = '', 1800); };
  const segs = [['radar', 'Local Radar'], ['national', 'National Radar'], ['extended', 'Extended'], ['tenday', '10-Day'], ['hourly', 'Hourly'], ['story', 'Weather Story'], ['alert', 'Alerts'], ['satellite', 'Satellite']];
  document.body.insertAdjacentHTML('beforeend', `<div class="remote">
    <div class="rm-logo">${$('.top .logo').outerHTML}</div><h1>Remote</h1>
    <div class="rm-pad"><button data-c="prev" data-l="Previous">◀</button><button data-c="hold" data-l="Hold / Resume" class="big">❚❚ / ▶</button><button data-c="next" data-l="Next">▶</button></div>
    <div class="rm-grid"><button data-c="home" data-l="Start over">⟲ Start over</button><button data-c="music" data-l="Music">♪ Music</button><button data-c="skip" data-l="Next song">⏭ Song</button>
      <button data-c="narrator" data-l="Narrator">🗣 Narrator</button><button data-c="units" data-l="°F/°C">°F / °C</button><button data-c="kiosk" data-l="Kiosk mode">⛶ Kiosk</button></div>
    <h2>Jump to</h2><div class="rm-grid">${segs.map(([sid, n]) => `<button data-c="seg" data-id="${sid}" data-l="${n}">${n}</button>`).join('')}</div>
    <h2>Change city</h2><form class="rm-city"><input placeholder="City or ZIP" aria-label="City or ZIP"><button>Go</button></form>
    <div class="rm-status" id="rmStatus" aria-live="polite"></div></div>`);
  $('.remote').addEventListener('click', e => { const b = e.target.closest('button[data-c]'); if (b){ send(b.dataset.c, { id: b.dataset.id, label: b.dataset.l }); navigator.vibrate?.(15); } });
  $('.rm-city').addEventListener('submit', e => { e.preventDefault(); const v = $('.rm-city input').value.trim(); if (v){ send('city', { q: v, label: 'City: ' + v }); $('.rm-city input').value = ''; } });
}

/* ================= Spanish (Español) =================
   Translates titles, labels, conditions and the crawl's common phrases, and the narrator switches to a Spanish voice.
   Longer forecaster text from the National Weather Service stays in English. */
const ES = {
  'Current Conditions':'Condiciones Actuales','Weather Alert':'Alerta del Tiempo',"Today's Forecast":'Pronóstico de Hoy','Drive Time Forecast':'Pronóstico para Manejar',
  'Local Forecast':'Pronóstico Local','Local Radar':'Radar Local','Regional Observations':'Observaciones Regionales','Wind Flow':'Flujo del Viento',
  'Hourly Forecast':'Pronóstico por Hora','48-Hour Outlook':'Panorama de 48 Horas','Extended Forecast':'Pronóstico Extendido','Winter Weather Center':'Centro de Clima Invernal',
  '10-Day Forecast':'Pronóstico de 10 Días','8–14 Day Outlook':'Panorama de 8 a 14 Días','Comfort Outlook':'Panorama de Confort','Your Weekend':'Tu Fin de Semana',
  'National Forecast':'Pronóstico Nacional','Severe Storm Outlook':'Panorama de Tormentas Severas','National Snow Depth':'Nieve en el País','National Radar':'Radar Nacional',
  'Wide Area Radar':'Radar de Área Amplia','Satellite':'Satélite','Tropical Update':'Actualización Tropical','Tropical Outlook':'Panorama Tropical','Outdoor Outlook':'Actividades al Aire Libre',
  'Air Quality':'Calidad del Aire','Marine Forecast':'Pronóstico Marino',"Tonight's Sky":'El Cielo Esta Noche','Aurora Watch':'Vigilancia de Auroras','Earthquake Report':'Reporte de Sismos',
  'How Did We Do?':'¿Cómo Nos Fue?','Almanac':'Almanaque','The Weather Story':'La Historia del Tiempo','Weather Story':'La Historia del Tiempo','Your Places':'Tus Lugares',
  'River Levels':'Niveles de los Ríos','Wildfire Smoke':'Humo de Incendios','Drought Monitor':'Monitor de Sequía','Frost & Growing Season':'Heladas y Temporada de Cultivo',
  'Holiday Travel':'Viajes de Temporada','Christmas Travel':'Viajes de Navidad','Thanksgiving Travel':'Viajes de Acción de Gracias',"New Year's Travel":'Viajes de Año Nuevo','Travel Forecast':'Pronóstico de Viaje',
  // conditions
  'Clear':'Despejado','Mostly Clear':'Mayormente Despejado','Partly Cloudy':'Parcialmente Nublado','Cloudy':'Nublado','Fog':'Niebla','Freezing Fog':'Niebla Helada',
  'Light Drizzle':'Llovizna Ligera','Drizzle':'Llovizna','Heavy Drizzle':'Llovizna Fuerte','Freezing Drizzle':'Llovizna Helada','Light Rain':'Lluvia Ligera','Rain':'Lluvia',
  'Heavy Rain':'Lluvia Fuerte','Freezing Rain':'Lluvia Helada','Light Snow':'Nieve Ligera','Snow':'Nieve','Heavy Snow':'Nieve Fuerte','Snow Grains':'Granos de Nieve',
  'Showers':'Chubascos','Rain Showers':'Chubascos','Heavy Showers':'Chubascos Fuertes','Snow Showers':'Nevadas','Heavy Snow Showers':'Nevadas Fuertes',
  'Thunderstorms':'Tormentas','T-Storms & Hail':'Tormentas y Granizo','Severe T-Storms':'Tormentas Severas',
  // labels
  'Humidity:':'Humedad:','Dewpoint:':'Punto de Rocío:','Feels Like:':'Sensación:','Wind:':'Viento:','Gusts:':'Ráfagas:','Pressure:':'Presión:','Visibility:':'Visibilidad:',
  'Calm':'Calma','None':'Ninguna','HI':'MÁX','LO':'MÍN','Today':'Hoy','Tonight':'Esta Noche','Tomorrow':'Mañana','Overnight':'Madrugada','This Evening':'Esta Tarde',
  'Sunrise:':'Amanecer:','Sunset:':'Atardecer:','Daylight:':'Luz del Día:','Golden hour AM:':'Hora dorada AM:','Golden hour PM:':'Hora dorada PM:',
  'Normal Hi/Lo:':'Normal Máx/Mín:','Record High:':'Récord Máx:','Record Low:':'Récord Mín:','Bars show chance of precipitation':'Las barras muestran la probabilidad de lluvia',
  'LOCAL':'LOCAL','ALERT':'ALERTA','WARNING':'AVISO','RAIN':'LLUVIA','SNOW':'NIEVE','LIGHT':'LIGERA','HEAVY':'FUERTE','RADAR':'RADAR','FUTURECAST':'PRONÓSTICO',
  'Good':'Buena','Fair':'Regular','Poor':'Mala','Running':'Correr','Golf':'Golf','Fishing':'Pesca','Beach & Pool':'Playa y Piscina','Yard & Garden':'Jardín',
  'Stargazing':'Ver Estrellas','Snowmobiling':'Motonieve','Deer Hunting':'Caza de Venado','Ice Fishing':'Pesca en Hielo',
  'Smooth commute':'Viaje sin problemas','Leave extra time':'Salga con tiempo extra','Allow a few extra minutes':'Calcule unos minutos extra','No travel problems expected':'Sin problemas de tránsito',
  'THE WEATHER STORY':'LA HISTORIA DEL TIEMPO','QUIET WEATHER':'TIEMPO TRANQUILO','UNSETTLED WEATHER':'TIEMPO INESTABLE','SNOW ON THE WAY':'SE ACERCA LA NIEVE',
  'BITTER COLD':'FRÍO INTENSO','HEAT WAVE':'OLA DE CALOR','On time':'A tiempo','Delays likely':'Retrasos probables','Delays possible':'Posibles retrasos','Minor delays':'Retrasos menores',
  'Normal':'Normal','Near flood':'Cerca de inundación','Minor flood':'Inundación menor','Moderate flood':'Inundación moderada','Major flood':'Inundación mayor',
  '◎ My Location':'◎ Mi Ubicación','☆ Save':'☆ Guardar','★ Saved':'★ Guardado','❚❚ Hold':'❚❚ Pausa','▶ Resume':'▶ Seguir','♪ Music':'♪ Música','♪ Music On':'♪ Música Sí',
  '🗣 Narrator':'🗣 Narrador','🗣 Narrator On':'🗣 Narrador Sí','⚙ Settings':'⚙ Ajustes','⛶ Kiosk':'⛶ Pantalla','Go':'Ir',
};
const ES_CRAWL = [[/Only (\d+) days until Christmas!/g, '¡Faltan $1 días para Navidad!'], [/Happy Thanksgiving weekend!/g, '¡Feliz fin de semana de Acción de Gracias!'],
  [/Happy Thanksgiving!/g, '¡Feliz Día de Acción de Gracias!'], [/Merry Christmas Eve!/g, '¡Feliz Nochebuena!'], [/Merry Christmas!/g, '¡Feliz Navidad!'], [/Happy New Year's Eve!/g, '¡Feliz Nochevieja!'],
  [/Happy New Year!/g, '¡Feliz Año Nuevo!'], [/Happy Independence Day!/g, '¡Feliz Día de la Independencia!'], [/Happy Halloween!/g, '¡Feliz Halloween!'], [/Happy Valentine's Day!/g, '¡Feliz Día de San Valentín!'],
  [/Happy Easter!/g, '¡Felices Pascuas!'], [/Happy (Mother|Father)'s Day!/g, (m, w) => w === 'Mother' ? '¡Feliz Día de las Madres!' : '¡Feliz Día del Padre!'],[/Conditions at /g, 'Condiciones en '], [/Today's high/g, 'Máxima de hoy'], [/tonight's low/g, 'mínima esta noche'], [/Chance of precipitation/g, 'Probabilidad de lluvia'],
  [/Winds calm/g, 'Vientos en calma'], [/Winds /g, 'Vientos del '], [/ at (\d)/g, ' a $1'], [/Tomorrow:/g, 'Mañana:'], [/, high /g, ', máxima '], [/Air quality:/g, 'Calidad del aire:'],
  [/Updated /g, 'Actualizado '], [/Stay tuned to SkyWatch 24 for your local forecast/g, 'Siga con SkyWatch 24 para su pronóstico local'], [/ and /g, ' y '],
  [/Now playing:/g, 'Sonando:'], [/Forecaster's note:/g, 'Nota del meteorólogo:'], [/ in effect/g, ' en efecto'], [/ until /g, ' hasta ']];
// Is Spanish on?
const isEs = () => settings.lang === 'es';
// Spanish for a known English phrase (or the phrase unchanged).
const tr = s => (isEs() && typeof s === 'string' && ES[s.trim()]) || s;
let esBusy = false;
// Replace known English text on the page with Spanish.
function translatePage(){
  if (!isEs() || esBusy) return; esBusy = true;
  try{
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement?.closest('script,style,.crawl-track,.remote,#diag,.dlg') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    for (let n; (n = w.nextNode());){ const t = n.nodeValue.trim(); if (t && ES[t]) n.nodeValue = n.nodeValue.replace(t, ES[t]); }
    const ph = $('#searchInput'); if (ph) ph.placeholder = 'Ciudad o código postal';
  }finally{ esBusy = false; }
}
// Translate the crawl's common phrases to Spanish.
function translateCrawl(html){ if (!isEs()) return html; for (const [re, to] of ES_CRAWL) html = html.replace(re, to); return html; }
// Turn on Spanish: translate the page now and whenever it changes.
function setupSpanish(){
  document.documentElement.lang = isEs() ? 'es' : 'en';
  if (!isEs()) return;
  let queued = false;
  new MutationObserver(() => { if (queued || esBusy) return; queued = true; requestAnimationFrame(() => { queued = false; translatePage(); }); })
    .observe(document.body, { subtree:true, childList:true, characterData:true });
  translatePage();
}
/* what the narrator says in Spanish (short, built from the data) */
function spanishSpeech(s){
  const c = state.wx.current, d = state.wx.daily, t = tr(typeof s.title === 'function' ? s.title() : s.title);
  if (s.id === 'current') return `Condiciones actuales en ${placeShort()}: ${R(c.temperature_2m)} grados y ${tr(cond(c.weather_code)).toLowerCase()}. ` +
    (c.wind_speed_10m < 1 ? 'Vientos en calma.' : `Vientos a ${R(c.wind_speed_10m)} ${imp() ? 'millas por hora' : 'kilómetros por hora'}.`);
  if (s.id === 'extended' || s.id === 'tenday') return `${t}. ` + [1, 2, 3].map(i => `${dayName(d.time[i], true)}, ${tr(cond(d.weather_code[i])).toLowerCase()}, máxima de ${R(d.temperature_2m_max[i])}.`).join(' ');
  if (s.id === 'story'){ const st = weatherStory(); return `La historia del tiempo: ${tr(st.head).toLowerCase()}.`; }
  return t + '.';
}
