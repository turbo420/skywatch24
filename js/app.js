'use strict';
/* ================================================================
   SkyWatch 24 — retro local weather channel
   Data: Open-Meteo (forecast, air quality, marine), NWS (US alerts + text
   forecasts), RainViewer (radar), NASA GIBS (satellite).
   ================================================================ */

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
// Escape text for safe use inside HTML.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const store = {
  get(k){ try{ return JSON.parse(localStorage.getItem(k)); }catch{ return null; } },
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch{ pruneCache(0); try{ localStorage.setItem(k, JSON.stringify(v)); }catch{} } },
};
/* Drop cached data for places visited long ago and caches older versions left behind.
   maxDays 0 = everything older than a day (used when storage is full). */
function pruneCache(maxDays = 45){
  try{
    const now = Date.now();
    for (const k of Object.keys(localStorage)){
      if (/^sw24\.c\.(natmap|tchange|snowfc)-/.test(k)){ localStorage.removeItem(k); continue; }
      if (!k.startsWith('sw24.c.')) continue;
      let at = 0; try{ at = JSON.parse(localStorage.getItem(k))?.at || 0; }catch{}
      if (now - at > Math.max(1, maxDays) * 864e5) localStorage.removeItem(k);
    }
  }catch{}
}
setTimeout(() => pruneCache(), 30e3);

const RADAR_COLOR = 2;
const DEFAULT_LOC = { name:'Atlanta, Georgia', lat:33.749, lon:-84.388 };
const params = new URLSearchParams(location.search);

const settings = Object.assign(
  { era:'80s', icons:'smooth', shape:'classic', narrator:false, cycleFavs:false, units:'imperial', disabled:[],
    lightning:true, alarm:true, on8s:true, season:true, bumpers:true, captions:true, crawlSpeed:'normal', dim:'23-6', lang:'en', notify:false, crt:false, order:[] },
  store.get('sw24.settings') || {}
);
const saveSettings = () => store.set('sw24.settings', settings);

const state = {
  loc: store.get('sw24.loc') || null,
  favs: store.get('sw24.favs') || [],
  wx:null, aq:null, marine:null, alerts:[], natWarnings:null, nwsText:null, regional:null, travel:null, tropical:null, climate:null, natmap:null, wind:null, aurora:null, quakes:null, spc:null, tropOutlook:null, cpc:null, fcheck:null, favData:null, rivers:null, tides:null, frost:null, airports:null, iceHist:null, snowClim:null, snowFc:null, wssi:null, lsr:null, tchange:null, week:null,
  updated:null, offline:false, nowPlaying:null, meta:{},
  segId:null, paused:false, timer:null, cleanup:null, firstShow:true,
};

/* ================= helpers ================= */
const COND = {
  0:'Clear',1:'Mostly Clear',2:'Partly Cloudy',3:'Cloudy',45:'Fog',48:'Freezing Fog',
  51:'Light Drizzle',53:'Drizzle',55:'Heavy Drizzle',56:'Freezing Drizzle',57:'Freezing Drizzle',
  61:'Light Rain',63:'Rain',65:'Heavy Rain',66:'Freezing Rain',67:'Freezing Rain',
  71:'Light Snow',73:'Snow',75:'Heavy Snow',77:'Snow Grains',
  80:'Showers',81:'Rain Showers',82:'Heavy Showers',85:'Snow Showers',86:'Heavy Snow Showers',
  95:'Thunderstorms',96:'T-Storms & Hail',99:'Severe T-Storms',
};
// Plain-language name for a WMO weather code (translated when Spanish is on).
const cond = c => { const s = COND[c] ?? '—'; return settings.lang === 'es' && typeof ES !== 'undefined' && ES[s] ? ES[s] : s; };
// Wind direction in degrees -> 16-point compass label (N, NNE, ...).
const compass = d => ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'][Math.round(d / 22.5) % 16];
const COMPASS_WORDS = { N:'north',NNE:'north-northeast',NE:'northeast',ENE:'east-northeast',E:'east',ESE:'east-southeast',SE:'southeast',SSE:'south-southeast',S:'south',SSW:'south-southwest',SW:'southwest',WSW:'west-southwest',W:'west',WNW:'west-northwest',NW:'northwest',NNW:'north-northwest' };
const imp = () => settings.units === 'imperial';
const spdUnit = () => imp() ? 'mph' : 'km/h';
// Format a temperature for display ("72°"), or "--°" when missing.
const T = v => v == null ? '--°' : Math.round(v) + '°';
const R = v => Math.round(v);
const icon = (c, d) => Icons.html(c, d);
// "2026-12-01T14:05" -> "2:05 pm" (the time is already local to the forecast place).
function clock12(iso){
  let [h, m] = iso.slice(11, 16).split(':').map(Number);
  const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12;
  return `${h}:${String(m).padStart(2, '0')} ${ap}`;
}
// Short hour label for the hourly strip: "3 PM", "NOON", "MID".
function hourLabel(iso){
  const h0 = +iso.slice(11, 13);
  if (h0 === 0) return 'MID'; if (h0 === 12) return 'NOON';
  return (h0 % 12 || 12) + (h0 >= 12 ? ' PM' : ' AM');
}
// Weekday name for an ISO date, short ("Tue") or long ("Tuesday").
const dayName = (iso, long) => { const s = new Date(iso.slice(0, 10) + 'T12:00').toLocaleDateString(settings.lang === 'es' ? 'es-US' : 'en-US', { weekday: long ? 'long' : 'short' }); return s.charAt(0).toUpperCase() + s.slice(1).replace('.', ''); };
// Seconds -> "9h 12m".
const fmtDur = s => s == null ? '--' : `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m`;
// Intl option that formats times in the forecast location's time zone.
const tzOpt = () => state.wx?.timezone ? { timeZone: state.wx.timezone } : {};
// Format a timestamp as "Tue 3:45 PM" in the forecast location's time zone.
function fmtWhen(iso){
  try{ return new Date(iso).toLocaleString('en-US', { ...tzOpt(), weekday:'short', hour:'numeric', minute:'2-digit' }); }
  catch{ return new Date(iso).toLocaleString(); }
}
// Great-circle distance between two points, in kilometers.
function km(lat1, lon1, lat2, lon2){
  const r = Math.PI / 180, a = Math.sin((lat2 - lat1) * r / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lon2 - lon1) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}
/* The current date and time at the forecast location (not the computer's). ?today=YYYY-MM-DD overrides the date for testing. */
function locNow(){
  const o = {};
  try{
    new Intl.DateTimeFormat('en-US', { ...tzOpt(), year:'numeric', month:'numeric', day:'numeric', hour:'numeric', minute:'numeric', second:'numeric', weekday:'short', hourCycle:'h23' })
      .formatToParts(new Date()).forEach(p => { o[p.type] = p.value; });
  }catch{ const d = new Date(); Object.assign(o, { year:d.getFullYear(), month:d.getMonth() + 1, day:d.getDate(), hour:d.getHours(), minute:d.getMinutes(), second:d.getSeconds(), weekday:d.toDateString().slice(0, 3) }); }
  const n = { y:+o.year, m:+o.month, d:+o.day, h:+o.hour % 24, min:+o.minute, s:+o.second, wd:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(o.weekday) };
  const t = params.get('today');
  if (/^\d{4}-\d\d-\d\d$/.test(t || '')){ const [y, m, d] = t.split('-').map(Number); Object.assign(n, { y, m, d, wd: new Date(Date.UTC(y, m - 1, d)).getUTCDay() }); }
  return n;
}
const toF = v => imp() ? v : v * 9 / 5 + 32;          // thresholds below are in °F whatever the display units
const fromF = v => imp() ? v : (v - 32) * 5 / 9;      // climate records arrive in °F
// Hour label as the narrator should say it ("noon", "midnight", "3 PM").
const hourSay = iso => hourLabel(iso).replace('MID', 'midnight').replace('NOON', 'noon');
// The town name alone, for narration ("Gordon" from "Gordon, Wisconsin").
const placeShort = () => state.loc.name === 'Your Location' ? 'your location' : state.loc.name.split(',')[0];
const locKey = (l = state.loc) => `${(+l.lat).toFixed(2)},${(+l.lon).toFixed(2)}`;
// Closest city in the built-in city list (also tells us the country).
function nearestCity(lat = state.loc.lat, lon = state.loc.lon){
  let best = null;
  for (const c of CITIES){ const d = km(lat, lon, c.lat, c.lon); if (!best || d < best.d) best = { ...c, d }; }
  return best;
}
// Is the location in the U.S.? (Many NOAA/NWS feeds only cover the U.S.)
const inUS = () => { const n = nearestCity(); return n && n.country === 'US' && n.d < 700; };
// Is the location in the lower 48 states? (National U.S. maps only cover these.)
const inLower48 = () => inUS() && state.loc.lat > 24 && state.loc.lat < 50 && state.loc.lon > -126 && state.loc.lon < -66;
// Shorten text to n characters at a word boundary, adding "…".
function trim(s, n){ s = String(s || '').replace(/\s+\n/g, '\n').trim(); return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s; }

// Fetch JSON with a timeout; throws on HTTP errors so the scheduler can back off.
async function getJSON(url, ms = 20000){
  const r = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return r.json();
}
// Open-Meteo unit parameters for the current °F/°C setting.
function unitParams(){
  return { temperature_unit: imp() ? 'fahrenheit' : 'celsius', wind_speed_unit: imp() ? 'mph' : 'kmh' };
}

/* ================= data loading ================= */
async function fetchWeather(loc){
  const p = new URLSearchParams({
    latitude: loc.lat, longitude: loc.lon,
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl,dew_point_2m,visibility',
    hourly: 'temperature_2m,weather_code,precipitation_probability,is_day,cloud_cover,snow_depth,visibility,wind_gusts_10m,snowfall',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max,daylight_duration,wind_speed_10m_max,wind_direction_10m_dominant,apparent_temperature_max,apparent_temperature_min,snowfall_sum',
    minutely_15: 'precipitation,snowfall', forecast_minutely_15: 13, past_minutely_15: 1,
    ...unitParams(), timezone: 'auto', forecast_days: 10,
  });
  try{
    const wx = await getJSON('https://api.open-meteo.com/v1/forecast?' + p);
    store.set('sw24.cache', { key: locKey(loc), units: settings.units, wx, at: Date.now() });
    return { wx, at: new Date(), offline: false };
  }catch(e){
    const c = store.get('sw24.cache');
    if (c && c.key === locKey(loc) && c.units === settings.units) return { wx: c.wx, at: new Date(c.at), offline: true };
    throw e;
  }
}
// Air quality and pollen (Open-Meteo Air Quality).
async function fetchAQ(loc){
  const j = await getJSON('https://air-quality-api.open-meteo.com/v1/air-quality?' + new URLSearchParams({
    latitude: loc.lat, longitude: loc.lon, timezone: 'auto',
    current: 'us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,olive_pollen,ragweed_pollen',
  }));
  return j.current?.us_aqi == null ? null : j.current;
}
// Waves and water temperature; null for inland places with no marine data.
async function fetchMarine(loc){
  const j = await getJSON('https://marine-api.open-meteo.com/v1/marine?' + new URLSearchParams({
    latitude: loc.lat, longitude: loc.lon, timezone: 'auto', forecast_days: 1,
    current: 'wave_height,wave_direction,wave_period,swell_wave_height,sea_surface_temperature',
    daily: 'wave_height_max',
    length_unit: imp() ? 'imperial' : 'metric', temperature_unit: imp() ? 'fahrenheit' : 'celsius',
  }));
  return j.current?.wave_height == null ? null : j;
}
const SEV = { Extreme:0, Severe:1, Moderate:2, Minor:3, Unknown:4 };
// Active NWS alerts for the location (U.S. only).
async function fetchAlerts(loc){
  const j = await getJSON(`https://api.weather.gov/alerts/active?point=${(+loc.lat).toFixed(4)},${(+loc.lon).toFixed(4)}`);
  return (j.features || [])
    .map(f => ({ ...f.properties, geometry: f.geometry }))
    .filter(a => a.status === 'Actual')
    .sort((a, b) => (SEV[a.severity] ?? 5) - (SEV[b.severity] ?? 5));
}
// Tornado, severe thunderstorm and flash flood warnings (plus tornado and severe watches) nationwide, drawn on the radar.
async function fetchNationalWarnings(){
  const ev = ['Tornado Warning','Severe Thunderstorm Warning','Flash Flood Warning','Tornado Watch','Severe Thunderstorm Watch'];
  const j = await getJSON('https://api.weather.gov/alerts/active?status=actual&event=' + encodeURIComponent(ev.join(',')));
  return { type:'FeatureCollection', features: (j.features || []).filter(f => f.geometry) };
}
// NWS worded forecast ("Tonight: Mostly clear...") and the place name for "Your Location".
async function fetchNwsText(loc){
  const p = await getJSON(`https://api.weather.gov/points/${(+loc.lat).toFixed(4)},${(+loc.lon).toFixed(4)}`);
  const f = await getJSON(p.properties.forecast);
  const rl = p.properties.relativeLocation?.properties;
  return {
    periods: f.properties.periods.slice(0, 4).map(x => ({ name: x.name, text: x.detailedForecast })),
    place: rl ? `${rl.city}, ${rl.state}` : null,
  };
}
/* Active tropical storms from the National Hurricane Center's map service. Each basin has 5 storm "slots"
   (Atlantic AT1-5, East Pacific EP1-5, Central Pacific CP1-5); a slot's forecast-points layer is empty unless a storm is active. */
const NHC = 'https://mapservices.weather.noaa.gov/tropical/rest/services/tropical/NHC_tropical_weather/MapServer/';
const NHC_SLOTS = Array.from({ length:15 }, (_, k) => ({ id: 6 + 26 * k, basin: ['AT', 'EP', 'CP'][Math.floor(k / 5)] }));
// Query one layer of the National Hurricane Center map service as GeoJSON.
const nhcQuery = id => getJSON(`${NHC}${id}/query?` + new URLSearchParams({ where:'1=1', outFields:'*', f:'geojson' }));
// Active tropical storms from NHC: position, winds, track and cone.
async function fetchTropical(){
  const res = [];   // a few at a time, to be gentle on the hurricane center's server
  for (let k = 0; k < NHC_SLOTS.length; k += 5)
    res.push(...await Promise.all(NHC_SLOTS.slice(k, k + 5).map(sl => nhcQuery(sl.id).then(j => ({ ...sl, j }), () => null))));
  if (res.every(r => !r)) throw new Error('hurricane center unavailable');
  const storms = [];
  for (const r of res){
    const pts = (r?.j?.features || []).filter(f => f.geometry);
    if (!pts.length) continue;
    pts.sort((a, b) => (+a.properties.tau || 0) - (+b.properties.tau || 0));
    const [track, cone] = await Promise.all([nhcQuery(r.id + 1).catch(() => null), nhcQuery(r.id + 2).catch(() => null)]);
    const p = pts[0].properties, [lon, lat] = pts[0].geometry.coordinates;
    storms.push({ name: p.stormname, type: p.stormtype, dv: p.dvlbl, wind: +p.maxwind || 0, gust: +p.gust || 0, mslp: +p.mslp || 0,
      dir: p.tcdir, spd: +p.tcspd || 0, adv: p.advdate, basin: r.basin, lat, lon,
      points: pts, track: track?.features || [], cone: cone?.features || [] });
  }
  return storms;
}
/* Record highs/lows and 1991-2020 normals for today and tomorrow from NOAA's climate database (ACIS),
   using the nearby weather station with the longest history. U.S. only. */
/* the station rarely changes, so remember it for 30 days (NOAA's station search can be slow) */
async function acisStation(loc){
  const k = 'sw24.acis.' + locKey(loc), c = store.get(k);
  if (c && Date.now() - c.at < 30 * 864e5) return c.st;
  const st = await acisStationLive(loc);
  if (st) store.set(k, { st, at: Date.now() });
  return st;
}
// Search nearby stations, preferring ones still reporting with records back to 1995 or earlier.
async function acisStationLive(loc){
  const today = Date.now();
  for (const r of [0.35, 0.8, 1.5]){
    const j = await getJSON('https://data.rcc-acis.org/StnMeta?' + new URLSearchParams({
      bbox: [loc.lon - r, loc.lat - r, loc.lon + r, loc.lat + r].map(v => (+v).toFixed(3)).join(','), elems:'maxt', meta:'name,sids,ll,valid_daterange' }), 60000);
    const cands = (j.meta || []).map(m => {
      const [a, b] = m.valid_daterange?.[0] || [];
      if (!a || !b || today - Date.parse(b) > 21 * 864e5) return null;           // must still be reporting
      const start = +a.slice(0, 4); if (start > 1995) return null;               // want a long record
      return { sid: m.sids[0].split(' ')[0], name: m.name, start, score: start + km(loc.lat, loc.lon, m.ll[1], m.ll[0]) * 0.12 };
    }).filter(Boolean).sort((x, y) => x.score - y.score);
    if (cands.length) return cands[0];
  }
  return null;
}
// Record highs/lows and 30-year normals for today and tomorrow from ACIS.
async function fetchClimateLive(loc){
  const n = locNow(), pad = v => String(v).padStart(2, '0');
  const t1 = new Date(Date.UTC(n.y, n.m - 1, n.d + 1));
  const md0 = `${pad(n.m)}-${pad(n.d)}`, md1 = `${pad(t1.getUTCMonth() + 1)}-${pad(t1.getUTCDate())}`;
  if (md1 === '01-01') return null;   // the date window can't wrap past New Year's Eve
  const st = await acisStation(loc); if (!st) return null;
  const el = (name, extra) => ({ name, interval:'dly', duration:'dly', smry_only:1, groupby:['year', md0, md1], ...extra });
  const j = await getJSON('https://data.rcc-acis.org/StnData?' + new URLSearchParams({ params: JSON.stringify({
    sid: st.sid, sdate:'por', edate:`${n.y - 1}-12-31`,
    elems: [el('maxt', { smry:{ reduce:'max', add:'date' } }), el('mint', { smry:{ reduce:'min', add:'date' } }),
            el('maxt', { normal:'1', smry:'mean' }), el('mint', { normal:'1', smry:'mean' })] }) }));
  const [rh, rl, nh, nl] = j.smry || [];
  if (!rh) return null;
  const num = v => (v == null || v === 'M' || isNaN(+v)) ? null : +v;
  const days = [0, 1].map(i => ({
    recHi: [num(rh[i]?.[0]), rh[i]?.[1]?.slice(0, 4)], recLo: [num(rl[i]?.[0]), rl[i]?.[1]?.slice(0, 4)],
    nHi: num(nh?.[i]), nLo: num(nl?.[i]) }));
  const name = st.name.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()).replace(/\bAp\b/, 'Airport');
  return { station: name, since: st.start, md: md0, days };
}
// Climate records, cached for 12 hours per place and date.
const fetchClimate = loc => { const n = locNow(); return cached(`clim-${locKey(loc)}-${n.m}-${n.d}`, 12 * 3600e3, () => fetchClimateLive(loc)); };
// One Open-Meteo request for many points at once (returns one result per point).
async function multiFetch(points, extra){
  const p = new URLSearchParams({
    latitude: points.map(c => c.lat).join(','), longitude: points.map(c => c.lon).join(','),
    ...unitParams(), timezone: 'auto', ...extra,
  });
  const j = await getJSON('https://api.open-meteo.com/v1/forecast?' + p);
  return Array.isArray(j) ? j : [j];
}
// Choose well-spread nearby cities for the regional map, widening the search radius if too few are close.
function pickRegional(lat, lon){
  const cand = CITIES.map(c => ({ ...c, d: km(lat, lon, c.lat, c.lon) })).filter(c => c.d > 25).sort((a, b) => a.d - b.d);
  let picks = [];
  for (const radius of [420, 750, 1400]){
    picks = [];
    for (const c of cand){
      if (c.d > radius) break;
      if (picks.every(p => km(p.lat, p.lon, c.lat, c.lon) > radius / 5)) picks.push(c);
      if (picks.length >= 8) break;
    }
    if (picks.length >= 5) break;
  }
  return picks;
}
/* Multi-city requests count once per city against Open-Meteo's free limits, so keep a saved copy.
   Returns { v, at, stale } — stale means the live request failed and this is the last good copy. */
async function cached(key, maxAge, fn){
  const k = 'sw24.c.' + key, c = store.get(k);
  if (c && Date.now() - c.at < maxAge) return { v: c.v, at: c.at, stale: false };
  try{ const v = await fn(); const at = Date.now(); store.set(k, { at, v }); return { v, at, stale: false }; }
  catch(e){ if (c) return { v: c.v, at: c.at, stale: true, err: e }; throw e; }
}
// Current conditions at the regional cities (cached 20 minutes).
const fetchRegional = loc => cached(`reg-${locKey(loc)}-${settings.units}`, 20 * 60e3, () => fetchRegionalLive(loc));
// Tomorrow's forecast for the travel cities (cached 1 hour).
const fetchTravel = () => cached(`travel-${inUS() ? 'us' : 'world'}-${settings.units}`, 60 * 60e3, fetchTravelLive);
// Uncached regional fetch; null when there aren't enough cities nearby.
async function fetchRegionalLive(loc){
  const picks = pickRegional(loc.lat, loc.lon);
  if (picks.length < 3) return null;
  const data = await multiFetch(picks, { current: 'temperature_2m,weather_code,is_day' });
  return picks.map((c, i) => ({ ...c, cur: data[i].current }));
}
// Uncached travel fetch: U.S. cities at home, world cities elsewhere.
async function fetchTravelLive(){
  const list = CITIES.filter(c => c.travel & (inUS() ? 1 : 2));
  const data = await multiFetch(list, { daily: 'weather_code,temperature_2m_max,temperature_2m_min', forecast_days: 2 });
  return {
    day: data[0].daily.time[1],
    rows: list.map((c, i) => ({ ...c, code: data[i].daily.weather_code[1], lo: data[i].daily.temperature_2m_min[1], hi: data[i].daily.temperature_2m_max[1] })),
  };
}

/* ================= scheduler =================
   Every source has its own refresh interval. A minute-by-minute tick fetches only what is due,
   failed sources back off (1, 2, 4 … 30 min), nothing runs twice at once, and nothing is fetched
   while the page is hidden. `health` feeds the status panel (press D). */
const SOURCES = {
  weather:  { label:'Forecast (Open-Meteo)',          every:10 * 60e3, staleAfter:30 * 60e3 },
  aq:       { label:'Air quality (Open-Meteo)',       every:30 * 60e3, staleAfter:90 * 60e3 },
  marine:   { label:'Marine (Open-Meteo)',            every:30 * 60e3, staleAfter:90 * 60e3 },
  regional: { label:'Regional cities (Open-Meteo)',   every:20 * 60e3, staleAfter:45 * 60e3 },
  travel:   { label:'Travel cities (Open-Meteo)',     every:60 * 60e3, staleAfter:3 * 3600e3 },
  alerts:   { label:'Alerts (NWS)',                   every: 3 * 60e3, staleAfter:15 * 60e3, us:true },
  nwsText:  { label:'Text forecast (NWS)',            every:30 * 60e3, staleAfter:3 * 3600e3, us:true },
  natWarn:  { label:'National warnings (NWS)',        every: 5 * 60e3, staleAfter:30 * 60e3, us:true },
  radar:    { label:'Radar (RainViewer)',             every: 5 * 60e3, staleAfter:30 * 60e3 },
  tropical: { label:'Tropical storms (NHC)',          every:30 * 60e3, staleAfter:3 * 3600e3 },
  climate:  { label:'Records & normals (NOAA ACIS)',  every: 6 * 3600e3, staleAfter:36 * 3600e3, us:true },
  natmap:   { label:'National map cities (Open-Meteo)', every:60 * 60e3, staleAfter:3 * 3600e3, us:true },
  wind:     { label:'Wind map (Open-Meteo)',          every:60 * 60e3, staleAfter:3 * 3600e3 },
  aurora:   { label:'Aurora outlook (NOAA SWPC)',     every:30 * 60e3, staleAfter:2 * 3600e3 },
  quakes:   { label:'Earthquakes (USGS)',             every:15 * 60e3, staleAfter:60 * 60e3 },
  spc:      { label:'Severe storm outlook (NOAA SPC)', every:30 * 60e3, staleAfter:3 * 3600e3, us:true },
  tropout:  { label:'Tropical outlook (NHC)',         every:60 * 60e3, staleAfter:4 * 3600e3 },
  cpc:      { label:'8–14 day outlook (NOAA CPC)',    every:3 * 3600e3, staleAfter:30 * 3600e3, us:true },
  fcheck:   { label:'Forecast check (Open-Meteo / NOAA)', every:3 * 3600e3, staleAfter:30 * 3600e3 },
  favs:     { label:'Saved places (Open-Meteo)',      every:20 * 60e3, staleAfter:60 * 60e3 },
  rivers:   { label:'River gauges (NOAA NWPS)',       every:30 * 60e3, staleAfter:3 * 3600e3, us:true },
  tides:    { label:'Tides (NOAA CO-OPS)',            every:6 * 3600e3, staleAfter:24 * 3600e3, us:true },
  frost:    { label:'Frost dates (NOAA ACIS)',        every:24 * 3600e3, staleAfter:40 * 864e5, us:true },
  airports: { label:'Holiday airports (Open-Meteo)',  every:30 * 60e3, staleAfter:90 * 60e3, us:true },
  icehist:  { label:'Ice history (Open-Meteo)',       every:6 * 3600e3, staleAfter:24 * 3600e3 },
  snowclim: { label:'Snow climate (NOAA ACIS)',       every:12 * 3600e3, staleAfter:3 * 864e5, us:true },
  snowfc:   { label:'Snowfall forecast map (Open-Meteo)', every:3 * 3600e3, staleAfter:9 * 3600e3 },
  wssi:     { label:'Winter storm severity (NOAA WPC)', every:60 * 60e3, staleAfter:6 * 3600e3, us:true },
  lsr:      { label:'Storm reports (NWS)',            every:20 * 60e3, staleAfter:2 * 3600e3, us:true },
  tchange:  { label:'Temperature change map (Open-Meteo)', every:60 * 60e3, staleAfter:3 * 3600e3, us:true },
  week:     { label:'Week in review (Open-Meteo)',    every:3 * 3600e3, staleAfter:12 * 3600e3 },
};
const health = {};   // name -> { ok, at, err, errAt, fails, nextTry, busy, stale }
let locSeq = 0;      // bumps when the location or units change, so old results are thrown away
let renderQueued = false;
// Redraw everything once, shortly after a burst of data arrives.
function queueRender(){
  if (renderQueued) return; renderQueued = true;
  setTimeout(() => { renderQueued = false; renderAll(); openRequestedSeg(); }, 60);
}
// Should this data source be fetched now? (Skips busy, fresh, or backing-off sources.)
function due(name, force){
  const h = health[name], now = Date.now();
  if (!h) return true;
  if (h.busy === locSeq) return false;
  if (force) return true;
  if (h.nextTry && now < h.nextTry) return false;          // backing off after a failure
  return !h.ok || now - h.at >= SOURCES[name].every;      // fresh enough? skip
}
// Fetch one source, record its health, apply the result, then queue a redraw. Results for an old location are dropped.
function run(name, fetcher, apply){
  const seq = locSeq, h = health[name] ||= { fails:0 };
  h.busy = seq;
  return fetcher().then(r => {
    if (seq !== locSeq) return;
    h.busy = null;
    const stale = !!r?.stale || !!r?.offline;
    if (stale) fail(h, r.err || new Error('live request failed — using saved copy'));
    else { h.ok = true; h.at = Date.now(); h.fails = 0; h.nextTry = 0; h.err = null; }
    h.stale = stale;
    try{ apply(r); }catch(e){ console.warn(name, 'apply', e); }
    if (state.wx) queueRender();
  }, e => {
    if (seq !== locSeq) return;
    h.busy = null; fail(h, e);
    console.warn(name, e);
  });
}
// Record a failure and back off: 1, 2, 4… up to 30 minutes before trying again.
function fail(h, e){
  h.ok = false; h.fails++; h.errAt = Date.now();
  h.err = String(e?.message || e).replace(/https?:\/\/\S+/, '').trim() || 'request failed';
  h.nextTry = Date.now() + Math.min(30, 2 ** (h.fails - 1)) * 60e3;
}
// Forget every source's status (after a location or units change) so all refetch.
function resetHealth(){ for (const k of Object.keys(health)) if (k !== 'radar') delete health[k]; }

/* Fetch whatever is due. force = fetch everything now (new location, units, back online). */
async function loadAll(force){
  if (document.hidden && !force && state.wx) return;
  const loc = { ...state.loc }, us = inUS(), jobs = [];
  const want = (name, fetcher, apply) => { if ((!SOURCES[name].us || us) && due(name, force)) jobs.push(run(name, fetcher, apply)); };
  const meta = (name, at, stale) => { state.meta[name] = { at, stale }; };

  want('weather', () => fetchWeather(loc), r => {
    state.wx = r.wx; state.updated = r.at; state.offline = r.offline; meta('weather', +r.at, r.offline);
    hideOverlay(); finishIntro();
    if (state.restartOnLoad && introDone){ state.restartOnLoad = false; setTimeout(() => showSegment(buildRotation()[0]), 80); }
  });
  want('aq', () => fetchAQ(loc), v => { state.aq = v; meta('aq', Date.now()); });
  want('marine', () => fetchMarine(loc), v => { state.marine = v; meta('marine', Date.now()); });
  want('regional', () => fetchRegional(loc), r => { state.regional = r.v; meta('regional', r.at, r.stale); });
  want('travel', () => fetchTravel(), r => { state.travel = r.v; meta('travel', r.at, r.stale); });
  want('alerts', () => fetchAlerts(loc), v => {
    state.alerts = v || []; meta('alerts', Date.now());
    if (params.has('testalert')) state.alerts.unshift(testAlert());
    setTimeout(checkSevere, 150);
    try{ notifyAlerts(); }catch{}
  });
  want('tropical', () => fetchTropical(), v => { state.tropical = v; meta('tropical', Date.now()); });
  want('climate', () => fetchClimate(loc), r => { state.climate = r.v; meta('climate', r.at, r.stale); });
  want('natmap', () => fetchNatMap(), r => { state.natmap = r.v; meta('natmap', r.at, r.stale); });
  want('wind', () => fetchWind(loc), r => { state.wind = r.v; meta('wind', r.at, r.stale); });
  want('aurora', () => fetchAurora(loc), v => { state.aurora = v; meta('aurora', Date.now()); });
  want('quakes', () => fetchQuakes(), v => { state.quakes = v; meta('quakes', Date.now()); });
  want('spc', () => fetchSpc(), v => { state.spc = v; meta('spc', Date.now()); });
  want('tropout', () => fetchTropOutlook(), v => { state.tropOutlook = v; meta('tropout', Date.now()); });
  want('cpc', () => fetchCpc(), v => { state.cpc = v; meta('cpc', Date.now()); });
  want('fcheck', () => fetchFcheck(loc), r => { state.fcheck = r.v; meta('fcheck', r.at, r.stale); });
  if (state.favs.length >= 2) want('favs', () => fetchFavs(), r => { state.favData = r?.v || null; if (r) meta('favs', r.at, r.stale); });
  want('rivers', () => fetchRivers(loc), r => { state.rivers = r.v; meta('rivers', r.at, r.stale); });
  if (state.marine) want('tides', () => fetchTides(loc), r => { state.tides = r?.v || null; });
  if (state.wx) want('frost', () => fetchFrost(loc), r => { state.frost = r?.v || null; });
  if (holidayTrip()) want('airports', () => fetchAirports(), r => { state.airports = r.v; meta('airports', r.at, r.stale); });
  { const mo = locNow().m; if (loc.lat > 38 && (mo >= 11 || mo <= 3)) want('icehist', () => fetchIceHist(loc), r => { state.iceHist = r.v; }); }
  want('nwsText', () => fetchNwsText(loc), v => {
    if (v?.periods) state.nwsText = v.periods;
    if (v?.place && state.loc.name === 'Your Location'){ state.loc.name = v.place; store.set('sw24.loc', state.loc); }
  });
  { const mo = locNow().m; if (mo >= 10 || mo <= 4) want('snowclim', () => fetchSnowClim(loc), r => { state.snowClim = r?.v || null; }); }
  if (snowFcWanted()) want('snowfc', () => fetchSnowFc(loc), r => { state.snowFc = r.v; meta('snowfc', r.at, r.stale); });
  if (snowSeason()) want('wssi', () => fetchWssi(), v => { state.wssi = v; meta('wssi', Date.now()); });
  want('lsr', () => fetchLsr(loc), v => { state.lsr = v; meta('lsr', Date.now()); });
  want('tchange', () => fetchTchange(loc), r => { state.tchange = r.v; meta('tchange', r.at, r.stale); });
  if (recapDay()) want('week', () => fetchWeekRecap(loc), r => { state.week = r.v; meta('week', r.at, r.stale); });
  want('natWarn', () => fetchNationalWarnings(), v => { state.natWarnings = v; });

  const seq = locSeq;
  await Promise.allSettled(jobs);
  if (seq !== locSeq) return;
  if (!state.wx && health.weather && !health.weather.ok){
    showOverlay('We are experiencing technical difficulties. Retrying shortly…');
    finishIntro();
  }
  renderDiag();
}
/* Called when the page becomes visible again, the network comes back, or the computer wakes up. */
function refreshNow(reason, resetBackoff){
  console.info('Refreshing:', reason);
  if (resetBackoff) for (const h of Object.values(health)) h.nextTry = 0;   // conditions changed; try failed sources again
  loadAll(); if (due('radar')) loadRadar();
}

/* ================= rendering ================= */
function showOverlay(msg){ const o = $('#overlay'); o.textContent = msg; o.hidden = false; }
// Hide the "Tuning in…" message.
function hideOverlay(){ $('#overlay').hidden = true; }

// Redraw every screen from the current data, then refresh the one on screen in place.
function renderAll(){
  if (!state.wx) return;
  updateSub();
  document.body.classList.toggle('has-alert', state.alerts.length > 0);
  renderCurrent(); renderLocalFc(0); renderHourly(); renderGraph(); renderExtended();
  renderTravel(); renderAirQ(); renderMarine(); renderAlmanac(); renderRegional(); renderWarnings();
  renderWeekend(); renderTropical(); applySeason();
  for (const fn of [renderDayparts, renderNatMap, renderAurora, renderQuakes, renderSky, renderActivities, renderComfort, renderStory, renderFavs, renderRivers, renderFrost, renderAirports]) try{ fn(); }catch(e){ console.warn(fn.name, e); }
  try{ renderSidecar(); }catch(e){ console.warn('sidecar', e); }
  renderCrawl(); updateFavBtn();
  if (state.segId) showSegment(currentSeg() || buildRotation()[0], true); // refresh dynamic bits in place
}

// Current Conditions screen.
function renderCurrent(){
  const c = state.wx.current;
  document.body.classList.toggle('night', !c.is_day);
  $('#curTemp').textContent = T(c.temperature_2m);
  $('#curIcon').innerHTML = icon(c.weather_code, c.is_day);
  $('#curCond').textContent = cond(c.weather_code);
  const wind = c.wind_speed_10m < 1 ? 'Calm' : `${compass(c.wind_direction_10m)} ${R(c.wind_speed_10m)} ${spdUnit()}`;
  const vis = c.visibility == null ? '--' : imp()
    ? `${Math.min(10, c.visibility / 1609.34).toFixed(c.visibility < 16000 ? 1 : 0)} mi` : `${(c.visibility / 1000).toFixed(0)} km`;
  const pres = imp() ? `${(c.pressure_msl * 0.02953).toFixed(2)} in` : `${R(c.pressure_msl)} mb`;
  const rows = [
    ['Humidity', `${c.relative_humidity_2m}%`], ['Dewpoint', T(c.dew_point_2m)], ['Feels Like', T(c.apparent_temperature)],
    ['Wind', wind], ['Gusts', c.wind_gusts_10m ? `${R(c.wind_gusts_10m)} ${spdUnit()}` : 'None'],
    ['Pressure', pres], ['Visibility', vis],
  ];
  $('#curRows').innerHTML = rows.map(([k, v]) => `<div class="row"><span class="k">${k}:</span><span>${v}</span></div>`).join('');
}

// One page of the Weather Alert screen.
function renderAlert(i){
  const a = state.alerts[i]; if (!a) return;
  const n = Math.min(state.alerts.length, 3);
  const until = a.ends || a.expires;
  $('#alertBox').innerHTML = `
    <div class="alert-head"><div class="alert-event">${esc(a.event)}</div><div class="alert-count">${n > 1 ? `${i + 1} of ${n}` : ''}</div></div>
    <div class="alert-body">
      <div class="alert-headline">${esc(a.headline || '')}</div>
      <div class="alert-meta">${until ? `Until ${esc(fmtWhen(until))} · ` : ''}${esc(trim(a.areaDesc, 170))}</div>
      <div class="alert-desc">${esc(trim(a.description, 650))}</div>
    </div>`;
}

// Up to three Local Forecast pages: NWS text in °F, or text built from the forecast data.
function localFcPages(){
  if (imp() && state.nwsText?.length) return state.nwsText.slice(0, 3); // NWS text is always °F / mph
  const d = state.wx.daily, pages = [];
  for (let i = 0; i < 3; i++){
    const pp = d.precipitation_probability_max[i] ?? 0;
    const w = d.wind_speed_10m_max[i];
    pages.push({
      name: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayName(d.time[i], true),
      text: `${cond(d.weather_code[i])}. High near ${R(d.temperature_2m_max[i])}°, low around ${R(d.temperature_2m_min[i])}°. ` +
        (pp >= 20 ? `Chance of precipitation ${pp} percent. ` : 'Little or no precipitation expected. ') +
        (w >= 1 ? `${COMPASS_WORDS[compass(d.wind_direction_10m_dominant[i])].replace(/^./, s => s.toUpperCase())} winds up to ${R(w)} ${spdUnit()}.` : 'Light winds.'),
    });
  }
  return pages;
}
// One page of the Local Forecast screen.
function renderLocalFc(i){
  const pages = localFcPages(), p = pages[i] || pages[0];
  $('#fcText').innerHTML = `<div class="fc-name">${esc(p.name)}</div>
    <div class="fc-body${p.text.length > 300 ? ' long' : ''}">${esc(p.text)}</div>
    <div class="fc-dots">${pages.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>`;
  $('#fcSrc').textContent = imp() && state.nwsText?.length ? 'National Weather Service forecast' : '';
}

// Index of the current hour in the hourly forecast arrays.
function currentHourIndex(){
  const h = state.wx.hourly.time, now = state.wx.current.time.slice(0, 13);
  const i = h.findIndex(t => t.slice(0, 13) >= now);
  return i < 0 ? 0 : i;
}

// Hourly Forecast screen: 8 columns, two hours apart.
function renderHourly(){
  const h = state.wx.hourly, start = currentHourIndex();
  let html = '';
  for (let k = 0; k < 8; k++){
    const i = start + k * 2; if (i >= h.time.length) break;
    const pp = h.precipitation_probability[i] ?? 0;
    html += `<div class="hcol">
      <div class="ht">${k === 0 ? 'NOW' : hourLabel(h.time[i])}</div>
      <div class="hi icon-wrap">${icon(h.weather_code[i], h.is_day[i])}</div>
      <div class="hv">${T(h.temperature_2m[i])}</div>
      <div class="pbar"><i style="height:${pp}%"></i></div>
      <div class="hp">${pp}%</div></div>`;
  }
  $('#hourly').innerHTML = html;
}

/* ---- 48-hour graph: temperature line on top, precip chance bars below (separate axes) ---- */
const G = { W:900, H:500, L:78, Rt:880, TT:56, TB:292, PT:372, PB:462 };
// Match the drawing to the panel's real shape so it fills the space instead of being letterboxed.
function graphLayout(){
  const box = $('#graph'), cs = getComputedStyle(box);
  const w = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const hh = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const H = 500, W = Math.round(Math.min(2200, Math.max(620, w > 50 && hh > 50 ? H * w / hh : 900)));
  Object.assign(G, { W, H, L:72, Rt:W - 26, TT:52, TB:306, PT:388, PB:476 });
}
// 48-Hour Outlook graph: temperature line and chance-of-precipitation bars.
function renderGraph(){
  graphLayout();
  const h = state.wx.hourly, s = currentHourIndex();
  const idx = []; for (let k = 0; k < 48 && s + k < h.time.length; k++) idx.push(s + k);
  const N = idx.length; if (N < 2) return;
  const temps = idx.map(i => h.temperature_2m[i]), pps = idx.map(i => h.precipitation_probability[i] ?? 0);
  let lo = Math.min(...temps), hi = Math.max(...temps);
  const step = [1, 2, 5, 10, 20].find(st => Math.ceil(hi / st) - Math.floor(lo / st) <= 5) || 20;
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step; if (hi === lo) hi = lo + step;
  const x = k => G.L + k * (G.Rt - G.L) / (N - 1);
  const y = v => G.TB - (v - lo) / (hi - lo) * (G.TB - G.TT);
  const py = p => G.PB - p / 100 * (G.PB - G.PT);
  const txt = (X, Y, s2, extra = '') => `<text x="${X}" y="${Y}" ${extra} paint-order="stroke" stroke="#000" stroke-width="4" stroke-linejoin="round">${s2}</text>`;
  let g = '';
  // titles
  g += txt(G.L, G.TT - 22, `TEMPERATURE (°${imp() ? 'F' : 'C'})`, 'font-size="22" font-weight="800" style="fill:var(--cyan)"');
  g += txt(G.L, G.PT - 16, 'CHANCE OF PRECIPITATION', 'font-size="22" font-weight="800" style="fill:var(--cyan)"');
  // temp grid
  for (let v = lo; v <= hi + 1e-9; v += step){
    g += `<line x1="${G.L}" x2="${G.Rt}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(255,255,255,.16)" stroke-width="1"/>`;
    g += txt(G.L - 12, y(v) + 7, `${v}°`, 'font-size="20" text-anchor="end" style="fill:var(--muted)"');
  }
  // precip grid
  [0, 50, 100].forEach(p => {
    g += `<line x1="${G.L}" x2="${G.Rt}" y1="${py(p)}" y2="${py(p)}" stroke="rgba(255,255,255,.16)" stroke-width="1"/>`;
    g += txt(G.L - 12, py(p) + 7, `${p}%`, 'font-size="18" text-anchor="end" style="fill:var(--muted)"');
  });
  // time axis: ticks every 6 h, day breaks at midnight
  idx.forEach((i, k) => {
    const hr = +h.time[i].slice(11, 13);
    if (hr === 0){
      g += `<line x1="${x(k)}" x2="${x(k)}" y1="${G.TT}" y2="${G.PB}" stroke="rgba(255,255,255,.35)" stroke-dasharray="4 5"/>`;
      g += txt(x(k) + 6, G.TT + 18, dayName(h.time[i]).toUpperCase(), 'font-size="18" font-weight="800" style="fill:var(--yellow)"');
    }
    if (hr % 6 === 0) g += txt(x(k), G.TB + 30, hourLabel(h.time[i]), 'font-size="18" text-anchor="middle" style="fill:var(--muted)"');
  });
  // area + line
  const pts = temps.map((v, k) => `${x(k).toFixed(1)},${y(v).toFixed(1)}`);
  g += `<defs><linearGradient id="gfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd83d" stop-opacity=".28"/><stop offset="1" stop-color="#ffd83d" stop-opacity="0"/></linearGradient></defs>`;
  g += `<path d="M${pts.join('L')}L${x(N - 1)},${G.TB}L${G.L},${G.TB}Z" fill="url(#gfill)"/>`;
  g += `<path d="M${pts.join('L')}" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" transform="translate(2 2)"/>`;
  g += `<path d="M${pts.join('L')}" fill="none" style="stroke:var(--yellow)" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  // hi / lo markers (direct labels only on the extremes)
  const kHi = temps.indexOf(Math.max(...temps)), kLo = temps.indexOf(Math.min(...temps));
  [[kHi, 'HI', -16], [kLo, 'LO', 30]].forEach(([k, lab, dy]) => {
    g += `<circle cx="${x(k)}" cy="${y(temps[k])}" r="6" style="fill:var(--yellow)" stroke="#0a1350" stroke-width="2.5"/>`;
    g += txt(Math.min(G.Rt - 40, Math.max(G.L + 40, x(k))), y(temps[k]) + dy, `${lab} ${T(temps[k])}`, 'font-size="21" font-weight="800" text-anchor="middle" fill="#fff"');
  });
  // precip bars
  const bw = Math.max(2, (G.Rt - G.L) / (N - 1) - 3);
  pps.forEach((p, k) => {
    if (p <= 0) return;
    const x0 = Math.max(G.L, x(k) - bw / 2), x1 = Math.min(G.Rt, x(k) + bw / 2);
    g += `<rect x="${x0}" y="${py(p)}" width="${x1 - x0}" height="${G.PB - py(p)}" rx="2" fill="#5cc8ff"/>`;
  });
  // hover layer
  g += `<line id="gx" x1="0" x2="0" y1="${G.TT}" y2="${G.PB}" stroke="#fff" stroke-width="1.5" visibility="hidden"/>`;
  g += `<rect id="ghit" x="${G.L - 10}" y="${G.TT}" width="${G.Rt - G.L + 20}" height="${G.PB - G.TT}" fill="transparent"/>`;

  const box = $('#graph');
  box.querySelector('svg')?.remove();
  box.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 ${G.W} ${G.H}" role="img" aria-label="Temperature and precipitation chance for the next 48 hours">${g}</svg>`);
  const svg = box.querySelector('svg'), tip = $('#graphTip'), gx = svg.querySelector('#gx');
  svg.querySelector('#ghit').addEventListener('mousemove', e => {
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    const k = Math.max(0, Math.min(N - 1, Math.round((p.x - G.L) / (G.Rt - G.L) * (N - 1))));
    gx.setAttribute('x1', x(k)); gx.setAttribute('x2', x(k)); gx.setAttribute('visibility', 'visible');
    const t = h.time[idx[k]];
    tip.innerHTML = `<b>${dayName(t)} ${hourLabel(t)}</b><br>${T(temps[k])} · ${pps[k]}% precip`;
    tip.style.display = 'block';
    const br = box.getBoundingClientRect();
    const left = e.clientX - br.left + 14;
    tip.style.left = Math.min(left, br.width - tip.offsetWidth - 8) + 'px';
    tip.style.top = (e.clientY - br.top - tip.offsetHeight - 10) + 'px';
  });
  svg.querySelector('#ghit').addEventListener('mouseleave', () => { tip.style.display = 'none'; gx.setAttribute('visibility', 'hidden'); });
}

// Extended Forecast screen (today plus 4 days).
function renderExtended(){
  const d = state.wx.daily;
  let html = '';
  for (let i = 0; i < 5; i++){
    html += `<div class="panel day">
      <div class="dn">${i === 0 ? 'Today' : dayName(d.time[i])}</div>
      <div class="di icon-wrap">${icon(d.weather_code[i], 1)}</div>
      <div class="dc">${cond(d.weather_code[i])}</div>
      <div class="lohi"><div><small>HI</small><b class="yellow">${T(d.temperature_2m_max[i])}</b></div><div><small>LO</small><b class="cyan">${T(d.temperature_2m_min[i])}</b></div></div>
      <div class="dp">💧 ${d.precipitation_probability_max[i] ?? 0}%</div></div>`;
  }
  $('#ext').innerHTML = html;
}

/* ---- "Your Weekend" (Thursday through Saturday) ---- */
function weekendDays(){
  const d = state.wx.daily, n = locNow();
  if (![4, 5, 6].includes(n.wd)) return null;
  const idx = d.time.map((t, i) => ({ i, wd: new Date(t + 'T12:00Z').getUTCDay() }));
  const sat = idx.find(x => x.wd === 6), sun = sat && idx.find(x => x.wd === 0 && x.i > sat.i);
  return sat && sun ? [sat.i, sun.i] : null;
}
const SNOW_CODES = [71, 73, 75, 77, 85, 86];
// Plain-language verdict for "Your Weekend": snow, a soggy weekend, or which day is the better one.
function weekendVerdict([a, b]){
  const d = state.wx.daily;
  const info = i => ({ p: d.precipitation_probability_max[i] ?? 0, hi: toF(d.temperature_2m_max[i]), code: d.weather_code[i] });
  const A = info(a), B = info(b), wet = x => x.p >= 50 || (x.code >= 61 && x.p >= 35);
  let msg;
  if (SNOW_CODES.includes(A.code) || SNOW_CODES.includes(B.code)) msg = '<b>Snow is possible this weekend</b> — check the roads before you head out.';
  else if (wet(A) && wet(B)) msg = '<b>A soggy weekend</b> — keep the umbrella handy both days.';
  else if (wet(A)) msg = '<b>Sunday is the pick of the weekend.</b> Saturday looks wet, so save outdoor plans for Sunday.';
  else if (wet(B)) msg = '<b>Saturday is the pick of the weekend.</b> Get outside early — Sunday looks wet.';
  else if (Math.max(A.hi, B.hi) >= 92) msg = '<b>A hot weekend</b> — stay hydrated and find some shade.';
  else if (Math.max(A.hi, B.hi) < 40) msg = '<b>Bundle up</b> — a cold weekend is ahead.';
  else if (Math.min(A.hi, B.hi) >= 58 && Math.max(A.hi, B.hi) <= 88) msg = '<b>Looks like a great weekend</b> to get outside!';
  else msg = '<b>Mostly dry</b> — a good weekend for outdoor plans if you dress for the weather.';
  if (A.code >= 95 || B.code >= 95) msg += ' Watch for thunderstorms.';
  return msg;
}
// Your Weekend screen.
function renderWeekend(){
  const days = weekendDays(); if (!days) return;
  const d = state.wx.daily;
  const card = i => `<div class="panel wkd">
      <div class="dn">${i === 0 ? 'Today' : dayName(d.time[i], true)}</div>
      <div class="di icon-wrap">${icon(d.weather_code[i], 1)}</div>
      <div><div class="dc">${cond(d.weather_code[i])}</div>
        <div class="lohi"><div><small>HI</small><b class="yellow">${T(d.temperature_2m_max[i])}</b></div><div><small>LO</small><b class="cyan">${T(d.temperature_2m_min[i])}</b></div></div></div>
      <div class="dp">💧 ${d.precipitation_probability_max[i] ?? 0}% chance of precipitation</div></div>`;
  $('#weekend').innerHTML = card(days[0]) + card(days[1]) + `<div class="panel wk-verdict">${weekendVerdict(days)}</div>`;
}

/* ---- forecaster-style storyline, built from the hourly and daily data ---- */
function precipWord(c){ return SNOW_CODES.includes(c) ? 'Snow' : c >= 95 ? 'Thunderstorms' : c >= 51 && c <= 57 ? 'Drizzle' : 'Rain'; }
// A sentence about what's coming next (rain ending, snow starting, big temperature change) for narration and the crawl.
function storyline(){
  const w = state.wx, c = w.current, d = w.daily, h = w.hourly, s = currentHourIndex(), out = [];
  const pp = k => h.precipitation_probability[s + k] ?? 0, today = h.time[s].slice(0, 10);
  const when = k => { const iso = h.time[s + k]; return (iso.slice(0, 10) !== today && +iso.slice(11, 13) !== 0 ? 'tomorrow ' : '') + 'around ' + hourSay(iso); };
  if (c.weather_code >= 51 && pp(0) >= 30){
    let k = 1; while (k < 18 && s + k < h.time.length && pp(k) >= 30) k++;
    const what = precipWord(c.weather_code).toLowerCase();
    out.push(k >= 18 ? `Expect ${what} on and off for the rest of the day.` : `The ${what} should taper off ${when(k)}.`);
  } else {
    let k = 1; while (k < 18 && s + k < h.time.length && pp(k) < 50) k++;
    if (k < 18 && s + k < h.time.length){
      const what = precipWord(h.weather_code[s + k]);
      out.push(`${what} ${what === 'Thunderstorms' ? 'move' : 'moves'} in ${when(k)}${k <= 4 ? ', so keep the umbrella handy' : ''}.`);
    }
  }
  const hi0 = toF(d.temperature_2m_max[0]), hi1 = toF(d.temperature_2m_max[1]), lo1 = toF(d.temperature_2m_min[1]);
  const diff = hi1 - hi0, diffU = Math.abs(imp() ? diff : diff * 5 / 9);
  if (diff <= -10) out.push(`A cold front moves through tonight, so grab a jacket tomorrow. Highs only reach ${R(d.temperature_2m_max[1])}, about ${R(diffU)} degrees cooler than today.`);
  else if (diff >= 10) out.push(`Warmer air surges in tomorrow, with highs near ${R(d.temperature_2m_max[1])}.`);
  if (lo1 <= 32) out.push(`Temperatures fall below freezing by morning, so protect tender plants and watch for slick spots.`);
  else if (lo1 <= 45 && diff > -10) out.push(`It'll be a chilly start tomorrow morning, near ${R(d.temperature_2m_min[1])}, so grab a jacket.`);
  if (hi0 >= 92 && c.is_day) out.push(`It's a hot one today, so stay hydrated.`);
  if ((imp() ? c.wind_gusts_10m : c.wind_gusts_10m / 1.609) >= 35) out.push(`Hold on to your hat — gusts could reach ${R(c.wind_gusts_10m)} ${spdUnit()}.`);
  if (!out.length) out.push(`Quiet weather continues. Tomorrow looks ${cond(d.weather_code[1]).toLowerCase()}, with a high near ${R(d.temperature_2m_max[1])}.`);
  return out.slice(0, 3).join(' ');
}

/* ---- holidays (crawl greeting) and seasonal decorations ---- */
const nthWd = (y, m, wd, n) => 1 + (wd - new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 7) % 7 + (n - 1) * 7;
// Day of the month of the last given weekday in a month (e.g. Memorial Day).
function lastWd(y, m, wd){ const last = new Date(Date.UTC(y, m, 0)); return last.getUTCDate() - (last.getUTCDay() - wd + 7) % 7; }
// Easter Sunday for a year (anonymous Gregorian algorithm).
function easter(y){
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return [Math.floor((h + l - 7 * m + 114) / 31), ((h + l - 7 * m + 114) % 31) + 1];
}
// Today's holiday, if any, for decorations and greetings.
function holiday(){
  const { y, m, d } = locNow(), us = inUS(), md = m * 100 + d, tg = nthWd(y, 11, 4, 4), [em, ed] = easter(y);
  const list = [
    [101, 'Happy New Year!'], [214, "Happy Valentine's Day!"], [317, "Happy St. Patrick's Day!"], [em * 100 + ed, 'Happy Easter!'],
    [500 + nthWd(y, 5, 0, 2), "Happy Mother's Day!", us], [500 + lastWd(y, 5, 1), 'Memorial Day — honoring those who gave all', us],
    [600 + nthWd(y, 6, 0, 3), "Happy Father's Day!", us], [704, 'Happy Independence Day!', us], [900 + nthWd(y, 9, 1, 1), 'Happy Labor Day!', us],
    [1031, 'Happy Halloween!'], [1111, 'Veterans Day — thank you to all who served', us], [1100 + tg, 'Happy Thanksgiving!', us],
    [1224, 'Merry Christmas Eve!'], [1225, 'Merry Christmas!'], [1231, "Happy New Year's Eve!"],
  ];
  for (const [k, msg, ok] of list) if (k === md && ok !== false) return msg;
  if (us && m === 11 && d > tg && d <= tg + 3) return 'Happy Thanksgiving weekend!';
  if (m === 12 && d < 24) return `Only ${25 - d} days until Christmas!`;
  return null;
}
// Current season name for the seasonal decorations.
function seasonNow(){
  const q = params.get('season'); if (q !== null) return q;
  if (!settings.season) return '';
  const { m, d } = locNow(), south = state.loc.lat < 0;
  if (m === 12 || (m === 1 && d <= 6)) return 'winter';
  if (m === 10 || m === 11) return south ? 'spring' : 'fall';
  if (m >= 3 && m <= 5) return south ? 'fall' : 'spring';
  return '';
}
let seasonShown = null;
// Turn seasonal/holiday decorations on or off.
function applySeason(){
  const sn = seasonNow(); if (sn === seasonShown) return; seasonShown = sn;
  document.body.dataset.season = sn;
  const fx = $('#seasonFx'); fx.className = 'season-fx ' + sn; fx.innerHTML = '';
  if (!['winter', 'fall', 'spring'].includes(sn)) return;
  const colors = sn === 'fall' ? ['#e8711c', '#c0392b', '#f1c40f', '#a0522d', '#ff8c1a'] : ['#ffc0d9', '#ffe4ef', '#ff9ec4', '#ffffff'];
  for (let i = 0; i < 16; i++){
    const el = document.createElement('i');
    el.style.left = (i / 16 * 100 + Math.random() * 5) + '%';
    el.style.animationDuration = (6 + Math.random() * 7) + 's';
    el.style.animationDelay = (-Math.random() * 13) + 's';
    if (sn === 'winter'){ el.textContent = '❄︎'; el.style.fontSize = `calc(${(1.2 + Math.random()).toFixed(2)} * var(--u))`; }
    else el.style.background = colors[i % colors.length];
    fx.appendChild(el);
  }
}

// Travel Forecast screen.
function renderTravel(){
  const t = state.travel; if (!t) return;
  const rows = t.rows.map(r => `<div class="trow">
      <span class="tc">${esc(r.name)}${r.region ? `<span class="tx">, ${esc(r.region)}</span>` : ''}</span>
      <span class="ti icon-wrap">${icon(r.code, 1)}</span>
      <span class="tx">${cond(r.code)}</span>
      <span class="th">${T(r.hi)}</span><span class="tl">${T(r.lo)}</span></div>`).join('');
  $('#travel').innerHTML = `<div class="travel-head"><span>CITY</span><span></span><span>FORECAST</span><span>HI</span><span>LO</span></div><div class="travel-list">${rows}</div>`;
}

const AQI = [[50,'Good','#3ccf4e'],[100,'Moderate','#ffe14a'],[150,'Unhealthy for Sensitive Groups','#ff9a1f'],[200,'Unhealthy','#ff3b30'],[300,'Very Unhealthy','#a64dff'],[500,'Hazardous','#8b1a3a']];
// U.S. AQI category for a value: [upper limit, label, color].
function aqiCat(v){ return AQI.find(c => v <= c[0]) || AQI[AQI.length - 1]; }
// Pollen count -> None / Low / Moderate / High / Very High.
function pollenLevel(v){ return v < 1 ? 'None' : v < 20 ? 'Low' : v < 50 ? 'Moderate' : v < 150 ? 'High' : 'Very High'; }
// Air Quality screen.
function renderAirQ(){
  const a = state.aq; if (!a) return;
  const v = R(a.us_aqi), cat = aqiCat(v), ci = AQI.indexOf(cat);
  const prev = ci ? AQI[ci - 1][0] : 0;
  const pos = (ci + Math.min(1, (v - prev) / (cat[0] - prev))) / AQI.length * 100;
  const rows = [['PM2.5', a.pm2_5, 'µg/m³'], ['PM10', a.pm10, 'µg/m³'], ['Ozone', a.ozone, 'µg/m³'], ['NO₂', a.nitrogen_dioxide, 'µg/m³']]
    .filter(r => r[1] != null).map(([k, val, u]) => `<div class="row"><span class="k">${k}:</span><span>${R(val)} ${u}</span></div>`).join('');
  const pollen = [['Grass', a.grass_pollen], ['Tree (birch)', a.birch_pollen], ['Tree (alder)', a.alder_pollen], ['Weed (ragweed)', a.ragweed_pollen], ['Weed (mugwort)', a.mugwort_pollen], ['Olive', a.olive_pollen]]
    .filter(p => p[1] != null);
  const pollenHTML = pollen.length
    ? `<div class="sub">Pollen</div>` + pollen.slice(0, 4).map(([k, val]) => `<div class="row"><span class="k">${k}:</span><span>${pollenLevel(val)}</span></div>`).join('')
    : '';
  $('#airq').innerHTML = `
    <div class="panel big-stat">
      <div class="bl">US AIR QUALITY INDEX</div>
      <div class="bn">${v}</div>
      <div class="bc"><span class="dot" style="background:${cat[2]}"></span>${cat[1]}</div>
      <div class="aqi-meter">${AQI.map(c => `<i style="background:${c[2]}"></i>`).join('')}<span class="aqi-mark" style="left:${pos}%"></span></div>
    </div>
    <div class="panel side-rows">${rows}${pollenHTML}</div>`;
}

// Marine Forecast screen (with tides when a station is nearby).
function renderMarine(){
  const m = state.marine; if (!m) return;
  const c = m.current, lu = imp() ? 'ft' : 'm';
  const waves = `<svg class="wave-icon" viewBox="0 0 120 60" aria-hidden="true">${[14, 30, 46].map((yy, i) =>
    `<path d="M0 ${yy} q15 -12 30 0 t30 0 t30 0 t30 0" fill="none" stroke="${['#bff3ff', '#5cc8ff', '#2a8bff'][i]}" stroke-width="6" stroke-linecap="round"/>`).join('')}</svg>`;
  const rows = [
    ['Wave Period', c.wave_period != null ? `${R(c.wave_period)} sec` : '--'],
    ['Wave Direction', c.wave_direction != null ? `From ${compass(c.wave_direction)}` : '--'],
    ['Swell', c.swell_wave_height != null ? `${c.swell_wave_height.toFixed(1)} ${lu}` : '--'],
    ['Max Waves Today', m.daily?.wave_height_max?.[0] != null ? `${m.daily.wave_height_max[0].toFixed(1)} ${lu}` : '--'],
    ['Water Temp', T(c.sea_surface_temperature)],
    ...tideRows(),
  ];
  $('#marine').innerHTML = `
    <div class="panel big-stat">${waves}<div class="bn">${c.wave_height.toFixed(1)}<span style="font-size:.4em"> ${lu}</span></div><div class="bl">WAVE HEIGHT</div></div>
    <div class="panel side-rows">${rows.map(([k, v]) => `<div class="row"><span class="k">${k}:</span><span>${v}</span></div>`).join('')}</div>`;
}

// Moon phase from 0 (new) to 1, from the date.
function moonPhase(date = new Date()){
  const ref = Date.UTC(2000, 0, 6, 18, 14), syn = 29.530588853;
  const days = (date - ref) / 864e5;
  return ((days % syn) + syn) % syn / syn;
}
// Phase name for a moon phase value.
function moonName(p){
  if (p < 0.03 || p > 0.97) return 'New Moon';
  if (p < 0.22) return 'Waxing Crescent'; if (p < 0.28) return 'First Quarter';
  if (p < 0.47) return 'Waxing Gibbous';  if (p < 0.53) return 'Full Moon';
  if (p < 0.72) return 'Waning Gibbous';  if (p < 0.78) return 'Last Quarter';
  return 'Waning Crescent';
}
// Moon drawing with the lit part shaded for the phase.
function moonSVG(p){
  const r = 30, cx = 32, cy = 32, top = `${cx} ${cy - r}`, bot = `${cx} ${cy + r}`;
  const rx = Math.abs(Math.cos(2 * Math.PI * p)) * r;
  const lit = p <= 0.5
    ? `M${top} A${r} ${r} 0 0 1 ${bot} A${rx} ${r} 0 0 ${p < 0.25 ? 0 : 1} ${top}Z`
    : `M${top} A${r} ${r} 0 0 0 ${bot} A${rx} ${r} 0 0 ${p > 0.75 ? 1 : 0} ${top}Z`;
  return `<svg viewBox="0 0 64 64" style="filter:drop-shadow(3px 3px 0 rgba(0,0,0,.6))">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="#1a1f4a" stroke="#6f7bbd" stroke-width="1.5"/><path d="${lit}" fill="#fff6c8"/></svg>`;
}
// UV index -> Low / Moderate / High / Very High / Extreme.
const uvLabel = u => u < 3 ? 'Low' : u < 6 ? 'Moderate' : u < 8 ? 'High' : u < 11 ? 'Very High' : 'Extreme';
/* today's climate data, only if it is for today's date at the location */
function climateNow(){
  const cl = state.climate, n = locNow();
  return cl && cl.days && cl.md === `${String(n.m).padStart(2, '0')}-${String(n.d).padStart(2, '0')}` ? cl : null;
}
// Almanac rows for record highs/lows and normals.
function climateRows(){
  const cl = climateNow(); if (!cl) return '';
  const rec = r => r?.[0] == null ? '--' : `${T(fromF(r[0]))}<small>${esc(r[1] || '')}</small>`;
  const nrm = x => x.nHi == null ? '--' : `${T(fromF(x.nHi))} / ${T(fromF(x.nLo))}`;
  const [a, b] = cl.days;
  return `<span class="sep"></span>
    <span class="k">Normal Hi/Lo:</span><span class="v">${nrm(a)}</span><span class="v">${nrm(b)}</span>
    <span class="k">Record High:</span><span class="v">${rec(a.recHi)}</span><span class="v">${rec(b.recHi)}</span>
    <span class="k">Record Low:</span><span class="v">${rec(a.recLo)}</span><span class="v">${rec(b.recLo)}</span>`;
}
// Almanac rows for morning and evening golden hour.
function goldenRows(){
  try{ const a = goldenHours(0), b = goldenHours(1);
    return `<span class="k">Golden hour AM:</span><span class="v gh">${ghFmt(a.am)}</span><span class="v gh">${ghFmt(b.am)}</span>
      <span class="k">Golden hour PM:</span><span class="v gh">${ghFmt(a.pm)}</span><span class="v gh">${ghFmt(b.pm)}</span>`; }catch{ return ''; }
}
// Slowly scroll a long list (rivers, airports) over a screen's duration.
function scrollList(sel, dur){
  const box = $(sel); if (!box) return null;
  const rows = box.querySelectorAll('.rv-row'); if (!rows.length) return null;
  const dist = box.scrollHeight - box.clientHeight + 8; if (dist <= 0) return null;
  let t0 = performance.now(), raf = 0;
  const step = now => { const p = Math.min(1, Math.max(0, ((now - t0) / dur - 0.12) / 0.78)); box.scrollTop = dist * p; if (p < 1) raf = requestAnimationFrame(step); };
  raf = requestAnimationFrame(step);
  return () => { cancelAnimationFrame(raf); box.scrollTop = 0; };
}
// Almanac screen: sunrise/sunset, daylight, moon, records and normals.
function renderAlmanac(){
  const d = state.wx.daily;
  $('#almGrid').innerHTML = `
    <span></span><span class="h">${dayName(d.time[0], true)}</span><span class="h">${dayName(d.time[1], true)}</span>
    <span class="k">Sunrise:</span><span class="v">${clock12(d.sunrise[0])}</span><span class="v">${clock12(d.sunrise[1])}</span>
    <span class="k">Sunset:</span><span class="v">${clock12(d.sunset[0])}</span><span class="v">${clock12(d.sunset[1])}</span>
    <span class="k">Daylight:</span><span class="v">${fmtDur(d.daylight_duration[0])}</span><span class="v">${fmtDur(d.daylight_duration[1])}</span>` + goldenRows() + climateRows();
  $('#almGrid').classList.toggle('rec', !!climateNow());
  if (!$('#almSrc')) $('#almGrid').insertAdjacentHTML('afterend', '<div class="alm-src" id="almSrc"></div>');
  const cl = climateNow();
  $('#almSrc').textContent = cl ? `Normals 1991–2020 · records since ${cl.since} · ${cl.station}` : '';
  const p = moonPhase(), uv = d.uv_index_max[0] ?? 0;
  $('#almMoon').innerHTML = `${moonSVG(p)}<div class="mn yellow">${moonName(p)}</div>
    <div class="ex">UV Index Today: <b>${R(uv)} ${uvLabel(uv)}</b></div>`;
}

// Build the scrolling text at the bottom of the screen.
function renderCrawl(){
  const c = state.wx.current, d = state.wx.daily;
  const parts = [], el = $('#crawl');
  const sev = severeAlerts();
  if (sev.length){
    // a dangerous warning takes over the whole crawl
    const act = e => /Tornado/.test(e) ? 'TAKE SHELTER NOW in a basement or an interior room on the lowest floor'
      : /Flood/.test(e) ? "Turn around, don't drown — never drive through flooded roads"
      : /Hurricane|Surge|Tsunami/.test(e) ? 'Follow evacuation orders from local officials'
      : /Blizzard/.test(e) ? 'Avoid travel — whiteout conditions are likely' : 'Move indoors and stay away from windows';
    const one = sev.slice(0, 2).map(a => { const until = a.ends || a.expires;
      return `<span class="warn">⚠ ${esc(a.event.toUpperCase())}</span> for ${esc(trim(a.areaDesc, 110))}${until ? ' until ' + esc(fmtWhen(until)) : ''} — ${act(a.event)}`; });
    $('#crawlTag').textContent = 'WARNING';
    setCrawl([...one, ...one].join('<span class="sep">◆</span>'), true); return;
  }
  const hol = holiday();
  if (hol) parts.push(`<span class="hol">★ ${esc(hol)} ★</span>`);
  state.alerts.slice(0, 3).forEach(a => {
    const until = a.ends || a.expires;
    parts.push(`<span class="warn">⚠ ${esc(a.event)}</span> in effect${until ? ' until ' + esc(fmtWhen(until)) : ''}`);
  });
  parts.push(
    `Conditions at ${esc(state.loc.name)}: ${T(c.temperature_2m)} and ${cond(c.weather_code).toLowerCase()}`,
    `Today's high ${T(d.temperature_2m_max[0])}, tonight's low ${T(d.temperature_2m_min[0])}`,
    `Chance of precipitation ${d.precipitation_probability_max[0] ?? 0}%`,
    c.wind_speed_10m < 1 ? 'Winds calm' : `Winds ${compass(c.wind_direction_10m)} at ${R(c.wind_speed_10m)} ${spdUnit()}`,
    `Tomorrow: ${cond(d.weather_code[1])}, high ${T(d.temperature_2m_max[1])}`,
  );
  try{ parts.push(`Forecaster's note: ${esc(storyline())}`); }catch{}
  try{ const w = riverWorst(); if (w >= 1) parts.unshift(`<span class="warn">🌊 ${w >= 2 ? 'River flooding' : 'Rivers running high'} near ${esc(placeShort())}</span> — never drive through flooded roads`); }catch{}
  try{ const l = spcLocal(0); if (l && SPC_CAT[l][0] >= 2) parts.unshift(`<span class="warn">⚡ Severe storm outlook: ${SPC_CAT[l][1]} risk (${SPC_CAT[l][0]} of 5) for your area today</span>`); }catch{}
  try{ if (!tropShown().length && outlookCount()) parts.push(`🌀 Tropics: the hurricane center is watching ${outlookCount()} area${outlookCount() > 1 ? 's' : ''} for development`); }catch{}
  tropShown().slice(0, 2).forEach(st => parts.push(`<span class="warn">🌀 ${esc(stormTitle(st))}</span>: ${stormLine(st)}`));
  if (state.aq) parts.push(`Air quality: ${aqiCat(state.aq.us_aqi)[1]} (${R(state.aq.us_aqi)})`);
  if (state.nowPlaying) parts.push(`♪ Now playing: ${esc(state.nowPlaying)}`);
  parts.push(state.offline
    ? `${navigator.onLine ? 'Live update delayed' : 'OFFLINE'} — showing data from ${state.updated.toLocaleTimeString('en-US', { hour:'numeric', minute:'2-digit' })}`
    : `Updated ${state.updated.toLocaleTimeString('en-US', { hour:'numeric', minute:'2-digit' })}`);
  parts.push('Stay tuned to SkyWatch 24 for your local forecast');
  $('#crawlTag').textContent = state.alerts.length ? 'ALERT' : 'LOCAL';
  setCrawl(parts.join('<span class="sep">◆</span>'), document.body.classList.contains('severe-was'));
  document.body.classList.remove('severe-was');
}
/* New crawl text waits until the current pass has scrolled off, so the crawl never jumps mid-sentence.
   It changes right away only when it must: first show, a new location or units, or a severe warning. */
let crawlNow = '', crawlNext = null, crawlKey = '';
// Change the crawl text, waiting for the current pass to finish so it doesn't jump.
function setCrawl(html, immediate){
  html = translateCrawl(html);
  const key = locKey() + settings.units;
  if (key !== crawlKey){ crawlKey = key; immediate = true; }
  if (html === crawlNow){ crawlNext = null; return; }
  if (immediate || !crawlNow){ applyCrawl(html); return; }
  crawlNext = html;
}
// Put new text in the crawl now.
function applyCrawl(html){
  crawlNow = html; crawlNext = null;
  $('#crawl').innerHTML = html;
  fitCrawl(true);
}
$('#crawl').addEventListener('animationiteration', () => { if (crawlNext) applyCrawl(crawlNext); });
/* Set the scroll speed for the current text. restart = begin a fresh pass; otherwise keep the text exactly where it is
   (changing the speed or resizing the window used to make it jump). */
function fitCrawl(restart){
  requestAnimationFrame(() => {
    // seconds the text takes to cross the screen once: slow / normal / fast
    const secs = { slow:24, normal:16, fast:10 }[settings.crawlSpeed] || 16;
    const el = $('#crawl'), total = el.offsetWidth || 1, dur = total / ($('#screen').clientWidth / secs);
    let p = 0;
    if (!restart){ try{ const m = new DOMMatrixReadOnly(getComputedStyle(el).transform); p = Math.min(0.999, Math.max(0, -m.m41 / total)); }catch{} }
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    el.style.animationDuration = dur + 's'; el.style.animationDelay = (-p * dur) + 's';
  });
}

/* ================= clock ================= */
let lastTick = Date.now();
// Update the on-screen clock every second (and check "Local on the 8s").
function tickClock(){
  const now = new Date();
  // a big gap between ticks means the computer was asleep: everything is out of date
  if (now - lastTick > 120e3) setTimeout(() => refreshNow('woke from sleep', true), 3000);
  lastTick = +now;
  checkOn8s();
  try{
    $('#clockT').textContent = now.toLocaleTimeString('en-US', { ...tzOpt(), hour:'numeric', minute:'2-digit', second:'2-digit' });
    $('#clockD').textContent = now.toLocaleDateString('en-US', { ...tzOpt(), weekday:'short', month:'short', day:'numeric' }).toUpperCase();
  }catch{ $('#clockT').textContent = now.toLocaleTimeString(); }
}

/* "Local on the 8s": at :08, :18, :28 … past the hour, restart the local forecast from the top. */
let last8 = -1;
// At :08, :18, :28… restart the local forecast, like the classic channels.
function checkOn8s(){
  if (!settings.on8s || !state.wx || typeof introDone === 'undefined' || !introDone || state.paused) return;
  const n = locNow(); if (n.min % 10 !== 8 || n.s > 4) return;
  const key = n.h * 60 + n.min; if (key === last8) return; last8 = key;
  if (document.body.classList.contains('severe') && state.segId === 'alert') return;
  const b = $('#on8'); b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  setTimeout(() => { if (!state.paused){ state.firstShow = true; showSegment(buildRotation()[0]); } }, 1300);
}

/* ================= severe weather alarm ================= */
const SEVERE_RE = /Tornado (Warning|Emergency)|Severe Thunderstorm Warning|Flash Flood (Warning|Emergency)|Extreme Wind Warning|Hurricane Warning|Storm Surge Warning|Tsunami Warning|Blizzard Warning/;
// Alerts dangerous enough to take over the screen.
const severeAlerts = () => state.alerts.filter(a => SEVERE_RE.test(a.event || ''));
const seenAlerts = new Set(store.get('sw24.seenAlerts') || []);
// A fake tornado warning for testing the alert screen (?testalert in the address).
const testAlert = () => ({ id:'sw24-test', event:'Tornado Warning', severity:'Extreme', status:'Actual',
  headline:'TEST — this is only a test of the SkyWatch 24 warning display', areaDesc:`${state.loc.name} (TEST ONLY)`,
  description:'THIS IS A TEST. No warning is in effect. When a real tornado or severe thunderstorm warning is issued for your location, SkyWatch 24 sounds an alarm, jumps to this screen and turns the crawl red until the warning ends.',
  ends: new Date(Date.now() + 3600e3).toISOString() });
const Alarm = (() => {
  let ctx = null;
  const get = () => {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ctx = ctx || new AC(); if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  };
  // browsers only allow sound after the first click / key press, so get the audio ready then
  addEventListener('pointerdown', get, { once:true }); addEventListener('keydown', get, { once:true });
  function play(){
    const c = get(); if (!c) return 0;
    try{ Music.duck(true); }catch{}
    const t0 = c.currentTime + 0.05, g = c.createGain(); g.gain.value = 0; g.connect(c.destination);
    [853, 960].forEach(f => { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(t0); o.stop(t0 + 4); });
    for (let i = 0; i < 3; i++){ const a = t0 + i * 1.3; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(0.2, a + 0.03); g.gain.setValueAtTime(0.2, a + 0.95); g.gain.linearRampToValueAtTime(0, a + 1); }
    setTimeout(() => { try{ Music.duck(false); }catch{} }, 4200);
    return 4000;
  }
  return { play };
})();
// Switch into or out of severe-weather mode and sound the alarm for new warnings.
function checkSevere(){
  const sev = severeAlerts();
  if (!sev.length && document.body.classList.contains('severe')) document.body.classList.add('severe-was');
  document.body.classList.toggle('severe', sev.length > 0);
  if (state.wx) renderCrawl();
  const fresh = sev.filter(a => a.id && !seenAlerts.has(a.id));
  if (!fresh.length || !state.wx) return;
  fresh.forEach(a => seenAlerts.add(a.id));
  store.set('sw24.seenAlerts', [...seenAlerts].filter(id => id !== 'sw24-test').slice(-60));
  const ms = settings.alarm ? Alarm.play() : 0;
  setTimeout(() => { if (introDone && state.alerts.length) showSegment(SEGS.find(x => x.id === 'alert')); }, ms + 200);
}

/* ================= maps: radar, satellite, regional ================= */
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/';
// Add the dark-tinted base map (and optional labels) to a Leaflet map.
function addBase(m, labels = true){
  L.tileLayer(ESRI + 'World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
    maxZoom:12, className:'basemap', attribution:'Tiles © Esri — Esri, HERE, Garmin, © OpenStreetMap contributors',
  }).addTo(m);
  if (!labels) return;
  m.createPane('labels'); m.getPane('labels').style.zIndex = 650; m.getPane('labels').style.pointerEvents = 'none';
  L.tileLayer(ESRI + 'World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom:12, pane:'labels' }).addTo(m);
}

/* RainViewer only serves its "Universal Blue" palette. Repaint it the classic way:
   rain blues → greens (yellow/orange/red/pink stay), snow → white (light) to blue-violet (heavy).
   Snow pixels are the only ones with blue = 255 and green ≈ red + 64 (from comparing snow-on/snow-off tiles). */
const SNOW_STOPS = [[245, 248, 255], [150, 190, 255], [112, 72, 222]];
/* RainViewer's palette (scheme 2, snow on) has three kinds of colored pixels:
   - snow: pale cyan-white (b = 255, g = 255, r ≈ 190–210) whose STRENGTH is in the transparency, or for heavier snow
     the bluer g − r ≈ 50–72 shades;
   - rain: blues (b is the largest channel);
   - very light echoes (drizzle, flurries, mist): a see-through tan.
   We paint snow white → blue → violet, rain green → red, and the tan as the lightest shade of whichever is around it. */
const isSnowPx = (r, g, b) => b === 255 && ((g >= 235 && r >= 150 && r < g) || (g - r >= 50 && g - r <= 72));
// RainViewer paints very light echoes tan; spot those pixels.
const isTanPx = (r, g, b) => r >= g && g >= b && r - b >= 8;
// Repaint a RainViewer tile into the classic rain colors and the white-blue-violet snow scale.
function recolorRadar(d, size){
  // pass 1: a soft "how much snow is around here" map (box blur of the snow pixels, radius 6 px)
  const N = size * size, snow = new Float32Array(N), tmp = new Float32Array(N), R = Math.round(size / 36), W = 2 * R + 1;
  for (let p = 0, k = 0; p < N; p++, k += 4) if (d[k + 3] && isSnowPx(d[k], d[k + 1], d[k + 2])) snow[p] = 1;
  let any = false; for (let p = 0; p < N; p++) if (snow[p]){ any = true; break; }
  if (any){
    for (let y = 0; y < size; y++){ let acc = 0; const o = y * size;
      for (let x = -R; x < size; x++){ if (x + R < size) acc += snow[o + x + R]; if (x - R - 1 >= 0) acc -= snow[o + x - R - 1]; if (x >= 0) tmp[o + x] = acc / W; } }
    for (let x = 0; x < size; x++){ let acc = 0;
      for (let y = -R; y < size; y++){ if (y + R < size) acc += tmp[(y + R) * size + x]; if (y - R - 1 >= 0) acc -= tmp[(y - R - 1) * size + x]; if (y >= 0) snow[y * size + x] = Math.min(1, acc / W * 4); } }
  }
  const LS = snowAt(0), LR = [150, 238, 130];       // lightest snow / lightest rain
  for (let p = 0, k = 0; p < N; p++, k += 4){
    const a = d[k + 3]; if (!a) continue;
    const r = d[k], g = d[k + 1], b = d[k + 2];
    if (isSnowPx(r, g, b)){
      // pale family: light snow, strength in the alpha (kept white-to-light-blue); bluer family: heavier snow, strength in red
      const pale = g >= 235, t = pale ? Math.min(0.4, (a / 255) * 0.45) : Math.max(0.3, Math.min(1, (213 - r) / 192));
      const c = snowAt(t); d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2];
      d[k + 3] = pale ? Math.round(80 + a * 0.68) : 235;
    } else if (b > r && b >= g){
      d[k] = r * 0.5; d[k + 1] = Math.min(255, b * 1.02); d[k + 2] = g * 0.3; d[k + 3] = Math.max(a, 150);
    } else if (isTanPx(r, g, b)){
      const m = any ? snow[p] : 0;                   // blend light rain → light snow by how much snow is nearby
      d[k] = Math.round(LR[0] + (LS[0] - LR[0]) * m); d[k + 1] = Math.round(LR[1] + (LS[1] - LR[1]) * m); d[k + 2] = Math.round(LR[2] + (LS[2] - LR[2]) * m);
      d[k + 3] = Math.round(50 + a * 0.55);
    }
  }
}
// Color along the snow scale for t from 0 (light) to 1 (heavy).
function snowAt(t){
  const [a, b, u] = t < 0.5 ? [SNOW_STOPS[0], SNOW_STOPS[1], t * 2] : [SNOW_STOPS[1], SNOW_STOPS[2], (t - 0.5) * 2];
  return [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * u));
}
// Snow color for a RainViewer snow pixel, from its red channel (lighter red = lighter snow).
function snowColor(r){
  const t = Math.max(0, Math.min(1, (213 - r) / 192)); // r 213 = lightest snow, ~21 = heaviest
  const [a, b, u] = t < 0.5 ? [SNOW_STOPS[0], SNOW_STOPS[1], t * 2] : [SNOW_STOPS[1], SNOW_STOPS[2], (t - 0.5) * 2];
  return [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * u));
}
/* RainViewer allows each internet connection about 500 radar tiles a minute; over that it refuses them (the browser
   reports a CORS error). This keeps us well under the limit, waits instead of retrying when refused, and never
   lets retries snowball. Every tile request goes through rvGate(). */
const RV = { perMin: 400, sent: [], coolUntil: 0, errs: [], queue: [], timer: null, have: new Map() };   // have: tiles already downloaded (the browser keeps them)
// Send queued radar tile requests without passing the per-minute budget.
function rvPump(){
  clearTimeout(RV.timer); RV.timer = null;
  const now = Date.now();
  RV.sent = RV.sent.filter(t => now - t < 60e3);
  if (RV.coolUntil && now >= RV.coolUntil){ RV.coolUntil = 0; setTimeout(rvHealNow, 0); }   // pause ran out: fetch what failed
  while (RV.queue.length && now >= RV.coolUntil && RV.sent.length < RV.perMin){
    const job = RV.queue.shift();
    if (job.cancelled) continue;
    RV.sent.push(now); job.go();
  }
  if (RV.queue.length){
    const wait = now < RV.coolUntil ? RV.coolUntil - now : Math.max(250, 60e3 - (now - RV.sent[0]) + 50);
    RV.timer = setTimeout(rvPump, wait);
  }
  updateRadarBusy();
}
// Queue a radar tile request; tiles already in the browser cache skip the queue.
function rvGate(go, url){
  const job = { go, cancelled:false };
  if (url) RV.lastUrl = url;
  if (url && RV.have.has(url) && Date.now() - RV.have.get(url) < 30 * 60e3){ go(); return job; }   // served from the browser's cache: free
  RV.queue.push(job); rvPump(); return job;
}
// Count refused tiles; several at once means rate-limited, so pause radar downloads.
function rvFailed(){
  const now = Date.now();
  RV.errs = RV.errs.filter(t => now - t < 15e3); RV.errs.push(now);
  if (RV.errs.length >= 4 && now >= RV.coolUntil){        // several refusals at once: we've been rate-limited
    RV.coolUntil = now + 65e3; RV.errs = [];
    console.warn('Radar server is limiting requests — pausing radar downloads (checking again every 10 s)');
    clearTimeout(RV.probeTimer); RV.probeTimer = setTimeout(rvProbe, 10e3);
  }
}
/* while paused, try one square every 10 s; as soon as the server accepts it, carry on */
function rvProbe(){
  if (!rvCooling() || !RV.lastUrl) return;
  const img = new Image(); img.crossOrigin = 'anonymous';
  img.onload = () => { RV.coolUntil = 0; RV.errs = []; rvPump(); rvHealNow(); };
  img.onerror = () => { if (rvCooling()) RV.probeTimer = setTimeout(rvProbe, 10e3); else { rvPump(); rvHealNow(); } };
  img.src = RV.lastUrl + '?probe=' + Date.now();
}
/* re-download frames that came up incomplete */
function rvHealNow(){
  for (const set of [anim.sets.radar]) set.layers.forEach(l => { if (l._map && l._errors){ l._healing = false; l.redraw(); } });
}
// Are radar downloads paused after being rate-limited?
const rvCooling = () => Date.now() < RV.coolUntil;
// Show or hide the "Radar is busy" message.
function updateRadarBusy(){
  const m = $('#radarMsg'); if (!m || anim.mode !== 'radar' || state.segEl !== 'radar') return;
  const any = anim.sets.radar.layers.some(frameOK);
  if (!any && (rvCooling() || RV.queue.length > 40)){ m.textContent = 'Radar is busy — retrying shortly'; m.style.display = 'block'; }
  else if (m.textContent.startsWith('Radar is busy')) m.style.display = 'none';
}
const RetroRadar = L.GridLayer.extend({
  initialize(opts){ L.GridLayer.prototype.initialize.call(this, opts); this.on('tileunload', e => e.tile._cancel?.()); },
  createTile(coords, done){
    const size = this.getTileSize().x;
    const tile = document.createElement('canvas'); tile.width = tile.height = size;
    // with 512px squares the grid at map zoom Z lines up with RainViewer's zoom Z-1 (zoomOffset:-1);
    // GridLayer doesn't apply zoomOffset itself, so do it here
    const url = L.Util.template(this.options.url, { ...coords, z: coords.z + (this.options.zoomOffset || 0) });
    let attempt = 0, job = null;
    const img = new Image(); img.crossOrigin = 'anonymous';
    tile._cancel = () => { if (job) job.cancelled = true; };
    img.onload = () => {
      const ctx = tile.getContext('2d'); ctx.drawImage(img, 0, 0, size, size);
      try{
        const id = ctx.getImageData(0, 0, size, size), d = id.data;
        recolorRadar(d, size);
        ctx.putImageData(id, 0, 0);
      }catch{}
      RV.have.set(url, Date.now()); if (RV.have.size > 3000) RV.have.delete(RV.have.keys().next().value);
      done(null, tile);
    };
    img.onerror = () => {
      rvFailed();
      // one patient retry (after any cool-down), then give up and let the frame be skipped for now
      if (attempt++ < 1) setTimeout(() => { job = rvGate(() => { img.src = url + '?retry=1'; }); }, 3000 + Math.random() * 2000);
      else done(new Error('radar tile failed'), tile);
    };
    job = rvGate(() => { img.src = url; }, url);
    return tile;
  },
});

const SAT_LAYER = { 'GOES-East':'GOES-East_ABI_Band13_Clean_Infrared', 'GOES-West':'GOES-West_ABI_Band13_Clean_Infrared', 'Himawari':'Himawari_AHI_Band13_Clean_Infrared' };
// Which satellite covers this longitude (GOES-East, GOES-West, Himawari), or null.
function satSource(lon = state.loc.lon){
  if (lon >= -100 && lon < -20) return 'GOES-East';
  if (lon < -100) return 'GOES-West';
  if (lon >= 80) return 'Himawari';
  return null;
}

let map, homeMarker, warnLayer, natWarnLayer, map2, obsLayer, lightningLayer, tropLayer;
const anim = { mode:'radar', sets:{ radar:{ layers:[], times:[] }, sat:{ layers:[], times:[], key:null } }, idx:0, playing:true, hold:0, wait:0 };

// Polygon colors for warnings on the radar (tornado red, severe yellow, flood green, watches dashed).
function warnStyle(f){
  const e = f.properties.event || '';
  const color = /Tornado Warning/.test(e) ? '#ff2b2b' : /Severe Thunderstorm Warning/.test(e) ? '#ffd400'
    : /Flood/.test(e) ? '#33ff77' : /Watch/.test(e) ? '#ff8ad8' : '#ff8c1a';
  return { color, weight: /Watch/.test(e) ? 1.5 : 2.5, fillColor: color, fillOpacity: /Watch/.test(e) ? 0.06 : 0.15, dashArray: /Watch/.test(e) ? '6 5' : null };
}
// Create the radar map and the second map used by the regional and national screens.
function initMaps(){
  map = L.map('map', { zoomControl:false, zoomSnap:0.25 }).setView([state.loc.lat, state.loc.lon], 7);
  addBase(map);
  L.control.zoom({ position:'topright' }).addTo(map);
  homeMarker = L.marker([state.loc.lat, state.loc.lon], { interactive:false, icon: L.divIcon({ className:'', html:'<div class="loc-dot"></div>', iconSize:[14,14], iconAnchor:[7,7] }) }).addTo(map);
  natWarnLayer = L.geoJSON(null, { style: warnStyle, interactive:false }).addTo(map);
  warnLayer = L.geoJSON(null, { style: warnStyle, interactive:false }).addTo(map);
  // lightning: NOAA strike density (last 15 minutes), refreshed with the radar
  lightningLayer = L.tileLayer.wms('https://nowcoast.noaa.gov/geoserver/ows', {
    layers:'lightning_detection:ldn_lightning_strike_density', styles:'', format:'image/png', transparent:true, version:'1.3.0',
    className:'lightning', zIndex:7, maxZoom:12, attribution:'Lightning © NOAA nowCOAST' });
  tropLayer = L.layerGroup();
  // zoom / pan: keep only the frame on screen while moving, then bring the rest back a couple at a time
  map.on('movestart', () => { staggerToken++; detach(anim.sets[anim.mode], anim.idx); });
  map.on('moveend', () => setTimeout(() => stagger(anim.sets[anim.mode], anim.idx), 0));

  map2 = L.map('map2', { zoomControl:false, dragging:false, scrollWheelZoom:false, doubleClickZoom:false, boxZoom:false, keyboard:false, touchZoom:false, zoomSnap:0.25 })
    .setView([state.loc.lat, state.loc.lon], 6);
  addBase(map2, false); // our own city markers replace the map's labels
  obsLayer = L.layerGroup().addTo(map2);
}
// Draw local and national warning polygons on the radar.
function renderWarnings(){
  warnLayer.clearLayers(); natWarnLayer.clearLayers();
  state.alerts.filter(a => a.geometry).forEach(a => warnLayer.addData({ type:'Feature', geometry:a.geometry, properties:{ event:a.event } }));
  if (state.natWarnings) natWarnLayer.addData(state.natWarnings);
}
// Get the latest radar frame list and build one map layer per frame.
function loadRadar(){
  return run('radar', async () => {
    const j = await getJSON('https://api.rainviewer.com/public/weather-maps.json');
    const frames = [...(j.radar?.past || []), ...(j.radar?.nowcast || [])];
    if (!frames.length) throw new Error('no radar frames available');
    return { host: j.host, frames };
  }, ({ host, frames }) => {
    lightningLayer.setParams({ _t: Math.floor(Date.now() / 60e3) }, !lightningLayer._map);
    const set = anim.sets.radar, sig = frames.map(f => f.path).join();
    state.meta.radar = { at: frames.filter(f => f.time * 1000 <= Date.now()).at(-1)?.time * 1000 || Date.now() };
    if (set.sig === sig) return;              // nothing new since last time
    set.sig = sig;
    set.layers.forEach(l => map.removeLayer(l));
    set.times = frames.map(f => f.time * 1000);
    set.layers = frames.map(f => trackReady(new RetroRadar({
      url: `${host}${f.path}/512/{z}/{x}/{y}/${RADAR_COLOR}/1_1.png`,
      tileSize:512, zoomOffset:-1, minNativeZoom:1, maxNativeZoom:8, maxZoom:12,
      opacity:0, zIndex:5, attribution:'Radar © <a href="https://www.rainviewer.com/">RainViewer</a>',
    })));
    if (anim.mode === 'radar'){ anim.idx = set.layers.length - 1; syncScrub(); showFrame(anim.idx); stagger(set, anim.idx); }
  });
}
/* A frame is "ready" once all its tiles for the current view have loaded; the animation waits for that. */
function trackReady(layer){
  layer._ready = false; layer._errors = 0;
  return layer
    .on('loading', () => { layer._ready = false; layer._errors = 0; })
    .on('tileerror', () => { layer._errors++; })
    .on('load', () => {
      layer._ready = true;
      // some squares failed even after retries: skip this frame for now and quietly try it again later
      if (layer._errors && !layer._healing){
        layer._healing = true;
        const heal = () => {
          if (rvCooling() || RV.queue.length > 20) return setTimeout(heal, 15e3 + Math.random() * 10e3);
          layer._healing = false; if (layer._map) layer.redraw();
        };
        setTimeout(heal, 60e3 + Math.random() * 30e3);
      }
    });
}
// Is a radar/satellite frame on the map and fully loaded?
const frameOK = l => !!l && !!l._map && l._ready && !l._errors;

/* Load frames one or two at a time, the one on screen first. Asking for every frame at once
   (13 frames x every square) after each zoom or pan is what made frames come up empty. */
let staggerToken = 0;
// Resolve when a layer finishes loading, or after ms at most.
function whenLoaded(l, ms){
  return new Promise(res => {
    if (l._ready && !l._loading) return res();
    const t = setTimeout(done, ms);
    function done(){ clearTimeout(t); l.off('load', done); res(); }
    l.on('load', done);
  });
}
// Take every frame except one off the map (used while zooming, to load less).
function detach(set, keep){
  set.layers.forEach((l, k) => { if (k !== keep && l._map){ map.removeLayer(l); l._ready = false; } });
}
// Put frames back on the map two at a time, starting with the one on screen.
function stagger(set, first){
  const token = ++staggerToken;
  detach(set, first);
  const order = [first, ...[...set.layers.keys()].reverse()].filter((v, i, a) => v >= 0 && a.indexOf(v) === i);
  (async () => {
    for (let i = 0; i < order.length; i += 2){
      if (token !== staggerToken) return;
      const batch = order.slice(i, i + 2).map(k => set.layers[k]).filter(Boolean);
      batch.forEach(l => { if (!l._map) map.addLayer(l); });
      await Promise.all(batch.map(l => whenLoaded(l, 6000)));
    }
  })();
}
/* NASA's archive has gaps (some 10-minute images never get published), so probe which times really
   exist before animating — otherwise missing frames flash up as an empty map. */
const satUrl = (src, t) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${SAT_LAYER[src]}/default/${new Date(t).toISOString().slice(0, 19)}Z/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`;
// Tile coordinates covering the location at a zoom level (used to test if imagery exists).
function probeTile(z){
  const n = 2 ** z, lat = state.loc.lat * Math.PI / 180;
  const x = Math.floor((state.loc.lon + 180) / 360 * n);
  const y = Math.floor((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2 * n);
  return { z, x: Math.min(n - 1, Math.max(0, x)), y: Math.min(n - 1, Math.max(0, y)) };
}
// Build the satellite loop: find which recent frames exist, keep up to 8 spaced 20+ minutes apart.
async function ensureSat(){
  const src = satSource(), set = anim.sets.sat;
  const key = src + '|' + locKey() + '|' + Math.floor(Date.now() / 600e3);
  if (set.key === key || set.building === key) return;
  set.building = key;
  if (!set.layers.length) satMsg('Loading satellite…');
  let picks = [];
  if (src){
    const newest = Math.floor((Date.now() - 20 * 60e3) / 600e3) * 600e3;
    const cands = [...Array(18)].map((_, i) => newest - i * 10 * 60e3);        // last 3 hours, newest first
    const p = probeTile(3);
    const ok = await Promise.all(cands.map(t =>
      fetch(L.Util.template(satUrl(src, t), p), { method:'HEAD' }).then(r => r.ok, () => false)));
    for (const t of cands.filter((_, i) => ok[i])){                           // up to 8 frames, ≥20 min apart
      if (!picks.length || picks.at(-1) - t >= 20 * 60e3) picks.push(t);
      if (picks.length === 8) break;
    }
    picks.reverse();
  }
  if (set.building !== key) return;          // a newer request took over
  set.building = null; set.key = key;
  set.layers.forEach(l => map.removeLayer(l));
  set.times = picks;
  set.layers = picks.map(t => trackReady(L.tileLayer(satUrl(src, t),
    { opacity:0, maxNativeZoom:6, maxZoom:12, zIndex:4, className:'sat-tiles', attribution:'Satellite: NASA GIBS' })));
  if (anim.mode === 'sat'){
    anim.idx = set.layers.length - 1; anim.hold = 0; syncScrub(); showFrame(anim.idx); stagger(set, anim.idx);
    satMsg(set.layers.length ? null : 'Satellite imagery unavailable');
  }
}
// Show a message over the satellite map, or hide it with null.
function satMsg(text){
  const m = $('#radarMsg');
  if (!text){ m.style.display = 'none'; return; }
  if (anim.mode === 'sat'){ m.textContent = text; m.style.display = 'block'; }
}
// Switch the radar screen between radar and satellite, and position the map.
function setMapMode(mode, position){
  anim.mode = mode;
  document.body.classList.toggle('map-sat', mode === 'sat');
  $('#legName').textContent = mode === 'sat' ? 'CLOUDS' : 'RAIN';
  $('#legLo').textContent = mode === 'sat' ? 'LOW' : 'LIGHT';
  $('#legHi').textContent = mode === 'sat' ? 'HIGH' : 'HEAVY';
  if (mode === 'sat') ensureSat();
  map.invalidateSize();
  position();
  const other = anim.sets[mode === 'sat' ? 'radar' : 'sat'];
  other.layers.forEach(l => l.setOpacity(0));
  detach(other, -1);
  [warnLayer, natWarnLayer].forEach(l => mode === 'radar' ? map.addLayer(l) : map.removeLayer(l));
  const bolt = mode === 'radar' && settings.lightning;
  bolt ? map.addLayer(lightningLayer) : map.removeLayer(lightningLayer);
  document.body.classList.toggle('no-bolt', !bolt);
  map.removeLayer(tropLayer); document.body.classList.remove('map-trop');
  const set = anim.sets[mode];
  anim.idx = set.layers.length - 1; anim.hold = 0;
  syncScrub(); showFrame(anim.idx); stagger(set, anim.idx);
  if (mode === 'radar' || set.layers.length){
    $('#radarMsg').textContent = 'Imagery unavailable';
    $('#radarMsg').style.display = set.layers.length ? 'none' : 'block';
  }
}
// Match the radar slider to the number of frames.
function syncScrub(){ const s = $('#radarScrub'); s.max = Math.max(0, anim.sets[anim.mode].layers.length - 1); s.value = anim.idx; }
// Make frame i the visible one.
function showFrame(i){
  const set = anim.sets[anim.mode];
  if (set.layers[i] && !set.layers[i]._map) map.addLayer(set.layers[i]);
  set.layers.forEach((l, k) => l.setOpacity(k === i ? (anim.mode === 'sat' ? 0.85 : 0.8) : 0));
  $('#radarScrub').value = i;
  const t = set.times[i]; if (!t) return;
  const label = new Date(t).toLocaleTimeString('en-US', { hour:'numeric', minute:'2-digit', ...tzOpt() });
  const kind = anim.mode === 'sat' ? 'SATELLITE' : (t > Date.now() + 60000 ? 'FUTURECAST' : 'RADAR');
  $('#radarTime').innerHTML = `<small>${kind}</small>${label}`;
}
// Advance the radar loop, pausing on the newest frame and skipping frames still loading.
function stepAnim(){
  if (!anim.playing || state.segEl !== 'radar') return;
  const layers = anim.sets[anim.mode].layers, n = layers.length; if (!n) return;
  if (anim.idx === n - 1 && anim.hold++ < 3) return;
  // never flip to a frame whose tiles are still loading (it would show only part of the map):
  // skip ahead to the next fully loaded frame, or keep the current one until something is ready
  let next = (anim.idx + 1) % n, tries = 0;
  while (!frameOK(layers[next]) && ++tries < n) next = (next + 1) % n;
  if (!frameOK(layers[next]) || next === anim.idx) return;
  anim.hold = 0; anim.idx = next; showFrame(next);
}
// Play or pause the radar loop.
function setPlaying(p){ anim.playing = p; $('#radarPlay').textContent = p ? '❚❚' : '▶'; $('#radarPlay').setAttribute('aria-label', p ? 'Pause animation' : 'Play animation'); }
$('#radarPlay').onclick = () => setPlaying(!anim.playing);
$('#radarScrub').oninput = e => { setPlaying(false); anim.idx = +e.target.value; showFrame(anim.idx); };

// Regional cities plus your location, for the regional observations map.
function obsPoints(){
  const c = state.wx.current;
  return [
    ...(state.regional || []).map(r => ({ name:r.name, lat:r.lat, lon:r.lon, t:r.cur.temperature_2m, code:r.cur.weather_code, day:r.cur.is_day })),
    { name: state.loc.name.split(',')[0], lat:state.loc.lat, lon:state.loc.lon, t:c.temperature_2m, code:c.weather_code, day:c.is_day, home:true },
  ];
}
// Draw temperature and condition markers on the regional map.
function renderRegional(){
  obsLayer.clearLayers();
  if (!state.regional) return;
  obsPoints().forEach(p => L.marker([p.lat, p.lon], { interactive:false, icon: L.divIcon({ className:'', iconSize:[0,0],
    html:`<div class="obs${p.home ? ' home' : ''}"><div class="oi icon-wrap">${icon(p.code, p.day)}</div><div class="ot">${T(p.t)}</div><div class="on">${esc(p.name)}</div></div>` }) }).addTo(obsLayer));
}
// Zoom the regional map to fit its cities.
function positionRegional(){
  map2.invalidateSize();
  const pts = obsPoints().map(p => [p.lat, p.lon]);
  const pad = map2.getSize().x * 0.09;
  map2.fitBounds(L.latLngBounds(pts), { paddingTopLeft:[pad, pad * 0.9], paddingBottomRight:[pad, pad * 0.6], animate:false });
}
// Center the radar on the location.
const localView = () => map.setView([state.loc.lat, state.loc.lon], 7, { animate:false });
// Show the whole country (or a wide area outside the U.S.) on the radar.
function nationalView(){
  if (inLower48()) map.fitBounds([[24.5, -124.5], [49.2, -67]], { animate:false });
  else map.setView([state.loc.lat, state.loc.lon], 4.5, { animate:false });
}
/* ---- tropical: storm cone, track and forecast points ---- */
const TROP_TYPE = { HU:'Hurricane', MH:'Hurricane', TY:'Typhoon', STY:'Super Typhoon', TS:'Tropical Storm', TD:'Tropical Depression',
  STS:'Subtropical Storm', SS:'Subtropical Storm', SD:'Subtropical Depression', PTC:'Potential Tropical Cyclone', PC:'Post-Tropical Cyclone' };
// Saffir-Simpson category from wind speed in knots (0 = not a hurricane).
const stormCat = kt => kt >= 137 ? 5 : kt >= 113 ? 4 : kt >= 96 ? 3 : kt >= 83 ? 2 : kt >= 64 ? 1 : 0;
// "HAYWARD RANGER STA" -> "Hayward Ranger Sta".
const titleCase = t => String(t || '').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
// Knots -> mph or km/h text.
const ktWind = kt => imp() ? `${R(kt * 1.15078)} mph` : `${R(kt * 1.852)} km/h`;
// "Hurricane Milton", "Tropical Storm Ana", etc.
function stormTitle(st){
  const t = TROP_TYPE[String(st.type).toUpperCase()] || (stormCat(st.wind) ? 'Hurricane' : st.wind >= 34 ? 'Tropical Storm' : 'Tropical Depression');
  return `${t} ${titleCase(st.name)}`;
}
// One line about a storm: category, winds, movement.
function stormLine(st){
  const cat = stormCat(st.wind), dir = isFinite(+st.dir) && st.spd ? `moving ${compass(+st.dir)} at ${ktWind(st.spd)}` : '';
  return [cat ? `Category ${cat}` : '', `winds ${ktWind(st.wind)}`, dir].filter(Boolean).join(', ');
}
// Storms to show: all of them in the U.S., otherwise only those within 4,000 km.
function tropShown(){
  const list = state.tropical || [];
  return inUS() ? list : list.filter(st => km(state.loc.lat, state.loc.lon, st.lat, st.lon) < 4000);
}
const PT_COLOR = { M:'#ff3ba8', H:'#ff3b30', S:'#ffd400', D:'#5cc8ff' };
// Hurricane symbol in the given color.
const HURR_SVG = (fill) => `<svg viewBox="-12 -12 24 24"><g fill="none" stroke="#000" stroke-width="4.2" stroke-linecap="round"><path d="M-2.5 -3.2C-2 -9 3 -11 8.5 -10"/><path d="M2.5 3.2C2 9 -3 11 -8.5 10"/></g>
  <g fill="none" stroke="${fill}" stroke-width="2.4" stroke-linecap="round"><path d="M-2.5 -3.2C-2 -9 3 -11 8.5 -10"/><path d="M2.5 3.2C2 9 -3 11 -8.5 10"/></g>
  <circle r="4.6" fill="${fill}" stroke="#000" stroke-width="1.4"/><circle r="1.7" fill="#000"/></svg>`;
// Draw storm cones, tracks and forecast points, and the info box.
function renderTropical(){
  if (!tropLayer) return;
  tropLayer.clearLayers();
  const list = tropShown();
  drawOutlook(tropLayer);
  $('#tropInfo').innerHTML = list.slice(0, 3).map(st => `<div class="ts"><div class="tn">${esc(stormTitle(st))}</div>
    <div>${esc(stormLine(st).replace(/^(Category \d), /, '$1 · '))}</div>${st.mslp ? `<div class="tm">Pressure ${st.mslp} mb</div>` : ''}</div>`).join('') + outlookInfo();
  list.forEach(st => {
    st.cone.forEach(f => L.geoJSON(f, { interactive:false, style:{ color:'#ffffff', weight:2, dashArray:'6 5', fillColor:'#ffffff', fillOpacity:0.16 } }).addTo(tropLayer));
    st.track.forEach(f => { L.geoJSON(f, { interactive:false, style:{ color:'#000', weight:5, opacity:0.55 } }).addTo(tropLayer);
                            L.geoJSON(f, { interactive:false, style:{ color:'#ffd83d', weight:2.5 } }).addTo(tropLayer); });
    st.points.forEach((f, i) => {
      const pr = f.properties, [lon, lat] = f.geometry.coordinates, dv = String(pr.dvlbl || '').toUpperCase();
      const html = i === 0
        ? `<div class="tcur">${HURR_SVG(PT_COLOR[dv] || (stormCat(st.wind) ? '#ff3b30' : '#ffd400'))}<span class="tname">${esc(titleCase(st.name))}</span></div>`
        : `<div class="tpt" style="background:${PT_COLOR[dv] || '#cccccc'}">${esc(dv || '•')}<span class="tpt-lbl">${esc(pr.datelbl || '')}</span></div>`;
      L.marker([lat, lon], { interactive:false, zIndexOffset: i === 0 ? 1000 : 0, icon: L.divIcon({ className:'', iconSize:[0, 0], html }) }).addTo(tropLayer);
    });
  });
}
// Zoom the map to fit the storms (or the outlook areas).
function tropView(){
  const list = tropShown(), extra = outlookFeatures();
  if (!list.length && !extra.length){ nationalView(); return; }
  const b = L.latLngBounds([]);
  [...list.flatMap(st => [...st.points, ...st.cone]), ...extra].forEach(f => { try{ b.extend(L.geoJSON(f).getBounds()); }catch{} });
  if (!b.isValid()){ nationalView(); return; }
  map.fitBounds(b, { padding:[40, 40], maxZoom:6, animate:false });
}
// Zoom the satellite map: the whole U.S. in the lower 48, a regional view elsewhere.
function satView(){
  if (inLower48()) map.fitBounds([[22, -120], [50, -68]], { animate:false });
  else map.setView([state.loc.lat, state.loc.lon], 5, { animate:false });
}

/* ================= data age ================= */
const SEG_SRC = { current:'weather', localfc:'weather', hourly:'weather', graph:'weather', extended:'weather', almanac:'weather',
  alert:'alerts', regional:'regional', travel:'travel', airq:'aq', marine:'marine', radar:'radar', national:'radar',
  weekend:'weather', tropical:'tropical', daypart:'weather', comfort:'weather', activities:'weather', sky:'weather',
  natmap:'natmap', wind:'wind', aurora:'aurora', quakes:'quakes', snowmap:'weather', spc:'spc', drive:'weather', tenday:'weather', cpc:'cpc', fcheck:'fcheck', winter:'weather',
  story:'weather', favs:'favs', rivers:'rivers', smoke:'aq', frost:'frost', holiday:'airports' };
// "Updated 3:45 PM" text for the subtitle.
function fmtStamp(ts){
  const o = { hour:'numeric', minute:'2-digit', ...tzOpt() };
  if (Date.now() - ts > 20 * 3600e3) o.weekday = 'short';
  return new Date(ts).toLocaleTimeString('en-US', o);
}
/* Only shown when data is older than it should be, or is a saved copy after a failed update. */
function ageStamp(id){
  const name = SEG_SRC[id], m = name && state.meta[name];
  if (!m?.at) return '';
  if (!m.stale && Date.now() - m.at < SOURCES[name].staleAfter) return '';
  return ` <span class="stamp">⚠ as of ${esc(fmtStamp(m.at))}</span>`;
}
// Set the subtitle under the screen title (with an offline/stale notice when needed).
function updateSub(){
  const s = SEGS.find(x => x.id === state.segId);
  $('#segSub').innerHTML = esc((s && val(s.sub)) || state.loc.name) + (s ? ageStamp(s.id) : '');
}

/* ================= status panel (press D) ================= */
function ago(ts){
  const m = Math.round((Date.now() - ts) / 60e3);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`;
}
// "in 5 min" style countdown for the status panel.
function until(ts){ const m = Math.ceil((ts - Date.now()) / 60e3); return m <= 0 ? 'now' : `in ${m} min`; }
// System status panel: every data source, when it last updated, and any errors.
function renderDiag(){
  const el = $('#diag'); if (!el || el.hidden) return;
  const us = inUS();
  const rows = Object.entries(SOURCES).map(([name, src]) => {
    const h = health[name];
    let status, cls;
    if (src.us && !us){ status = 'Not used here'; cls = 'na'; }
    else if (!h){ status = 'Waiting'; cls = 'na'; }
    else if (h.busy === locSeq && !h.at){ status = 'Loading…'; cls = 'na'; }
    else if (h.ok){ status = 'OK'; cls = 'ok'; }
    else if (h.stale){ status = 'Saved copy'; cls = 'warn'; }
    else { status = 'Failing'; cls = 'bad'; }
    const next = !h || (src.us && !us) ? '' : h.ok ? `refresh ${until(h.at + src.every)}` : h.nextTry ? `retry ${until(h.nextTry)}` : '';
    return `<tr><td>${esc(src.label)}</td><td class="${cls}">${status}${h?.fails > 1 ? ` (${h.fails}×)` : ''}</td>
      <td>${h?.at ? ago(h.at) : '—'}</td><td>${next}</td><td class="err">${h && !h.ok && h.err ? esc(h.err) : ''}</td></tr>`;
  }).join('');
  el.querySelector('.diag-body').innerHTML = `
    <table><thead><tr><th>Source</th><th>Status</th><th>Last update</th><th>Next</th><th>Last error</th></tr></thead><tbody>${rows}</tbody></table>
    <p>${esc(state.loc.name)} (${state.loc.lat.toFixed(3)}, ${state.loc.lon.toFixed(3)}) · ${imp() ? 'Imperial' : 'Metric'} ·
      ${navigator.onLine ? 'Online' : '<b class="bad">Offline</b>'} · ${buildRotation().length} segments in rotation</p>`;
}
// Open or close the status panel (D key).
function toggleDiag(){
  const el = $('#diag'); el.hidden = !el.hidden; renderDiag();
}
setInterval(() => { renderDiag(); if (state.wx) updateSub(); }, 5000);

/* ================= segments ================= */
const SEGS = [
  { id:'current', el:'current', title:'Current Conditions', dur:12000,
    speak(){ const c = state.wx.current; let story = ''; try{ story = ' ' + storyline(); }catch{}
      return `Currently at ${placeShort()}, it's ${R(c.temperature_2m)} degrees and ${cond(c.weather_code).toLowerCase()}. ` +
      (c.wind_speed_10m < 1 ? 'Winds are calm.' : `Winds out of the ${COMPASS_WORDS[compass(c.wind_direction_10m)]} at ${R(c.wind_speed_10m)} ${imp() ? 'miles per hour' : 'kilometers per hour'}.`) + story; } },
  { id:'alert', el:'alert', title:'Weather Alert', fixed:true, avail:() => state.alerts.length > 0,
    dur:() => Math.min(state.alerts.length, 3) * 10000,
    show:() => pager(Math.min(state.alerts.length, 3), 10000, renderAlert),
    speak(){ const a = state.alerts[0]; return `Attention. A ${a.event} is in effect for your area. ${a.headline || ''}`; } },
  { id:'nowcast', el:'nowcast', title:'Next Few Hours', sub:'Rain & snow, 15 minutes at a time', dur:11000, avail:() => nowcastAvail(), show(){ renderNowcast(); }, speak:() => nowcastSpeak() },
  { id:'story', el:'story', title:'The Weather Story', dur:10000, show(){ renderStory(); },
    speak(){ const s = weatherStory(); return `The weather story. ${s.head.toLowerCase().replace(/^./, c => c.toUpperCase())}. ${s.sub}.`; } },
  { id:'daypart', el:'daypart', title:"Today's Forecast", dur:12000, show(){ renderDayparts(); },
    speak(){ return dayparts().map(p => `${p.name}, ${cond(p.code).toLowerCase()}, around ${R(p.temp)}.`).join(' '); } },
  { id:'drive', el:'drive', title:'Drive Time Forecast', sub:'Morning & evening commutes', dur:13000, show(){ renderDrive(); }, speak:() => driveSpeak() },
  { id:'localfc', el:'localfc', title:'Local Forecast', dur:() => localFcPages().length * 7500,
    show:() => pager(localFcPages().length, 7500, renderLocalFc),
    speak(){ const p = localFcPages()[0]; return `Here's your local forecast. ${p.name}: ${p.text}`; } },
  { id:'radar', el:'radar', title:'Local Radar', dur:22000, show:() => { setMapMode('radar', localView); }, prepare:() => { map.invalidateSize(); localView(); },
    speak:() => "Let's take a look at your local radar." },
  { id:'rivers', el:'rivers', title:'River Levels', sub:() => `Nearest river gauges · ${state.loc.name}`, dur:13000, avail:() => !!state.rivers?.length, show(){ renderRivers(); },
    speak(){ const w = riverWorst(), r = state.rivers[0]; return w >= 2 ? 'River flooding is occurring or forecast near you. Avoid flooded roads.' : w === 1 ? 'Some rivers nearby are running high, near flood stage.' : `River levels near you are normal. The ${riverName(r.name)} is at ${r.stage.toFixed(1)} feet.`; } },
  { id:'favs', el:'favs', title:'Your Places', sub:'Saved locations right now', dur:12000, avail:() => (state.favData?.length || 0) >= 2, show(){ renderFavs(); },
    speak(){ return 'Around your saved places: ' + state.favData.slice(0, 4).map(p => `${p.name.split(',')[0]}, ${R(p.t)}`).join('; ') + '.'; } },
  { id:'regional', el:'regional', title:'Regional Observations', dur:13000, avail:() => !!state.regional, show:() => { setMap2('obs'); positionRegional(); },
    speak(){ return 'Around the region right now: ' + (state.regional || []).slice(0, 4).map(r => `${r.name}, ${R(r.cur.temperature_2m)}`).join('; ') + '.'; } },
  { id:'wind', el:'regional', title:'Wind Flow', sub:() => `Current winds · ${state.loc.name}`, dur:15000, avail:() => !!state.wind, show:() => showWind(),
    speak(){ const c = state.wx.current; return c.wind_speed_10m < 1 ? 'Winds are calm right now.' : `Here's the wind flow across the region. Winds near you are out of the ${COMPASS_WORDS[compass(c.wind_direction_10m)]} at ${R(c.wind_speed_10m)} ${imp() ? 'miles per hour' : 'kilometers per hour'}.`; } },
  { id:'hourly', el:'hourly', title:'Hourly Forecast', dur:12000,
    speak(){ const h = state.wx.hourly, s = currentHourIndex(); return `Over the next few hours, temperatures go from ${R(h.temperature_2m[s])} to ${R(h.temperature_2m[s + 6])} degrees by ${hourLabel(h.time[s + 6]).replace('MID', 'midnight').replace('NOON', 'noon')}.`; } },
  { id:'graph', el:'graph', title:'48-Hour Outlook', dur:12000, show(){ renderGraph(); },
    speak(){ const h = state.wx.hourly, s = currentHourIndex(), t = h.temperature_2m.slice(s, s + 48); return `Looking ahead 48 hours, temperatures range from ${R(Math.min(...t))} to ${R(Math.max(...t))} degrees.`; } },
  { id:'extended', el:'extended', title:'Extended Forecast', dur:13000,
    speak(){ const d = state.wx.daily; return 'Your extended forecast. ' + [1, 2, 3].map(i => `${dayName(d.time[i], true)}, ${cond(d.weather_code[i]).toLowerCase()}, with a high of ${R(d.temperature_2m_max[i])}.`).join(' '); } },
  { id:'winter', el:'winter', title:'Winter Weather Center', sub:() => `Next 3 days · ${state.loc.name}`, dur:15000, avail:() => winterAvail(),
    show(){ renderWinter(); }, speak:() => winterSpeak() },
  { id:'snowfc', el:'regional', title:'Snowfall Forecast', sub:() => `Next 3 days · ${state.loc.name}`, dur:16000, avail:() => snowFcAvail(), show:() => showSnowFc(), speak:() => snowFcSpeak() },
  { id:'wssi', el:'regional', title:'Winter Storm Severity', sub:'Expected impacts · NOAA WPC', dur:15000, avail:() => wssiAvail(), show:() => showWssi(), speak:() => wssiSpeak() },
  { id:'lsr', el:'regional', title:'Storm Reports', sub:'Past 48 hours · National Weather Service', dur:16000, avail:() => lsrAvail(), show:() => showLsr(), speak:() => lsrSpeak() },
  { id:'tenday', el:'tenday', title:'10-Day Forecast', dur:15000, avail:() => !!state.wx && state.wx.daily.time.length >= 10, show(){ renderTenDay(); },
    speak(){ const d = state.wx.daily; return `Here's your 10-day outlook. ${tenDayTrend()} Highs range from ${R(Math.min(...d.temperature_2m_max.slice(0, 10)))} to ${R(Math.max(...d.temperature_2m_max.slice(0, 10)))} degrees.`; } },
  { id:'cpc', el:'regional', title:'8–14 Day Outlook', sub:() => `${cpcKind === 'temp' ? 'Temperature' : 'Precipitation'} · ${cpcRange()} · NOAA CPC`,
    dur:19000, avail:() => cpcAvail(), show:() => showCpc(), speak:() => cpcSpeak() },
  { id:'comfort', el:'comfort', title:'Comfort Outlook', sub:'Feels-like temperatures', dur:12000, avail:() => comfortAvail(), show(){ renderComfort(); },
    speak(){ const d = state.wx.daily, f = comfortDays().filter(x => x.flags.length).slice(0, 2);
      return 'Your comfort outlook. ' + f.map(x => `${x.i === 0 ? 'Today' : dayName(d.time[x.i], true)}: ${x.flags.map(z => z[0].toLowerCase()).join(' and ')}, with a feels-like low of ${R(x.fl)}.`).join(' '); } },
  { id:'weekend', el:'weekend', title:'Your Weekend', dur:12000, avail:() => !!(state.wx && weekendDays()), show(){ renderWeekend(); },
    speak(){ const d = state.wx.daily, w = weekendDays();
      return 'Your weekend outlook. ' + weekendVerdict(w).replace(/<[^>]+>/g, '') + ' ' + w.map(i => `${dayName(d.time[i], true)}, ${cond(d.weather_code[i]).toLowerCase()}, high ${R(d.temperature_2m_max[i])}.`).join(' '); } },
  { id:'natmap', el:'regional', title:'National Forecast', sub:"Today's highs and lows", dur:14000, avail:() => !!state.natmap && inLower48(),
    show:() => { setMap2('nat'); positionNatMap(); return explore(renderNatMap); },
    speak(){ const n = state.natmap || [], hot = n.reduce((a, b) => b.hi > a.hi ? b : a, n[0]), cold = n.reduce((a, b) => b.lo < a.lo ? b : a, n[0]);
      return `Across the nation today, the warm spot is ${hot.name} at ${R(hot.hi)}, while ${cold.name} drops to ${R(cold.lo)}.`; } },
  { id:'tchange', el:'regional', title:'24-Hour Temp Change', sub:'Compared with this time yesterday', dur:13000, avail:() => tchangeAvail(), show:() => showTchange(), speak:() => tchangeSpeak() },
  { id:'spc', el:'regional', title:'Severe Storm Outlook', sub:() => `Day ${spcShowing + 1} · ${spcDayName(spcShowing)} · NOAA Storm Prediction Center`,
    dur:20500, avail:() => spcAvail(), show:() => showSpc(), speak:() => spcSpeak() },
  { id:'smoke', el:'regional', title:'Wildfire Smoke', sub:'Near-surface smoke forecast · NOAA', dur:13000, avail:() => smokeAvail(), show:() => showSmoke(),
    speak:() => `Smoke from wildfires is affecting air quality, with fine particles near ${R(state.aq.pm2_5)} micrograms. Sensitive groups should limit time outdoors.` },
  { id:'drought', el:'drought', title:'Drought Monitor', sub:'U.S. Drought Monitor · this week', dur:11000, avail:() => inLower48(), show(){ renderDrought(); },
    speak:() => "Here's this week's U.S. Drought Monitor." },
  { id:'snowmap', el:'regional', title:'National Snow Depth', sub:'NOAA snow analysis', dur:14000, avail:() => inLower48() && snowSeason(),
    show:() => showSnowMap(), prepare:() => warmSnow(), speak:() => "Here's a look at the snow on the ground across the nation, from NOAA's latest snow analysis." },
  { id:'seasnow', el:'seasnow', title:'Season Snowfall', sub:() => state.snowClim ? `${state.snowClim.season}–${String(state.snowClim.season + 1).slice(2)} season so far` : '', dur:12000, avail:() => seasonSnowAvail(), show(){ renderSeasonSnow(); }, speak:() => seasonSnowSpeak() },
  { id:'xmas', el:'xmas', title:'White Christmas Watch', sub:() => `${25 - locNow().d} day${25 - locNow().d === 1 ? '' : 's'} until Christmas`, dur:12000, avail:() => xmasAvail(), show(){ renderXmas(); }, speak:() => xmasSpeak() },
  { id:'national', el:'radar', title:() => inLower48() ? 'National Radar' : 'Wide Area Radar', sub:() => inLower48() ? 'United States' : null,
    dur:20000, show:() => { setMapMode('radar', nationalView); }, prepare:() => { map.invalidateSize(); nationalView(); }, speak:() => "Now, a look at radar across the nation." },
  { id:'satellite', el:'radar', title:'Satellite', dur:18000, avail:() => !!satSource(), sub:() => inLower48() ? 'Infrared — North America' : null,
    show:() => { setMapMode('sat', satView); }, prepare:() => { ensureSat(); map.invalidateSize(); satView(); },
    speak:() => 'And here is the view from satellite.' },
  { id:'tropical', el:'radar', title:() => tropShown().length ? 'Tropical Update' : 'Tropical Outlook',
    sub:() => tropShown().length ? tropShown().slice(0, 2).map(stormTitle).join(' · ') : `${outlookCount()} area${outlookCount() > 1 ? 's' : ''} to watch`, dur:20000,
    avail:() => tropShown().length > 0 || outlookCount() > 0,
    show:() => { setMapMode('radar', tropView); renderTropical(); map.addLayer(tropLayer); document.body.classList.add('map-trop'); },
    prepare:() => { map.invalidateSize(); tropView(); },
    speak(){ const st = tropShown()[0], cat = st && stormCat(st.wind);
      if (!st){ const it = outlookItems(), n = it.length, best = it[0];
        return `Now, your tropical outlook. The National Hurricane Center is watching ${n === 1 ? 'one area' : n + ' areas'} for possible development. ` +
          (best?.p7 != null ? `The best chance of a tropical storm forming is ${best.p7} percent over the next seven days.` : ''); }
      return `Now, your tropical update. ${stormTitle(st)}${cat ? `, a category ${cat} storm,` : ''} has maximum sustained winds of ${ktWind(st.wind)}` +
        (isFinite(+st.dir) && st.spd ? `, and is moving ${COMPASS_WORDS[compass(+st.dir)]} at ${ktWind(st.spd)}.` : '.'); } },
  { id:'holiday', el:'airports', title:() => `${holidayTrip() || 'Holiday'} Travel`, sub:'Weather at major airports', dur:18000, avail:() => !!holidayTrip() && !!state.airports,
    show(){ renderAirports(); return scrollList('#airports', 18000); },
    speak(){ const bad = state.airports.filter(a => delayRisk(a)[0] !== 'On time'); return `Your ${holidayTrip()} travel forecast. ` + (bad.length ? `Weather could slow flights at ${bad.slice(0, 3).map(a => a.city).join(', ')}.` : 'Weather looks good at major airports.'); } },
  { id:'travel', el:'travel', title:() => state.travel ? `Travel Forecast — ${dayName(state.travel.day, true)}` : 'Travel Forecast',
    sub:() => inUS() ? 'Major U.S. cities' : 'World cities', dur:22000, avail:() => !!state.travel, show:() => scrollTravel(22000),
    speak(){ const r = state.travel.rows.slice(0, 3); return `Your travel forecast for ${dayName(state.travel.day, true)}. ` + r.map(x => `${x.name}, ${cond(x.code).toLowerCase()}, high ${R(x.hi)}.`).join(' '); } },
  { id:'activities', el:'activities', title:'Outdoor Outlook', sub:() => state.wx && activityDay() ? 'Tomorrow · activity ratings' : 'Today · activity ratings', dur:12000, show(){ renderActivities(); },
    speak(){ const a = activities(), good = a.list.filter(x => x[1] === 'Good').map(x => x[0].toLowerCase());
      return `Your outdoor outlook for ${a.day ? 'tomorrow' : 'today'}. ` + (good.length ? `Good conditions for ${good.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : 'A tougher day for outdoor plans.'); } },
  { id:'airq', el:'airq', title:'Air Quality', dur:11000, avail:() => !!state.aq,
    speak(){ return `Air quality today is ${aqiCat(state.aq.us_aqi)[1].toLowerCase()}, with an index of ${R(state.aq.us_aqi)}.`; } },
  { id:'marine', el:'marine', title:'Marine Forecast', dur:11000, avail:() => !!state.marine,
    speak(){ const c = state.marine.current; return `Waves near ${c.wave_height.toFixed(1)} ${imp() ? 'feet' : 'meters'}` + (c.sea_surface_temperature != null ? `, with water temperatures around ${R(c.sea_surface_temperature)} degrees.` : '.'); } },
  { id:'sky', el:'sky', title:"Tonight's Sky", dur:13000, show(){ renderSky(); },
    speak(){ const r = skyReport(); return `Tonight's sky. ` + (r.planets.length ? r.planets.slice(0, 2).map(x => `Look for ${x.p} ${x.where.toLowerCase()} ${x.when === 'Evening' ? 'after sunset' : 'before dawn'}.`).join(' ') : '') + ` The moon is ${r.illum} percent illuminated.`; } },
  { id:'aurora', el:'aurora', title:'Aurora Watch', sub:'Northern lights outlook', dur:12000, avail:() => auroraAvail(), show(){ renderAurora(); },
    speak(){ const a = auroraNow(); return `Aurora watch. There's a ${a.chance} percent chance of seeing the northern lights tonight. Look ${state.loc.lat > 0 ? 'north' : 'south'}, away from city lights.`; } },
  { id:'quakes', el:'quakes', title:'Earthquake Report', sub:'Past 24 hours', dur:13000, avail:() => quakesAvail(), show(){ renderQuakes(); },
    speak(){ const { near, world } = quakeLists(); const top = near[0] || world[0]; return top ? `In the earthquake report, a magnitude ${top.mag.toFixed(1)} quake struck ${top.place.replace(/^\d+ ?km [NSEW]+ of /, 'near ')}.` : ''; } },
  { id:'fcheck', el:'fcheck', title:'How Did We Do?', sub:() => state.fcheck ? `Yesterday's forecast vs. what happened · ${dayName(state.fcheck.date, true)}` : '',
    dur:12000, avail:() => !!state.fcheck, show(){ renderFcheck(); }, speak:() => fcheckSpeak() },
  { id:'recap', el:'recap', title:'The Week in Review', sub:'The past 7 days', dur:13000, avail:() => recapAvail(), show(){ renderRecap(); }, speak:() => recapSpeak() },
  { id:'frost', el:'frost', title:'Frost & Growing Season', dur:11000, avail:() => frostAvail(), show(){ renderFrost(); },
    speak(){ const f = frostInfo(); return f.inSeason ? `The average first frost here is ${f.first}, about ${f.toFirst} days away.` : `The average last spring frost here is ${f.last}, about ${f.toLast} days away.`; } },
  { id:'almanac', el:'almanac', title:'Almanac', dur:11000,
    speak(){ const d = state.wx.daily, cl = climateNow(), r = cl?.days[0].recHi;
      return `Sunrise tomorrow is at ${clock12(d.sunrise[1])}, and sunset at ${clock12(d.sunset[1])}. Tonight's moon: ${moonName(moonPhase()).toLowerCase()}.` +
        (r?.[0] != null ? ` The record high for today is ${R(fromF(r[0]))} degrees, set in ${r[1]}.` : ''); } },
];
// Value of a property that may be a function (titles, durations).
const val = v => typeof v === 'function' ? v() : v;
// The screens to play right now: in your order, switched on, and with data to show.
function buildRotation(){
  if (!state.wx) return SEGS.filter(s => s.id === 'current');
  return orderedSegs().filter(s => (s.fixed || !settings.disabled.includes(s.id)) && (!s.avail || s.avail()));
}
// The screen on now.
const currentSeg = () => buildRotation().find(s => s.id === state.segId);
// Flip through n pages every ms; returns a function that stops it.
function pager(n, ms, render){
  let i = 0; render(0);
  if (n < 2) return null;
  const t = setInterval(() => { i = (i + 1) % n; render(i); }, ms);
  return () => clearInterval(t);
}
// Scroll the travel list slowly over the screen's duration.
function scrollTravel(dur){
  const box = $('#travel'), list = box.querySelector('.travel-list');
  if (!list) return null;
  const dist = list.scrollHeight - box.clientHeight + 12;
  if (dist <= 0) return null;
  const a = list.animate([
    { transform:'translateY(0)' }, { transform:'translateY(0)', offset:0.1 },
    { transform:`translateY(-${dist}px)`, offset:0.92 }, { transform:`translateY(-${dist}px)` },
  ], { duration: dur, fill:'forwards' });
  return () => a.cancel();
}

// Go to the next or previous screen (with station breaks and saved-place cycling when automatic).
function goSeg(delta, auto){
  const rot = buildRotation();
  let i = rot.findIndex(s => s.id === state.segId);
  let n = i < 0 ? 0 : i + delta;
  if (auto && n >= rot.length && settings.cycleFavs && state.favs.length > 1){ advanceFav(); return; }
  n = ((n % rot.length) + rot.length) % rot.length;
  if (auto && maybeBumper(rot[n], () => showSegment(rot[n]))) return;
  showSegment(rot[n]);
}
// Show a screen: switch panels, set titles, start its timer, and narrate it. refresh = data update, keep timer and narration.
function showSegment(s, refresh){
  if (!s) return;
  // a data refresh while a map is held on screen: keep the view the person zoomed or dragged to
  if (refresh && state.paused && s.id === state.segId && (s.el === 'regional' || s.el === 'radar')){ $('#segTitle').textContent = tr(val(s.title)); updateSub(); return; }
  $('#bumper').classList.remove('show');
  state.cleanup?.(); state.cleanup = null;
  const changed = state.segId !== s.id;
  state.segId = s.id; state.segEl = s.el;
  $$('.seg').forEach(el => {
    const on = el.id === 'seg-' + s.el;
    if (on && changed){ el.classList.remove('active'); void el.offsetWidth; }
    el.classList.toggle('active', on);
  });
  $('#segTitle').textContent = tr(val(s.title));
  updateSub();
  if (state.wx && s.show) state.cleanup = s.show() || null;
  if (refresh) return; // data refresh: keep timer & narration as they are

  // warm up the next map segment while this one is on screen, so its frames are loaded when it appears
  const rot = buildRotation(), nxt = rot[(rot.findIndex(x => x.id === s.id) + 1) % rot.length];
  if (state.wx && nxt?.prepare && nxt.el !== s.el) setTimeout(() => { if (state.segId === s.id) nxt.prepare(); }, 600);

  const dur = val(s.dur);
  const pg = $('#progress');
  pg.style.animation = 'none'; void pg.offsetWidth;
  pg.style.animation = `prog ${dur}ms linear forwards`;
  pg.style.animationPlayState = state.paused ? 'paused' : 'running';
  clearTimeout(state.timer);
  if (!state.paused) state.timer = setTimeout(() => goSeg(1, true), dur);
  if (state.wx && s.speak){
    let text = ''; try{ text = isEs() ? spanishSpeech(s) : s.speak(); }catch{}
    if (state.firstShow) text = (isEs() ? 'Ahora, su pronóstico local. ' : 'Now, your local forecast. ') + text;
    speak(text);
  }
  state.firstShow = false;
}

/* ================= narrator ================= */
let voice = null;
// Calm female voices, best first. Edge's free neural ("Natural") voices sound far more human than the old desktop ones.
const CALM_FEMALE = ['Paloma', 'Elvira', 'Dalia', 'Ximena', 'Sabela', 'Elena', 'Google español de Estados Unidos', 'Helena', 'Sabina', 'Ava', 'Emma', 'Jenny', 'Aria', 'Michelle', 'Ana', 'Sonia', 'Libby', 'Natasha', 'Clara', 'Samantha', 'Karen', 'Moira', 'Google US English', 'Google UK English Female', 'Zira'];
// Voices for the narrator's language.
const enVoices = () => ('speechSynthesis' in window ? speechSynthesis.getVoices() : []).filter(v => (settings.lang === 'es' ? /^es(-|_)/i : /^en(-|_)/i).test(v.lang));
// Higher-quality (neural/online) voices.
const isNatural = v => /Natural|Online|Neural|Google/i.test(v.name);
// Rank voices so calm female voices come first.
const femaleRank = v => { const i = CALM_FEMALE.findIndex(n => v.name.includes(n)); return i < 0 ? 99 : i; };
// All usable voices, best first.
function rankedVoices(){
  return enVoices().sort((a, b) => (isNatural(b) - isNatural(a)) || (femaleRank(a) - femaleRank(b)) || a.name.localeCompare(b.name));
}
// The voice to use: the one chosen in Settings, else the best available.
function pickVoice(){
  const vs = enVoices();
  return (settings.voice && vs.find(v => v.name === settings.voice)) || rankedVoices()[0] || null;
}
// Fill the narrator voice menu in Settings.
function fillVoiceList(){
  const sel = $('#setVoice'); if (!sel) return;
  const vs = rankedVoices();
  sel.innerHTML = '<option value="">Automatic (calm female)</option>' + vs.map(v =>
    `<option value="${v.name.replace(/"/g, '&quot;')}">${v.name.replace(/^Microsoft /, '').replace(/ Online \(Natural\)/, ' ★').replace(/ - English \((.*)\)/, ' · $1')}</option>`).join('');
  sel.value = vs.some(v => v.name === settings.voice) ? settings.voice : '';
}
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => { voice = pickVoice(); fillVoiceList(); };
// Read text aloud (with captions), cancelling anything still being said.
function speak(text, force){
  if ((!settings.narrator && !force) || !('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel(); caption(null);
  voice = pickVoice();
  const clean = text.replace(/°F?/g, ' degrees').replace(/\bmph\b/gi, 'miles per hour').replace(/\s+/g, ' ').trim();
  // Speak a sentence at a time: long single utterances get cut off in some browsers, and pauses sound calmer.
  const parts = clean.match(/[^.!?…]+[.!?…]*/g) || [clean];
  parts.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p.trim());
    if (voice){ u.voice = voice; u.lang = voice.lang; }
    u.rate = isNatural(voice || {name:''}) ? 0.92 : 0.88; u.pitch = 1; u.volume = 1;
    u.onstart = () => { if (i === 0) Music.duck(true); caption(p.trim()); };
    if (i === parts.length - 1) u.onend = u.onerror = () => { Music.duck(false); caption(null); };
    speechSynthesis.speak(u);
  });
}

/* ================= location & favorites ================= */
function setLoc(loc){
  state.loc = { name: loc.name, lat: +loc.lat, lon: +loc.lon };
  store.set('sw24.loc', state.loc);
  Object.assign(state, { wx:null, aq:null, marine:null, alerts:[], natWarnings:null, nwsText:null, regional:null, travel:null, climate:null, wind:null, aurora:null, fcheck:null, rivers:null, tides:null, frost:null, iceHist:null, snowClim:null, snowFc:null, lsr:null, tchange:null, week:null, meta:{} });
  locSeq++; resetHealth();
  anim.sets.sat.key = null;
  $('#segSub').textContent = state.loc.name;
  homeMarker.setLatLng([state.loc.lat, state.loc.lon]);
  if (state.segEl === 'radar') localView();
  showOverlay(`Tuning in to ${state.loc.name}…`);
  updateFavBtn();
  state.restartOnLoad = true;
  loadAll(true);
}
// Move on to the next saved location.
function advanceFav(){
  const i = state.favs.findIndex(f => locKey(f) === locKey());
  setLoc(state.favs[(i + 1) % state.favs.length]);
}
// Is this location saved?
const isFav = () => state.favs.some(f => locKey(f) === locKey());
// Show ☆ Save or ★ Saved.
function updateFavBtn(){
  const on = isFav();
  $('#btnFav').textContent = on ? '★ Saved' : '☆ Save';
  $('#btnFav').setAttribute('aria-pressed', on);
}
$('#btnFav').onclick = () => {
  if (isFav()) state.favs = state.favs.filter(f => locKey(f) !== locKey());
  else state.favs.push({ ...state.loc });
  store.set('sw24.favs', state.favs);
  updateFavBtn(); renderFavList();
};
// Use the device's location; with fallback, quietly use the default city if that fails.
function useGeolocation(fallback){
  if (!navigator.geolocation){ if (fallback) setLoc(DEFAULT_LOC); return; }
  navigator.geolocation.getCurrentPosition(
    pos => setLoc({ name:'Your Location', lat:+pos.coords.latitude.toFixed(3), lon:+pos.coords.longitude.toFixed(3) }),
    () => { if (!fallback) alert('Could not get your location. Try searching for a city instead.'); },
    { timeout:8000, maximumAge:600000 }
  );
}
// Look up a city or ZIP code and go there.
async function search(q){
  try{
    const j = await getJSON('https://geocoding-api.open-meteo.com/v1/search?' + new URLSearchParams({ name:q, count:1, language:'en', format:'json' }));
    const g = j.results?.[0];
    if (!g){ alert(`No match for "${q}".`); return; }
    setLoc({ name: [g.name, g.admin1 || g.country].filter(Boolean).join(', '), lat:g.latitude, lon:g.longitude });
  }catch{ alert('Search failed. Check your connection.'); }
}
$('#searchForm').onsubmit = e => {
  e.preventDefault();
  const q = $('#searchInput').value.trim(); if (!q) return;
  $('#searchInput').value = ''; $('#searchInput').blur();
  search(q);
};
$('#btnGeo').onclick = () => useGeolocation(false);

/* ================= controls ================= */
$('#btnPrev').onclick = () => goSeg(-1);
$('#btnNext').onclick = () => goSeg(1);
// Hold on the current screen, or carry on.
function togglePause(){
  state.paused = !state.paused;
  $('#btnPause').setAttribute('aria-pressed', state.paused);
  $('#btnPause').textContent = state.paused ? '▶ Resume' : '❚❚ Hold';
  if (state.paused){ clearTimeout(state.timer); $('#progress').style.animationPlayState = 'paused'; }
  else showSegment(currentSeg() || buildRotation()[0]);
}
$('#btnPause').onclick = togglePause;
// Set the units button text.
function unitLabel(){ $('#btnUnits').textContent = imp() ? '°F / mph' : '°C / km/h'; }
$('#btnUnits').onclick = () => { settings.units = imp() ? 'metric' : 'imperial'; saveSettings(); unitLabel(); locSeq++; resetHealth(); loadAll(true); };
$('#btnMusic').onclick = () => {
  if (Music.isOn()) Music.stop(); else Music.start();
  $('#btnMusic').setAttribute('aria-pressed', Music.isOn());
  $('#btnMusic').textContent = Music.isOn() ? '♪ Music On' : '♪ Music';
};
Music.onTrack(title => { state.nowPlaying = title; if (state.wx) renderCrawl(); });
// Set the narrator button text.
function voiceLabel(){
  $('#btnVoice').setAttribute('aria-pressed', settings.narrator);
  $('#btnVoice').textContent = settings.narrator ? '🗣 Narrator On' : '🗣 Narrator';
}
$('#btnVoice').onclick = () => {
  settings.narrator = !settings.narrator; saveSettings(); voiceLabel();
  if (!settings.narrator) speechSynthesis?.cancel();
  else { const s = currentSeg(); if (s?.speak && state.wx) speak(s.speak()); }
};

/* kiosk */
let idleTimer;
// Full-screen TV mode (overnight dimming and burn-in protection only run in this mode).
function setKiosk(on, remote){
  document.body.classList.toggle('kiosk', on);
  setTimeout(() => { checkDim(); burnShift(); }, 0);
  if (on && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {
    // Browsers only allow full screen right after a click or key press on this computer (not from the phone remote).
    // Kiosk mode is on anyway; the next click or key press here finishes the job.
    if (!remote) return;
    const go = () => { off(); if (document.body.classList.contains('kiosk') && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); };
    const off = () => { removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true); };
    addEventListener('pointerdown', go, true); addEventListener('keydown', go, true);
    setTimeout(() => toast('Kiosk mode on — click this screen once (or press F11) for full screen'), 2600);
  });
  if (!on && document.fullscreenElement) document.exitFullscreen?.();
  setTimeout(() => { map.invalidateSize(); map2.invalidateSize(); fitCrawl(); }, 300);
}
$('#btnKiosk').onclick = () => setKiosk(true);
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && !params.has('kiosk')) document.body.classList.remove('kiosk');
  setTimeout(() => { map.invalidateSize(); map2.invalidateSize(); fitCrawl(); }, 300);
});
/* The button bar floats over the bottom of the screen and fades away after 3 s without mouse movement
   (like a video player), so the weather screen can use the whole window. Moving the mouse, touching the screen
   or pressing a key brings it back; it stays while you're using it (hovering, typing, a menu open). */
function wake(){
  document.body.classList.remove('idle'); clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if ($('.controls').matches(':hover, :focus-within') || $('#settings').open) return wake();
    document.body.classList.add('idle');
  }, 3000);
}
['mousemove', 'pointerdown', 'touchstart', 'keydown', 'wheel'].forEach(ev => document.addEventListener(ev, wake, { passive:true }));
wake();
/* The screen scales with the window; maps need to be told their new size and re-centered. */
let resizeTimer;
// After the window size changes, refit the maps, the crawl, and the screen on now.
function onResize(){
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    map.invalidateSize(); map2.invalidateSize(); fitCrawl();
    const s = currentSeg();
    if (s?.id === 'graph' && state.wx) renderGraph();
    else if (s?.id === 'regional') positionRegional();
    else if (s?.id === 'natmap'){ map2.invalidateSize(); renderNatMap(); }
    else if (s?.id === 'cpc') map2.invalidateSize();
    else if (s?.id === 'spc') map2.invalidateSize();
    else if (s?.id === 'tchange'){ map2.invalidateSize(); renderTchange(); }
    else if (map2Mode === 'x') map2.invalidateSize();
    else if (s?.id === 'snowmap'){ map2.invalidateSize(); placeSnowLabels(); }   // keep whatever zoom you chose
    else if (s?.id === 'wind'){ map2.invalidateSize(); startWind(); }
    else if (s?.el === 'radar' && s.prepare) s.prepare();
  }, 150);
}
addEventListener('resize', onResize);

document.addEventListener('keydown', e => {
  if (e.target.matches('input, select, textarea') || $('#settings').open) return;
  if (e.key === 'ArrowRight') goSeg(1);
  else if (e.key === 'ArrowLeft') goSeg(-1);
  else if (e.key === ' '){ e.preventDefault(); togglePause(); }
  else if (e.key === 'k' || e.key === 'K') setKiosk(!document.body.classList.contains('kiosk'));
  else if (e.key === 'd' || e.key === 'D') toggleDiag();
  else if (e.key === 'n' || e.key === 'N') Music.next();
  else if (e.key === 'Escape' && !$('#diag').hidden) toggleDiag();
});

/* ================= settings dialog ================= */
function applyLook(){
  document.body.dataset.era = settings.era;
  document.body.classList.toggle('fill', settings.shape === 'fill');
  document.body.classList.toggle('split', settings.shape === 'split');
  applyCrt(); try{ renderSidecar(); }catch{}
  Icons.setStyle(settings.icons);
}
// Saved locations list in Settings.
function renderFavList(){
  const ul = $('#favList');
  ul.innerHTML = state.favs.length ? state.favs.map((f, i) => `<li><span>${esc(f.name)}</span>
      <button class="btn small" data-go="${i}" type="button">Go</button><button class="btn small" data-del="${i}" type="button" aria-label="Remove ${esc(f.name)}">✕</button></li>`).join('')
    : '<li><span class="note">No saved locations yet — use ☆ Save.</span></li>';
}
$('#favList').onclick = e => {
  const go = e.target.dataset.go, del = e.target.dataset.del;
  if (go != null){ setLoc(state.favs[+go]); $('#settings').close(); }
  if (del != null){ state.favs.splice(+del, 1); store.set('sw24.favs', state.favs); renderFavList(); updateFavBtn(); }
};
// Open Settings with every control showing the current choice.
function openSettings(){
  fillVoiceList();
  $('#setStation').innerHTML = '<option value="mood">Match the weather (SkyWatch Radio)</option><option value="all">Shuffle all</option>' + Music.stations().map(n => `<option>${esc(n)}</option>`).join('');
  $('#setStation').value = Music.station();
  $('#setLightning').checked = settings.lightning; $('#setAlarm').checked = settings.alarm;
  $('#setOn8s').checked = settings.on8s; $('#setSeason').checked = settings.season;
  $('#setCrawl').value = settings.crawlSpeed || 'normal';
  $('#setDim').value = settings.dim || '23-6';
  $('#setLang').value = settings.lang || 'en';
  $('#setBumpers').checked = settings.bumpers; $('#setCaptions').checked = settings.captions;
  $('#setEra').value = settings.era; $('#setShape').value = settings.shape; $('#setIcons').value = settings.icons; $('#setCycle').checked = settings.cycleFavs;
  renderSegOrder();
  $('#setCrt').checked = !!settings.crt; $('#setNotify').checked = !!settings.notify && canNotify() && Notification.permission === 'granted';
  renderFavList();
  $('#settings').showModal();
}
$('#btnSettings').onclick = openSettings;
$('#setClose').onclick = () => $('#settings').close();
$('#setDiag').onclick = () => { $('#settings').close(); toggleDiag(); };
$('#diagClose').onclick = toggleDiag;
$('#setEra').onchange = e => { settings.era = e.target.value; saveSettings(); applyLook(); setTimeout(fitCrawl, 100); };
$('#setIcons').onchange = e => { settings.icons = e.target.value; saveSettings(); applyLook(); renderAll(); };
$('#setVoice').onchange = e => { settings.voice = e.target.value; saveSettings(); voice = pickVoice(); };
$('#voiceTest').onclick = () => speak(`Good evening. Here's your forecast for ${state.loc?.name?.split(',')[0] || 'your area'}. Expect calm conditions tonight, with a low near forty degrees.`, true);
$('#setShape').onchange = e => { settings.shape = e.target.value; saveSettings(); applyLook(); onResize(); };
$('#setCycle').onchange = e => { settings.cycleFavs = e.target.checked; saveSettings(); };
$('#setLightning').onchange = e => { settings.lightning = e.target.checked; saveSettings(); const sg = currentSeg(); if (sg?.el === 'radar') sg.show(); };
$('#setAlarm').onchange = e => { settings.alarm = e.target.checked; saveSettings(); };
$('#alarmTest').onclick = e => { e.preventDefault(); Alarm.play(); };
$('#setOn8s').onchange = e => { settings.on8s = e.target.checked; saveSettings(); };
$('#setSeason').onchange = e => { settings.season = e.target.checked; saveSettings(); applySeason(); };
$('#setLang').onchange = e => { settings.lang = e.target.value; settings.voice = ''; saveSettings(); location.reload(); };
$('#btnShare').onclick = () => shareNow();
$('#btnRemote').onclick = () => openRemoteDialog();
$('#remoteClose').onclick = () => $('#remoteDlg').close();
$('#remoteNew').onclick = () => { settings.remoteId = ''; saveSettings(); listenRemote(); openRemoteDialog(); };
$('#setDim').onchange = e => { settings.dim = e.target.value; saveSettings(); checkDim(); };
$('#setCrawl').onchange = e => { settings.crawlSpeed = e.target.value; saveSettings(); fitCrawl(); };
$('#setCrt').onchange = e => { settings.crt = e.target.checked; saveSettings(); applyCrt(); };
$('#setNotify').onchange = e => setNotify(e.target.checked);
setupSegOrder();
$('#setBumpers').onchange = e => { settings.bumpers = e.target.checked; saveSettings(); };
$('#setCaptions').onchange = e => { settings.captions = e.target.checked; saveSettings(); if (!settings.captions) $('#caption').classList.remove('show'); };
$('#segChecks').onchange = e => {
  const id = e.target.dataset.seg; if (!id) return;
  settings.disabled = settings.disabled.filter(x => x !== id);
  if (!e.target.checked) settings.disabled.push(id);
  if (SEGS.filter(s => !s.fixed).every(s => settings.disabled.includes(s.id))){ settings.disabled = settings.disabled.filter(x => x !== 'current'); }
  saveSettings();
};
$('#setStation').onchange = e => { Music.setStation(e.target.value); };
$('#musicNext').onclick = () => { if (!Music.isOn()) $('#btnMusic').click(); else Music.next(); };
$('#setMusic').onchange = e => {
  const n = Music.addFiles(e.target.files);
  $('#musicCount').textContent = n ? `${n} song${n > 1 ? 's' : ''} loaded for this session.` : 'No audio files found in that selection.';
};

/* ================= intro & boot ================= */
let pendingSeg = params.get('seg');
// Open the screen asked for with ?seg=… once its data has loaded.
function openRequestedSeg(){
  if (!pendingSeg || !introDone || $('#intro:not(.out)')) return;
  const want = buildRotation().find(s => s.id === pendingSeg);
  if (!want) return; // data for it may still be loading
  pendingSeg = null;
  if (!state.paused) togglePause();
  showSegment(want);
}
const introStart = Date.now();
let introDone = false;
// End the opening animation and start the rotation.
function finishIntro(){
  if (introDone) return; introDone = true;
  setTimeout(() => {
    const el = $('#intro'); el.classList.add('out');
    setTimeout(() => el.remove(), 800);
    // ?seg=radar opens on (and holds) a particular segment
    showSegment(buildRotation()[0]);
    openRequestedSeg();
  }, params.has('nointro') ? 0 : Math.max(0, 3200 - (Date.now() - introStart)));
}

// URL overrides (not saved), e.g. ?era=90s&icons=pixel — handy for kiosk setups
if (['80s', '90s', '2000s'].includes(params.get('era'))) settings.era = params.get('era');
if (['smooth', 'pixel'].includes(params.get('icons'))) settings.icons = params.get('icons');
if (params.has('fill')) settings.shape = 'fill';
if (['en', 'es'].includes(params.get('lang'))) settings.lang = params.get('lang');
applyLook(); unitLabel(); voiceLabel();
if (params.has('kiosk')) document.body.classList.add('kiosk');
checkDim();
if (params.has('status')) setTimeout(toggleDiag, 0); // ?status opens the status panel (no keyboard needed)
setupSpanish();
if (params.get('remote')) startRemotePage(params.get('remote'));
else {
state.loc = state.loc || { ...DEFAULT_LOC };
  tickClock(); setInterval(tickClock, 1000);
  setTimeout(() => { try{ warmSnow(); }catch{} }, 20000); setInterval(() => { try{ if (!document.hidden) warmSnow(); }catch{} }, 30 * 60e3);
  initMaps();
  loadRadar();
  setInterval(stepAnim, 550);
  setInterval(() => { try{ updateRadarBusy(); }catch{} }, 2000);
  // one gentle tick: fetches only what is due (and nothing while the page is hidden)
  setInterval(() => { if (document.hidden) return; loadAll(); if (due('radar')) loadRadar(); }, 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshNow('page visible again'); });
  addEventListener('online', () => { state.offline = !!health.weather?.stale; refreshNow('back online', true); });
  addEventListener('offline', () => { state.offline = true; if (state.wx) renderCrawl(); });
  
  if (params.get('q')){ search(params.get('q')).then(finishIntro); setTimeout(finishIntro, 9000); }
  else {
    loadAll().then(finishIntro);
    setTimeout(finishIntro, 9000);
    if (!store.get('sw24.loc')) useGeolocation(true);
  }
  listenRemote();
}

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
