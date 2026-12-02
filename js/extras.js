'use strict';
/* ================================================================
   SkyWatch 24 — extra segments and features
   National temperature map, day-part forecast, station breaks & trivia,
   narrator captions, animated wind map, aurora outlook, earthquake report,
   tonight's sky, outdoor activity ratings and the comfort outlook.
   Loaded before app.js; everything here runs only when app.js calls it.
   ================================================================ */

/* ================= national temperature map ================= */
// [name, state, lat, lon] in priority order (bigger cities first, so they win when labels would overlap)
const NAT_CITIES = [
  ['New York','NY',40.71,-74.01],['Los Angeles','CA',34.05,-118.24],['Chicago','IL',41.88,-87.63],['Dallas','TX',32.78,-96.80],
  ['Atlanta','GA',33.75,-84.39],['Denver','CO',39.74,-104.99],['Seattle','WA',47.61,-122.33],['Miami','FL',25.76,-80.19],
  ['Minneapolis','MN',44.98,-93.27],['Phoenix','AZ',33.45,-112.07],['Boston','MA',42.36,-71.06],['Washington','DC',38.91,-77.04],
  ['San Francisco','CA',37.77,-122.42],['Houston','TX',29.76,-95.37],['St. Louis','MO',38.63,-90.20],['Salt Lake City','UT',40.76,-111.89],
  ['Kansas City','MO',39.10,-94.58],['Nashville','TN',36.16,-86.78],['Detroit','MI',42.33,-83.05],['Las Vegas','NV',36.17,-115.14],
  ['New Orleans','LA',29.95,-90.07],['Charlotte','NC',35.23,-80.84],['Billings','MT',45.78,-108.50],['Bismarck','ND',46.81,-100.78],
  ['Albuquerque','NM',35.08,-106.65],['Oklahoma City','OK',35.47,-97.52],['Omaha','NE',41.26,-95.93],['Boise','ID',43.62,-116.20],
  ['Portland','OR',45.52,-122.68],['El Paso','TX',31.76,-106.49],['Memphis','TN',35.15,-90.05],['Jacksonville','FL',30.33,-81.66],
  ['Pittsburgh','PA',40.44,-79.99],['Buffalo','NY',42.89,-78.88],['Rapid City','SD',44.08,-103.23],['San Antonio','TX',29.42,-98.49],
  ['Great Falls','MT',47.50,-111.30],['Reno','NV',39.53,-119.81],['Portland','ME',43.66,-70.26],['Tampa','FL',27.95,-82.46],
].map(([name, st, lat, lon]) => ({ name, st, lat, lon }));
// Today's high/low and weather at major U.S. cities, plus each city's change since this hour yesterday.
async function fetchNatMap(){
  // one request serves both the national forecast and the 24-hour temperature change map
  return cached(`natmap2-${settings.units}`, 60 * 60e3, async () => {
    const data = await multiFetch(NAT_CITIES, { daily:'weather_code,temperature_2m_max,temperature_2m_min', hourly:'temperature_2m', past_days:1, forecast_days:1 });
    return NAT_CITIES.map((c, i) => { const d = data[i], t = d.hourly.time, k = Math.floor((Date.now() - (Date.parse(t[0] + 'Z') - (d.utc_offset_seconds || 0) * 1000)) / 3600e3);
      const a = d.hourly.temperature_2m[k], b = d.hourly.temperature_2m[k - 24];
      return { ...c, code: d.daily.weather_code.at(-1), hi: d.daily.temperature_2m_max.at(-1), lo: d.daily.temperature_2m_min.at(-1), chg: a == null || b == null ? null : a - b }; });
  });
}
let natLayer = null, windLayer = null, map2Mode = 'obs';
// Show one overlay on the second map (obs, nat, wind, snow, spc, cpc, smoke, x) and hide the rest.
function setMap2(mode){
  natLayer = natLayer || L.layerGroup(); windLayer = windLayer || L.layerGroup(); snowLayer = snowLayer || L.layerGroup(); spcLayer = spcLayer || L.layerGroup(); cpcLayer = cpcLayer || L.layerGroup(); smokeLayer = smokeLayer || L.layerGroup(); xLayer = xLayer || L.layerGroup();
  map2Mode = mode;
  [[obsLayer, 'obs'], [natLayer, 'nat'], [windLayer, 'wind'], [snowLayer, 'snow'], [spcLayer, 'spc'], [cpcLayer, 'cpc'], [smokeLayer, 'smoke'], [xLayer, 'x']].forEach(([l, m]) => m === mode ? map2.addLayer(l) : map2.removeLayer(l));
  document.body.classList.toggle('map2-wind', mode === 'wind');
  document.body.classList.toggle('map2-snow', mode === 'snow');
  document.body.classList.toggle('map2-spc', mode === 'spc');
  document.body.classList.toggle('map2-cpc', mode === 'cpc');
  document.body.classList.toggle('map2-smoke', mode === 'smoke');
  document.body.classList.toggle('map2-x', mode === 'x');
}
// Fit the national map to the lower 48 and draw it.
function positionNatMap(){
  map2.invalidateSize();
  map2.fitBounds([[25, -124.5], [49, -67.5]], { padding:[10, 10], animate:false });
  renderNatMap();
}
// Draw city highs/lows on the national map, skipping cities whose labels would overlap.
function renderNatMap(){
  if (!natLayer || !state.natmap) return;
  natLayer.clearLayers();
  if (map2Mode !== 'nat') return;
  const minGap = map2.getSize().x * 0.085, placed = [];
  for (const c of state.natmap){
    const p = map2.latLngToContainerPoint([c.lat, c.lon]);
    if (placed.some(q => Math.abs(q.x - p.x) < minGap && Math.abs(q.y - p.y) < minGap * 0.8)) continue;
    placed.push(p);
    L.marker([c.lat, c.lon], { interactive:false, icon: L.divIcon({ className:'', iconSize:[0, 0],
      html:`<div class="obs nat"><div class="oi icon-wrap">${icon(c.code, 1)}</div><div class="ot"><span class="yellow">${T(c.hi)}</span><span class="cyan">${T(c.lo)}</span></div><div class="on">${esc(c.name)}</div></div>` }) }).addTo(natLayer);
  }
}

/* ================= day-part forecast ================= */
const PARTS = [{ key:'Overnight', from:0, to:6, day:0 }, { key:'Morning', from:6, to:12, day:1 }, { key:'Afternoon', from:12, to:18, day:1 }, { key:'Evening', from:18, to:24, day:0 }];
// The next four parts of the day (morning, afternoon, evening, overnight), each with a temperature and weather.
function dayparts(){
  const h = state.wx.hourly, s = currentHourIndex(), today = h.time[s].slice(0, 10), out = [];
  let k = s;
  // start with the current period unless less than 2 hours of it remain
  const hr0 = +h.time[s].slice(11, 13), cur = PARTS.find(p => hr0 >= p.from && hr0 < p.to);
  if (cur.to - hr0 < 2) k = s + (cur.to - hr0);
  while (out.length < 4 && k < h.time.length){
    const hr = +h.time[k].slice(11, 13), part = PARTS.find(p => hr >= p.from && hr < p.to);
    const idx = []; let j = k;
    while (j < h.time.length && +h.time[j].slice(11, 13) >= part.from && +h.time[j].slice(11, 13) < part.to && h.time[j].slice(0, 10) === h.time[k].slice(0, 10)){ idx.push(j); j++; }
    if (!idx.length) break;
    const temps = idx.map(i => h.temperature_2m[i]), pps = idx.map(i => h.precipitation_probability[i] ?? 0);
    const wet = idx.filter(i => (h.precipitation_probability[i] ?? 0) >= 40);
    const codes = (wet.length ? wet : idx).map(i => h.weather_code[i]);
    const code = wet.length ? Math.max(...codes) : codes.sort((a, b) => codes.filter(x => x === b).length - codes.filter(x => x === a).length)[0];
    const at = hh => { const i = idx.find(i => +h.time[i].slice(11, 13) === hh); return i == null ? temps[Math.floor(temps.length / 2)] : h.temperature_2m[i]; };
    const temp = part.key === 'Afternoon' ? Math.max(...temps) : part.key === 'Overnight' ? Math.min(...temps) : part.key === 'Morning' ? at(9) : at(21);
    const date = h.time[k].slice(0, 10);
    const name = part.key === 'Overnight' ? 'Overnight' : date === today ? (part.key === 'Evening' ? 'This Evening' : 'This ' + part.key) : `${dayName(date, true)} ${part.key}`;
    out.push({ name, code, temp, pp: Math.max(...pps), day: part.day });
    k = j;
  }
  return out;
}
// Today's Forecast screen.
function renderDayparts(){
  const parts = dayparts();
  $('#dayparts').innerHTML = parts.map(p => `<div class="panel day">
      <div class="dn">${esc(p.name)}</div><div class="di icon-wrap">${icon(p.code, p.day)}</div>
      <div class="dc">${cond(p.code)}</div><div class="lohi"><div><b class="${p.day ? 'yellow' : 'cyan'}">${T(p.temp)}</b></div></div>
      <div class="dp">💧 ${p.pp}%</div></div>`).join('');
}

/* ================= station breaks, weather history & trivia ================= */
// [month, day, year, text] — notable weather events
const HISTORY = [
  [1,4,2018,'A "bomb cyclone" blizzard slammed the East Coast, with snow as far south as Tallahassee, Florida.'],
  [1,22,1943,'In Spearfish, South Dakota, the temperature jumped 49 degrees in just two minutes — from 4 below zero to 45 above.'],
  [1,23,1971,'Prospect Creek, Alaska hit 80 below zero, the coldest temperature ever recorded in the United States.'],
  [1,28,1922,'The Knickerbocker Storm dropped over two feet of snow on Washington, D.C.'],
  [2,2,2011,'The Groundhog Day Blizzard buried Chicago under more than 20 inches of snow.'],
  [2,6,1978,'The Blizzard of \'78 began, stranding thousands of drivers on New England highways.'],
  [2,6,2010,'"Snowmageddon" dropped two to three feet of snow across the Mid-Atlantic.'],
  [2,15,2021,'A historic Arctic outbreak plunged Texas into record cold and caused widespread power outages.'],
  [3,12,1888,'The Great Blizzard of 1888 began, burying New York City and the Northeast in drifts up to 50 feet.'],
  [3,13,1993,'The "Storm of the Century" brought snow from Alabama to Maine and tornadoes to Florida.'],
  [3,18,1925,'The Tri-State Tornado tore across Missouri, Illinois and Indiana — the deadliest tornado in U.S. history.'],
  [4,3,1974,'The 1974 Super Outbreak produced 148 tornadoes in less than a day.'],
  [4,10,1996,'Cyclone Olivia produced a 253 mile-per-hour gust on Barrow Island, Australia — a world record.'],
  [4,12,1934,'Mount Washington, New Hampshire recorded a 231 mile-per-hour wind gust, a world record for 62 years.'],
  [4,14,1935,'"Black Sunday" — a massive dust storm rolled across the Great Plains during the Dust Bowl.'],
  [4,15,1921,'Silver Lake, Colorado received 76 inches of snow in 24 hours.'],
  [4,27,2011,'The 2011 Super Outbreak produced more than 200 tornadoes across the South in a single day.'],
  [5,3,1999,'The Bridge Creek–Moore, Oklahoma tornado produced some of the fastest winds ever measured: about 300 miles per hour.'],
  [5,20,2013,'An EF5 tornado struck Moore, Oklahoma.'],
  [5,22,2011,'An EF5 tornado devastated Joplin, Missouri.'],
  [5,31,1889,'After days of heavy rain, a dam failed above Johnstown, Pennsylvania, causing the Johnstown Flood.'],
  [5,31,2013,'The El Reno, Oklahoma tornado grew to 2.6 miles wide — the widest tornado ever recorded.'],
  [6,6,1816,'During "the year without a summer," snow fell across New England in June.'],
  [7,10,1913,'Death Valley, California reached 134 degrees, the highest temperature officially recorded on Earth.'],
  [7,13,1995,'A deadly heat wave peaked in Chicago, with a high of 106 degrees.'],
  [7,21,1983,'Vostok Station, Antarctica hit 128.6 degrees below zero, the coldest temperature ever measured at the surface.'],
  [7,23,2010,'An 8-inch hailstone fell in Vivian, South Dakota — the largest ever recorded in the U.S.'],
  [7,31,1976,'The Big Thompson flash flood roared through a Colorado canyon after a foot of rain fell in a few hours.'],
  [8,17,1969,'Hurricane Camille struck the Mississippi coast as a Category 5 storm.'],
  [8,24,1992,'Hurricane Andrew made landfall in South Florida as a Category 5 hurricane.'],
  [8,25,2017,'Hurricane Harvey made landfall in Texas, going on to drop more than 60 inches of rain.'],
  [8,29,2005,'Hurricane Katrina made landfall in Louisiana.'],
  [9,2,1935,'The Labor Day Hurricane struck the Florida Keys — the most intense hurricane ever to hit the U.S.'],
  [9,8,1900,'The Galveston Hurricane struck Texas — the deadliest natural disaster in U.S. history.'],
  [9,20,2017,'Hurricane Maria made landfall in Puerto Rico.'],
  [9,22,1989,'Hurricane Hugo came ashore near Charleston, South Carolina.'],
  [9,26,2024,'Hurricane Helene made landfall in Florida\'s Big Bend before causing catastrophic flooding in the Southern Appalachians.'],
  [9,28,2022,'Hurricane Ian made landfall in southwest Florida.'],
  [10,10,2018,'Hurricane Michael struck the Florida Panhandle as a Category 5 storm.'],
  [10,16,1987,'The Great Storm of 1987 felled millions of trees across southern England overnight.'],
  [10,23,2015,'Hurricane Patricia hit Mexico after reaching 215 mile-per-hour winds, the strongest ever measured in the Western Hemisphere.'],
  [10,29,2012,'Superstorm Sandy made landfall in New Jersey.'],
  [10,31,1991,'The Halloween Blizzard began, burying Minnesota under more than two feet of snow.'],
  [11,8,2013,'Super Typhoon Haiyan struck the Philippines.'],
  [11,9,1913,'The "White Hurricane" raged across the Great Lakes, sinking a dozen ships.'],
  [11,10,1975,'The freighter Edmund Fitzgerald sank during a fierce storm on Lake Superior.'],
  [11,11,1940,'The Armistice Day Blizzard caught Midwest hunters by surprise as temperatures crashed.'],
  [11,25,1950,'The Great Appalachian Storm brought blizzards, hurricane-force winds and record cold to the East.'],
  [12,10,2021,'A long-track tornado tore across western Kentucky overnight.'],
  [12,24,2022,'A historic blizzard paralyzed Buffalo, New York over the Christmas weekend.'],
];
const TRIVIA = [
  'A bolt of lightning can be about five times hotter than the surface of the Sun.',
  'Raindrops aren\'t tear-shaped: small ones are round, and big ones flatten out like hamburger buns.',
  'A typical puffy cumulus cloud weighs about a million pounds.',
  'To estimate how far away lightning is, count the seconds until thunder and divide by five — that\'s the distance in miles.',
  'Hurricanes spin counterclockwise in the Northern Hemisphere and clockwise in the Southern Hemisphere.',
  'Nearly every snowflake has six sides, because of the way water molecules link up when they freeze.',
  'Lightning strikes somewhere on Earth about 44 times every second.',
  'The United States has more tornadoes than any other country — over a thousand in a typical year.',
  'Fog is simply a cloud that touches the ground.',
  'Seen from an airplane, a rainbow can be a full circle.',
  'Snow isn\'t really white: ice is clear, but the many surfaces in a snowflake scatter all colors of light.',
  'The pleasant smell after rain has a name: petrichor.',
  'An official blizzard needs winds of 35 miles per hour or more and visibility under a quarter mile for at least three hours.',
  'Weather balloons are launched twice a day from about 900 locations around the world.',
  'Mawsynram, India is one of the wettest places on Earth, averaging over 450 inches of rain a year.',
  'Arica, Chile averages just three hundredths of an inch of rain per year.',
  'Sun dogs — bright spots beside the Sun — come from sunlight passing through ice crystals.',
  'The word "hurricane" comes from Huracán, a storm god of the Caribbean.',
  'Falling air pressure is often a sign that stormy weather is on the way.',
  'Hailstones grow in layers as strong updrafts carry them up and down through a storm.',
];
const TAGLINES = ['Your Weather, All Day, Every Day', 'Weather You Can Count On', 'Your Neighborhood Forecast, Around the Clock', 'Always On. Always Local.'];
let bumperN = 0;
// A weather-history fact for the nearest date ("On this day in 1888…") for station breaks.
function historyNote(){
  const { y, m, d } = locNow(), today = Date.UTC(2000, m - 1, d);
  let best = null;
  for (const [hm, hd, yr, text] of HISTORY){
    let diff = (Date.UTC(2000, hm - 1, hd) - today) / 864e5;
    if (diff > 182) diff -= 366; if (diff < -182) diff += 366;
    if (Math.abs(diff) <= 7 && (!best || Math.abs(diff) < Math.abs(best.diff))) best = { diff, yr, text, hm, hd };
  }
  if (!best) return null;
  const when = new Date(Date.UTC(2000, best.hm - 1, best.hd)).toLocaleDateString('en-US', { month:'long', day:'numeric', timeZone:'UTC' });
  return { head: best.diff === 0 ? 'On This Date in Weather History' : 'This Week in Weather History', year: `${when}, ${best.yr}`, text: best.text, ago: y - best.yr };
}
/* Show a station break before `next`, then call done(). Returns false if no break is due. */
function maybeBumper(next, done){
  if (!settings.bumpers || document.body.classList.contains('severe') || !state.wx) return false;
  if (++bumperN % 4 !== 0) return false;
  const kinds = ['id', 'next', 'history', 'trivia', 'next', 'trivia'];
  let kind = kinds[(bumperN / 4 - 1) % kinds.length];
  const hist = historyNote();
  if (kind === 'history' && !hist) kind = 'trivia';
  const el = $('#bumper'); let html, say, ms = 4500;
  const title = val(next.title);
  if (kind === 'id'){
    const tag = TAGLINES[Math.floor(Math.random() * TAGLINES.length)];
    html = `<div class="bp-logo">${$('.top .logo').outerHTML}</div><div class="bp-tag">${tag}</div>`; say = `SkyWatch 24. ${tag}.`;
  } else if (kind === 'next'){
    html = `<div class="bp-head">Coming Up</div><div class="bp-big">${esc(title)}</div><div class="bp-sub">on SkyWatch 24</div>`; say = `Coming up: ${title}.`;
  } else if (kind === 'history'){
    html = `<div class="bp-head">${hist.head}</div><div class="bp-year">${esc(hist.year)}</div><div class="bp-text">${esc(hist.text)}</div>`;
    say = `${hist.head}. ${hist.year.replace(/, (\d+)$/, ' $1')}. ${hist.text}`; ms = 10000;
  } else {
    const t = TRIVIA[Math.floor(Math.random() * TRIVIA.length)];
    html = `<div class="bp-head">Weather Trivia</div><div class="bp-text">${esc(t)}</div><div class="bp-sub">Did you know?</div>`; say = `Weather trivia. ${t}`; ms = 9000;
  }
  el.className = 'bumper ' + kind; el.innerHTML = html; void el.offsetWidth; el.classList.add('show');
  const pg = $('#progress'); pg.style.animation = 'none'; void pg.offsetWidth; pg.style.animation = `prog ${ms}ms linear forwards`;
  speak(say);
  clearTimeout(state.timer);
  state.timer = setTimeout(() => { el.classList.remove('show'); done(); }, ms);
  return true;
}

/* ================= narrator captions ================= */
let capTimer = null;
// Show narration text at the bottom of the screen, or hide it with null.
function caption(text){
  if (!settings.captions) return;
  clearTimeout(capTimer);
  const el = $('#caption');
  if (text){ el.textContent = text; el.classList.add('show'); }
  else capTimer = setTimeout(() => el.classList.remove('show'), 500);
}

/* ================= animated wind map ================= */
const WIND_NX = 8, WIND_NY = 6;
// The area covered by the wind map, sized to the map on screen.
function windBounds(loc){
  const sz = map2?.getSize?.() || { x:1000, y:620 }, w = sz.x || 1000, h = sz.y || 620;
  const degPerPx = 360 / (256 * 2 ** 6);
  const lonSpan = w * degPerPx * 1.15, latSpan = h * degPerPx * Math.cos(loc.lat * Math.PI / 180) * 1.15;
  return { s: loc.lat - latSpan / 2, n: loc.lat + latSpan / 2, w: loc.lon - lonSpan / 2, e: loc.lon + lonSpan / 2 };
}
// Wind speed and direction on a grid around the location (cached 1 hour).
async function fetchWind(loc){
  return cached(`wind-${locKey(loc)}-${settings.units}`, 60 * 60e3, async () => {
    const b = windBounds(loc), pts = [];
    for (let j = 0; j < WIND_NY; j++) for (let i = 0; i < WIND_NX; i++)
      pts.push({ lat: +(b.s + (b.n - b.s) * j / (WIND_NY - 1)).toFixed(3), lon: +(b.w + (b.e - b.w) * i / (WIND_NX - 1)).toFixed(3) });
    const data = await multiFetch(pts, { current:'wind_speed_10m,wind_direction_10m' });
    const toMph = v => imp() ? v : v / 1.609;
    return { b, u: data.map(d => { const s = toMph(d.current.wind_speed_10m), a = d.current.wind_direction_10m * Math.PI / 180; return -s * Math.sin(a); }),
                v: data.map(d => { const s = toMph(d.current.wind_speed_10m), a = d.current.wind_direction_10m * Math.PI / 180; return -s * Math.cos(a); }) };
  });
}
// Wind at any point, interpolated from the grid.
function windSample(g, lat, lon){
  const fx = Math.max(0, Math.min(WIND_NX - 1.001, (lon - g.b.w) / (g.b.e - g.b.w) * (WIND_NX - 1)));
  const fy = Math.max(0, Math.min(WIND_NY - 1.001, (lat - g.b.s) / (g.b.n - g.b.s) * (WIND_NY - 1)));
  const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, at = (a, ii, jj) => a[jj * WIND_NX + ii];
  const bl = a => (at(a, i, j) * (1 - tx) + at(a, i + 1, j) * tx) * (1 - ty) + (at(a, i, j + 1) * (1 - tx) + at(a, i + 1, j + 1) * tx) * ty;
  return [bl(g.u), bl(g.v)];
}
// Color for a wind speed in mph (calm blue → strong red).
const windColor = s => s < 5 ? '#a9dcff' : s < 10 ? '#8ff07a' : s < 20 ? '#ffe14a' : s < 30 ? '#ff9a1f' : '#ff3b30';
/* the particle animation for whatever part of the map is on screen */
let windStop = null;
// Animate wind streaks on a canvas over the wind map.
function startWind(){
  windStop?.(); windStop = null;
  const g = state.wind, cv = $('#windCanvas');
  if (!g || map2Mode !== 'wind') return;
  const size = map2.getSize(), dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = size.x * dpr; cv.height = size.y * dpr; cv.style.width = size.x + 'px'; cv.style.height = size.y + 'px';
  const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr); ctx.lineCap = 'round';
  // precompute a coarse field of pixel velocities
  const cell = 10, cols = Math.ceil(size.x / cell) + 1, rows = Math.ceil(size.y / cell) + 1, field = new Float32Array(cols * rows * 3);
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++){
    const ll = map2.containerPointToLatLng([q * cell, r * cell]), [u, v] = windSample(g, ll.lat, ll.lng), k = (r * cols + q) * 3;
    field[k] = u; field[k + 1] = -v; field[k + 2] = Math.hypot(u, v);
  }
  const look = (x, y) => { const q = Math.max(0, Math.min(cols - 1, Math.round(x / cell))), r = Math.max(0, Math.min(rows - 1, Math.round(y / cell))), k = (r * cols + q) * 3; return [field[k], field[k + 1], field[k + 2]]; };
  const n = Math.min(2200, Math.round(size.x * size.y / 650)), scale = size.x / 1000 * 0.11;
  const P = Array.from({ length:n }, () => ({ x: Math.random() * size.x, y: Math.random() * size.y, age: Math.random() * 80 }));
  let raf = 0, alive = true;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function frame(){
    if (!alive) return;
    ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = 'rgba(0,0,0,0.9)'; ctx.fillRect(0, 0, size.x, size.y);
    ctx.globalCompositeOperation = 'source-over'; ctx.lineWidth = Math.max(1.2, size.x / 700);
    for (const p of P){
      const [vx, vy, s] = look(p.x, p.y), nx = p.x + vx * scale, ny = p.y + vy * scale;
      ctx.strokeStyle = windColor(s); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(nx, ny); ctx.stroke();
      p.x = nx; p.y = ny;
      if (++p.age > 90 || nx < 0 || ny < 0 || nx > size.x || ny > size.y){ p.x = Math.random() * size.x; p.y = Math.random() * size.y; p.age = Math.random() * 20; }
    }
    if (!reduce) raf = requestAnimationFrame(frame);
  }
  ctx.clearRect(0, 0, size.x, size.y);
  if (reduce) for (let i = 0; i < 25; i++) frame(); else frame();
  windStop = () => { alive = false; cancelAnimationFrame(raf); ctx.clearRect(0, 0, size.x, size.y); };
}
// Wind Flow screen.
function showWind(){
  setMap2('wind');
  map2.invalidateSize();
  map2.setView([state.loc.lat, state.loc.lon], 6, { animate:false });
  windLayer.clearLayers();
  const c = state.wx.current, g = state.wind;
  L.marker([state.loc.lat, state.loc.lon], { interactive:false, icon: L.divIcon({ className:'', iconSize:[0, 0],
    html:`<div class="wind-home"><div class="loc-dot"></div><span>${esc(state.loc.name.split(',')[0])}<b>${c.wind_speed_10m < 1 ? 'Calm' : `${compass(c.wind_direction_10m)} ${R(c.wind_speed_10m)} ${spdUnit()}`}</b></span></div>` }) }).addTo(windLayer);
  startWind();
  const pauseAnim = () => { windStop?.(); windStop = null; };
  map2.on('movestart zoomstart', pauseAnim);
  const ex = explore(startWind, { min:5, max:9, bounds: g ? [[g.b.s, g.b.w], [g.b.n, g.b.e]] : null });
  return () => { map2.off('movestart zoomstart', pauseAnim); pauseAnim(); ex(); };
}

/* ================= aurora outlook (NOAA Space Weather Prediction Center) ================= */
async function fetchAurora(loc){
  if (Math.abs(loc.lat) < 30) return null;              // essentially never visible this close to the equator
  const [ov, kp] = await Promise.all([
    getJSON('https://services.swpc.noaa.gov/json/ovation_aurora_latest.json'),
    getJSON('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json').catch(() => null)]);
  const lon360 = (loc.lon + 360) % 360, north = loc.lat > 0;
  let chance = 0;
  for (const [lon, lat, p] of ov.coordinates || []){
    if (!p || (north ? lat < loc.lat - 2 || lat > loc.lat + 14 : lat > loc.lat + 2 || lat < loc.lat - 14)) continue;
    let dl = Math.abs(lon - lon360); if (dl > 180) dl = 360 - dl; if (dl > 25) continue;
    const d = km(loc.lat, loc.lon, lat, lon > 180 ? lon - 360 : lon);
    chance = Math.max(chance, p * Math.max(0, 1 - d / 1100));   // seen low on the horizon up to ~1,000 km away
  }
  const rows = Array.isArray(kp) ? kp.filter(r => r && r.time_tag && r.kp != null) : [];
  const now = Date.now(), t = r => Date.parse(r.time_tag + 'Z');
  const past = rows.filter(r => t(r) <= now), soon = rows.filter(r => t(r) > now - 3 * 3600e3).slice(0, 5);   // the next few 3-hour periods (the feed sometimes skips a day)
  return { chance: Math.round(chance), kpNow: past.length ? +past.at(-1).kp : null, kpMax: soon.length ? Math.max(...soon.map(r => +r.kp)) : null };
}
// Aurora chance -> Excellent / Good / Possible / Unlikely.
const auroraLabel = c => c >= 50 ? 'Excellent' : c >= 30 ? 'Good' : c >= 10 ? 'Possible' : 'Unlikely';
// Average cloud cover over the next late evening (9 PM–2 AM), for sky-watching.
function nightClouds(){
  const h = state.wx.hourly, s = currentHourIndex(), vals = [];
  if (!h.cloud_cover) return null;
  for (let k = s; k < Math.min(h.time.length, s + 30); k++){ const hr = +h.time[k].slice(11, 13); if (hr >= 21 || hr <= 2) vals.push(h.cloud_cover[k]); if (vals.length >= 6) break; }
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}
// Cloud cover percentage -> words.
const cloudWords = c => c == null ? '--' : c < 25 ? 'Mostly clear' : c < 60 ? 'Partly cloudy' : 'Mostly cloudy';
// Aurora outlook (?aurora=NN in the address forces a chance, for testing).
function auroraNow(){
  const a = state.aurora; if (!a) return null;
  const forced = +params.get('aurora'); return forced ? { ...a, chance: forced } : a;
}
// Aurora Watch screen.
function renderAurora(){
  const a = auroraNow(); if (!a) return;
  const cl = nightClouds(), dir = state.loc.lat > 0 ? 'north' : 'south';
  const rows = [['Kp index now', a.kpNow == null ? '--' : a.kpNow.toFixed(1)], ['Kp max coming up', a.kpMax == null ? '--' : a.kpMax.toFixed(1)],
    ['Where to look', a.chance >= 50 ? 'Overhead & ' + dir : `Low on the ${dir}ern horizon`], ['Best time', '10 pm – 2 am'], ['Tonight\'s sky', cloudWords(cl)]];
  $('#aurora').innerHTML = `<div class="panel big-stat"><div class="bl">AURORA CHANCE</div><div class="bn">${a.chance}%</div>
      <div class="bc" style="color:${a.chance >= 30 ? '#5be07a' : a.chance >= 10 ? 'var(--yellow)' : 'var(--muted)'}">${auroraLabel(a.chance)}</div>
      <div class="bl" style="margin-top:calc(1 * var(--u))">Get away from city lights</div></div>
    <div class="panel side-rows">${rows.map(([k, v]) => `<div class="row"><span class="k">${k}:</span><span>${v}</span></div>`).join('')}</div>`;
}
// Show Aurora Watch only with a 10%+ chance, from mid-afternoon on.
function auroraAvail(){
  const a = auroraNow(); if (!a || a.chance < 10 || !state.wx) return false;
  const hr = +state.wx.hourly.time[currentHourIndex()].slice(11, 13);
  return !state.wx.current.is_day || hr >= 15;
}

/* ================= earthquake report (USGS) ================= */
async function fetchQuakes(){
  const j = await getJSON('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson');
  return (j.features || []).map(f => ({ mag: f.properties.mag, place: f.properties.place || 'Unknown location', time: f.properties.time,
    depth: f.geometry?.coordinates?.[2], lat: f.geometry?.coordinates?.[1], lon: f.geometry?.coordinates?.[0] })).filter(q => q.mag != null);
}
// Biggest quakes within 800 km, plus magnitude 5+ worldwide.
function quakeLists(){
  const q = state.quakes || [];
  const near = q.map(x => ({ ...x, d: km(state.loc.lat, state.loc.lon, x.lat, x.lon) })).filter(x => x.d <= 800).sort((a, b) => b.mag - a.mag).slice(0, 4);
  const world = q.filter(x => x.mag >= 5 && !near.some(n => n.time === x.time)).sort((a, b) => b.mag - a.mag).slice(0, 6 - near.length);
  return { near, world };
}
// Color for an earthquake magnitude.
const quakeColor = m => m >= 7 ? '#ff2b2b' : m >= 6 ? '#ff7a1a' : m >= 5 ? '#ffd400' : m >= 4 ? '#8ff07a' : '#8fe6ff';
// "25 min ago" / "3 hr ago".
function quakeAgo(t){ const m = Math.round((Date.now() - t) / 60e3); return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} hr ago`; }
// Earthquake Report screen.
function renderQuakes(){
  if (!state.quakes) return;
  const { near, world } = quakeLists(), dist = d => imp() ? `${R(d / 1.609)} mi away` : `${R(d)} km away`;
  const row = x => `<div class="qrow"><span class="qm" style="background:${quakeColor(x.mag)}">${x.mag.toFixed(1)}</span>
      <span class="qp">${esc(x.place)}</span><span class="qt">${x.d != null ? dist(x.d) + ' · ' : ''}${quakeAgo(x.time)}</span></div>`;
  $('#quakes').innerHTML = (near.length ? `<div class="qhead">Near ${esc(placeShort())} — past 24 hours</div>${near.map(row).join('')}` : `<div class="qhead">No quakes of magnitude 2.5+ near ${esc(placeShort())} in the past 24 hours</div>`) +
    (world.length ? `<div class="qhead">Around the world — magnitude 5+</div>${world.map(row).join('')}` : '') +
    `<div class="qsrc">Source: U.S. Geological Survey</div>`;
}
// Show the Earthquake Report when there's a nearby quake or a magnitude 5+ anywhere.
const quakesAvail = () => { if (!state.quakes) return false; const { near, world } = quakeLists(); return near.length > 0 || world.length > 0; };

/* ================= tonight's sky (planets, moon, meteor showers) ================= */
const D2R = Math.PI / 180;
const PLANET_EL = {   // J2000 orbital elements and rates per century (JPL approximate positions, 1800-2050)
  Mercury:[0.38709927,0.20563593,7.00497902,252.25032350,77.45779628,48.33076593, 0.00000037,0.00001906,-0.00594749,149472.67411175,0.16047689,-0.12534081],
  Venus:  [0.72333566,0.00677672,3.39467605,181.97909950,131.60246718,76.67984255, 0.00000390,-0.00004107,-0.00078890,58517.81538729,0.00268329,-0.27769418],
  Earth:  [1.00000261,0.01671123,-0.00001531,100.46457166,102.93768193,0, 0.00000562,-0.00004392,-0.01294668,35999.37244981,0.32327364,0],
  Mars:   [1.52371034,0.09339410,1.84969142,-4.55343205,-23.94362959,49.55953891, 0.00001847,0.00007882,-0.00813131,19140.30268499,0.44441088,-0.29257343],
  Jupiter:[5.20288700,0.04838624,1.30439695,34.39644051,14.72847983,100.47390909, -0.00011607,-0.00013253,-0.00183714,3034.74612775,0.21252668,0.20469106],
  Saturn: [9.53667594,0.05386179,2.48599187,49.95424423,92.59887831,113.66242448, -0.00125060,-0.00050991,0.00193609,1222.49362201,-0.41897216,-0.28867794],
};
// Milliseconds -> Julian date.
const jd = ms => ms / 864e5 + 2440587.5;
// Planet position around the Sun from its orbital elements (T = centuries since J2000).
function helio(name, T){
  const e0 = PLANET_EL[name], el = e0.slice(0, 6).map((v, i) => v + e0[i + 6] * T);
  const [a, e, I, L, wbar, node] = el, w = wbar - node;
  let M = ((L - wbar) % 360 + 540) % 360 - 180;
  let E = M + (e / D2R) * Math.sin(M * D2R);
  for (let k = 0; k < 8; k++) E -= (E - (e / D2R) * Math.sin(E * D2R) - M) / (1 - e * Math.cos(E * D2R));
  const xp = a * (Math.cos(E * D2R) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E * D2R);
  const cw = Math.cos(w * D2R), sw = Math.sin(w * D2R), cO = Math.cos(node * D2R), sO = Math.sin(node * D2R), cI = Math.cos(I * D2R), sI = Math.sin(I * D2R);
  return [(cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp, (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp, sw * sI * xp + cw * sI * yp];
}
// Ecliptic coordinates -> equatorial (right ascension / declination).
function eclToEq([x, y, z]){
  const ep = 23.43928 * D2R, ye = y * Math.cos(ep) - z * Math.sin(ep), ze = y * Math.sin(ep) + z * Math.cos(ep);
  return { ra: Math.atan2(ye, x), dec: Math.atan2(ze, Math.hypot(x, ye)) };
}
// Approximate Moon position (low-precision series, good to a fraction of a degree).
function moonEq(T){
  const s = v => Math.sin(v * D2R);
  const lam = 218.32 + 481267.881 * T + 6.29 * s(135.0 + 477198.87 * T) - 1.27 * s(259.3 - 413335.36 * T) + 0.66 * s(235.7 + 890534.22 * T)
    + 0.21 * s(269.9 + 954397.74 * T) - 0.19 * s(357.5 + 35999.05 * T) - 0.11 * s(186.5 + 966404.03 * T);
  const bet = 5.13 * s(93.3 + 483202.02 * T) + 0.28 * s(228.2 + 960400.89 * T) - 0.28 * s(318.3 + 6003.15 * T) - 0.17 * s(217.6 - 407332.21 * T);
  return eclToEq([Math.cos(bet * D2R) * Math.cos(lam * D2R), Math.cos(bet * D2R) * Math.sin(lam * D2R), Math.sin(bet * D2R)]);
}
// Sky position of the Sun, Moon or a planet at a moment.
function bodyEq(name, ms){
  const T = (jd(ms) - 2451545) / 36525;
  if (name === 'Moon') return moonEq(T);
  const E = helio('Earth', T);
  if (name === 'Sun') return eclToEq(E.map(v => -v));
  const P = helio(name, T);
  return eclToEq([P[0] - E[0], P[1] - E[1], P[2] - E[2]]);
}
// Altitude and compass direction of a body as seen from the location.
function altAz(name, ms, lat = state.loc.lat, lon = state.loc.lon){
  const { ra, dec } = bodyEq(name, ms), d = jd(ms) - 2451545;
  const lst = ((280.46061837 + 360.98564736629 * d + lon) % 360 + 360) % 360 * D2R, H = lst - ra, ph = lat * D2R;
  const alt = Math.asin(Math.sin(ph) * Math.sin(dec) + Math.cos(ph) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(ph) - Math.cos(dec) * Math.sin(ph) * Math.cos(H));
  return { alt: alt / D2R, az: ((az / D2R) + 360) % 360 };
}
const COMPASS_LONG = { N:'north', NE:'northeast', E:'east', SE:'southeast', S:'south', SW:'southwest', W:'west', NW:'northwest' };
// Azimuth degrees -> N, NE, E…
const dir8 = az => ['N','NE','E','SE','S','SW','W','NW'][Math.round(az / 45) % 8];
/* the next time a body crosses the given altitude, searching forward up to 26 hours */
function nextCross(name, from, h0, rising){
  let prev = altAz(name, from).alt - h0;
  for (let t = from + 600e3; t < from + 26 * 3600e3; t += 600e3){
    const cur = altAz(name, t).alt - h0;
    if (rising ? prev < 0 && cur >= 0 : prev > 0 && cur <= 0) return t - 600e3 * cur / (cur - prev);
    prev = cur;
  }
  return null;
}
const SHOWERS = [[1,3,'Quadrantids',120],[4,22,'Lyrids',18],[5,6,'Eta Aquariids',50],[7,30,'Delta Aquariids',25],[8,12,'Perseids',100],
  [10,8,'Draconids',10],[10,21,'Orionids',20],[11,17,'Leonids',15],[12,14,'Geminids',150],[12,22,'Ursids',10]];
// The next meteor shower peak and how many days away it is.
function nextShower(){
  const { y, m, d } = locNow(), today = Date.UTC(y, m - 1, d);
  let best = null;
  for (const [sm, sd, name, rate] of SHOWERS) for (const yy of [y, y + 1]){
    const days = Math.round((Date.UTC(yy, sm - 1, sd) - today) / 864e5);
    if (days >= -1 && (!best || days < best.days)) best = { name, rate, days, date: new Date(Date.UTC(yy, sm - 1, sd)) };
  }
  return best;
}
// Planets visible this evening or before dawn, moon phase, and the next meteor shower.
function skyReport(){
  const now = Date.now(), d = state.wx.daily, off = (state.wx.utc_offset_seconds || 0) * 1000;
  const inst = iso => Date.parse(iso + 'Z') - off;
  const sunset = inst(d.sunset[0]), sunrise1 = inst(d.sunrise[1]);
  const evening = Math.max(now, sunset + 75 * 60e3), dawn = sunrise1 - 75 * 60e3;
  const planets = [];
  for (const p of ['Venus', 'Jupiter', 'Mars', 'Saturn', 'Mercury']){
    const min = p === 'Mercury' ? 8 : 10;
    const ev = altAz(p, evening), sunEv = altAz('Sun', evening).alt;
    if (ev.alt > min && sunEv < -6){ planets.push({ p, when:'Evening', where: `${ev.alt > 45 ? 'High' : ev.alt > 20 ? 'Partway up' : 'Low'} in the ${COMPASS_LONG[dir8(ev.az)]}` }); continue; }
    const dw = altAz(p, dawn), sunDw = altAz('Sun', dawn).alt;
    if (dw.alt > min && sunDw < -6) planets.push({ p, when:'Before dawn', where: `${dw.alt > 45 ? 'High' : dw.alt > 20 ? 'Partway up' : 'Low'} in the ${COMPASS_LONG[dir8(dw.az)]}` });
  }
  const mp = moonPhase(), illum = Math.round((1 - Math.cos(2 * Math.PI * mp)) / 2 * 100);
  const rise = nextCross('Moon', now - 3600e3, 0.125, true), set = nextCross('Moon', now - 3600e3, 0.125, false);
  return { planets, illum, mp, rise, set, shower: nextShower(), clouds: nightClouds() };
}
// Time of day in the location's time zone.
const fmtTime = ms => ms == null ? '--' : new Date(ms).toLocaleTimeString('en-US', { hour:'numeric', minute:'2-digit', ...tzOpt() }).toLowerCase();
// Tonight's Sky screen.
function renderSky(){
  const r = skyReport();
  const sh = r.shower, shTxt = !sh ? '--' : sh.days <= 1 ? `${sh.name} peak ${sh.days <= 0 ? 'tonight' : 'tomorrow night'}!` : `${sh.name} in ${sh.days} days`;
  const view = r.clouds == null ? '--' : (r.clouds < 25 && r.illum < 60) ? 'Great' : r.clouds < 25 ? 'Good (bright moon)' : r.clouds < 60 ? 'Fair' : 'Poor — cloudy';
  $('#skyPlanets').innerHTML = `<div class="sub">Planets Tonight</div>` + (r.planets.length
    ? r.planets.map(x => `<div class="row"><span class="k">${x.p}:</span><span>${x.where}<small>${x.when === 'Evening' ? 'after sunset' : 'before dawn'}</small></span></div>`).join('')
    : '<div class="row"><span>No bright planets well placed tonight</span></div>') +
    `<div class="sub">Meteor Showers</div><div class="row"><span class="k">Next:</span><span>${esc(shTxt)}${sh ? `<small>up to ${sh.rate}/hr</small>` : ''}</span></div>
     <div class="row"><span class="k">Stargazing:</span><span>${view}</span></div>`;
  $('#skyMoon').innerHTML = `${moonSVG(r.mp)}<div class="mn yellow">${moonName(r.mp)}</div><div class="ex">${r.illum}% illuminated</div>
    <div class="ex">Moonrise <b>${fmtTime(r.rise)}</b> · Moonset <b>${fmtTime(r.set)}</b></div>`;
}

/* ================= outdoor activity ratings ================= */
function activityDay(){ const hr = +state.wx.hourly.time[currentHourIndex()].slice(11, 13); return hr < 15 ? 0 : 1; }
// Good / Fair / Poor ratings for outdoor activities today or tomorrow.
function activities(){
  const d = state.wx.daily, i = activityDay();
  const hi = toF(d.temperature_2m_max[i]), lo = toF(d.temperature_2m_min[i]), pp = d.precipitation_probability_max[i] ?? 0;
  const wind = imp() ? d.wind_speed_10m_max[i] : d.wind_speed_10m_max[i] / 1.609, uv = d.uv_index_max[i] ?? 0, code = d.weather_code[i], storm = code >= 95;
  const rate = (good, poor) => poor ? 'Poor' : good ? 'Good' : 'Fair';
  const why = [];
  const rainy = pp >= 60 ? 'Rain likely' : pp >= 30 ? 'Chance of rain' : '';
  const out = [
    ['Running', rate(pp < 30 && hi >= 40 && hi <= 75 && wind < 18, pp >= 60 || hi > 90 || wind >= 25 || storm),
      rainy || (hi > 85 ? 'Hot — go early' : hi < 35 ? 'Cold — layer up' : wind >= 18 ? 'Breezy' : 'Comfortable temps')],
    ['Golf', rate(pp < 30 && wind < 15 && hi >= 55 && hi <= 88, pp >= 60 || wind >= 25 || hi < 40 || storm),
      storm ? 'Thunderstorms' : rainy || (wind >= 15 ? 'Windy' : hi < 55 ? 'Chilly' : 'Nice conditions')],
    ['Fishing', rate(wind < 12 && pp < 40, wind >= 22 || storm), storm ? 'Lightning risk' : wind >= 12 ? 'Choppy, windy' : rainy || 'Light winds'],
    ['Beach & Pool', rate(hi >= 80 && pp < 30 && code < 61, hi < 72 || pp >= 50 || storm), hi < 72 ? 'Too cool' : rainy || (uv >= 8 ? 'Very high UV — sunscreen' : 'Warm & dry')],
    ['Yard & Garden', rate(pp < 30 && hi >= 50 && hi <= 85 && lo > 36, pp >= 60 || lo <= 32 || hi > 92), lo <= 32 ? 'Freeze — protect plants' : lo <= 36 ? 'Frost possible' : rainy || (hi > 88 ? 'Hot — water early' : 'Good working weather')],
  ];
  const cl = nightClouds(), ill = (1 - Math.cos(2 * Math.PI * moonPhase())) / 2;
  const sled = snowmobiling(i);
  if (sled) out.push(sled);
  const hunt = huntingRow(i), ice = iceRow();
  if (hunt) out.push(hunt);
  if (ice) out.push(ice);
  if (cl != null) out.push(['Stargazing', cl < 25 && ill < 0.7 ? 'Good' : cl >= 60 ? 'Poor' : 'Fair', cl >= 60 ? 'Clouds tonight' : ill >= 0.7 ? 'Bright moon' : cl < 25 ? 'Clear skies' : 'Some clouds']);
  return { day: i, list: out };
}
/* Snowmobiling: needs a real snow base, then cold, calm, clear-ish weather. Shown only where/when snow is plausible. */
function snowmobiling(i){
  const w = state.wx, d = w.daily, h = w.hourly;
  if (!h.snow_depth) return null;
  const noon = h.time.findIndex(t => t.startsWith(d.time[i]) && t.endsWith('12:00'));
  const depthIn = (h.snow_depth[noon >= 0 ? noon : currentHourIndex()] || 0) * 39.37;
  const anySnow = h.snow_depth.some(v => v > 0.005) || d.weather_code.some(c => SNOW_CODES.includes(c));
  const m = locNow().m, wintry = Math.abs(state.loc.lat) >= 35 && (state.loc.lat > 0 ? (m >= 11 || m <= 3) : (m >= 5 && m <= 9));
  if (!anySnow && !wintry) return null;
  const hi = toF(d.temperature_2m_max[i]), feels = toF(d.apparent_temperature_min?.[i] ?? d.temperature_2m_min[i]);
  const wind = imp() ? d.wind_speed_10m_max[i] : d.wind_speed_10m_max[i] / 1.609, code = d.weather_code[i];
  const depth = imp() ? `${R(depthIn)} in` : `${R(depthIn * 2.54)} cm`;
  if (depthIn < 4) return ['Snowmobiling', 'Poor', depthIn < 0.5 ? 'No snow on the ground' : `Only ${depth} of snow`];
  if ([66, 67].includes(code)) return ['Snowmobiling', 'Poor', 'Freezing rain — icy'];
  if (hi > 40) return ['Snowmobiling', 'Poor', 'Too warm — slushy snow'];
  if (wind >= 30) return ['Snowmobiling', 'Poor', 'Blowing snow, poor visibility'];
  if (feels <= -20) return ['Snowmobiling', 'Poor', 'Dangerous wind chill'];
  let r = depthIn >= 10 ? 'Good' : 'Fair', note = depthIn >= 10 ? `${depth} snow base` : `Thin base (${depth})`;
  if (hi >= 34){ r = 'Fair'; note = 'Soft, slushy snow'; }
  else if (wind >= 20){ r = 'Fair'; note = 'Windy — blowing snow'; }
  else if (feels <= -5){ r = 'Fair'; note = 'Bitter cold — bundle up'; }
  else if ([75, 86].includes(code)){ r = 'Fair'; note = 'Heavy snow — low visibility'; }
  else if (r === 'Good' && SNOW_CODES.includes(code)) note = `Fresh snow on a ${depth} base`;
  return ['Snowmobiling', r, note];
}
const RATE_CLR = { Good:'#3ccf4e', Fair:'#ffd400', Poor:'#ff4b3e' };
// Outdoor Outlook screen.
function renderActivities(){
  const { list } = activities();
  $('#activities').classList.toggle('many', list.length > 7);
  $('#activities').innerHTML = list.map(([name, r, note]) => `<div class="arow"><span class="an">${name}</span>
      <span class="ar" style="background:${RATE_CLR[r]}">${r}</span><span class="aw">${esc(note)}</span></div>`).join('');
}

/* ================= comfort outlook: heat index, wind chill, frost ================= */
function comfortDays(){
  const d = state.wx.daily; if (!d.apparent_temperature_max) return [];
  return [0, 1, 2, 3, 4].map(i => {
    const fh = toF(d.apparent_temperature_max[i]), fl = toF(d.apparent_temperature_min[i]), lo = toF(d.temperature_2m_min[i]), flags = [];
    if (fh >= 103) flags.push(['Heat danger', '#ff3b30']); else if (fh >= 90) flags.push(['Heat caution', '#ff9a1f']);
    if (fl <= 0) flags.push(['Dangerous wind chill', '#a64dff']); else if (fl <= 20) flags.push(['Wind chill', '#8fb4ff']);
    if (lo <= 32) flags.push(['Freeze', '#5cc8ff']); else if (lo <= 36) flags.push(['Frost possible', '#bfefff']);
    return { i, fh: d.apparent_temperature_max[i], fl: d.apparent_temperature_min[i], flags };
  });
}
// Show the Comfort Outlook only when a day has heat, wind chill or frost worth flagging.
const comfortAvail = () => !!state.wx && comfortDays().some(x => x.flags.length);
// Comfort Outlook screen.
function renderComfort(){
  const d = state.wx.daily, days = comfortDays(); if (!days.length) return;
  $('#comfort').innerHTML = days.map(x => `<div class="panel day">
      <div class="dn">${x.i === 0 ? 'Today' : dayName(d.time[x.i])}</div><small class="cf-l">FEELS LIKE</small>
      <div class="lohi"><div><small>HI</small><b class="yellow">${T(x.fh)}</b></div><div><small>LO</small><b class="cyan">${T(x.fl)}</b></div></div>
      <div class="cf-flags">${x.flags.length ? x.flags.map(([t, c]) => `<span style="background:${c}">${t}</span>`).join('') : '<em>Comfortable</em>'}</div></div>`).join('');
}

/* ================= national snow depth (NOAA NOHRSC snow analysis) ================= */
const NOHRSC = 'https://mapservices.weather.noaa.gov/raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer/export';
// NOAA's colors for each depth class, and the brighter colors we paint them with (they must show up on a dark map)
const SNOW_SRC = [[0xab,0xc1,0xbf],[0x66,0xc1,0xc4],[0x63,0xa9,0xcb],[0x50,0x79,0xc8],[0x3c,0x3f,0xc2],[0x57,0x20,0xc3],[0x7d,0x01,0xbb],[0xb4,0x04,0xb1],[0xa9,0x13,0x77],[0x99,0x2b,0x50],[0x8b,0x45,0x45]];
// one clearly different color per legend step (everything 100"+ shares the last one); [r, g, b, alpha]
const SNOW_DST = ['#c8dcf0','#ffffff','#9ad7ff','#3fa2ff','#2f5bff','#8a4dff','#c63cff','#ff4fd8','#ff4fd8','#ff4fd8','#ff4fd8']
  .map((h, i) => [...[1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)), i === 0 ? 150 : 255]);   // a light dusting is see-through
// legend: [inches label, metric label, color index]
const SNOW_LEG = [['Under 2"','Under 5 cm',0], ['2–4"','5–10 cm',1], ['4–10"','10–25 cm',2], ['10–20"','25–50 cm',3], ['20–40"','50 cm–1 m',4],
  ['40–60"','1–1.5 m',5], ['5–8 ft','1.5–2.5 m',6], ['8 ft+','2.5 m+',7]];
const MAP_LAND = '#474f70';   // the base map's land color, so legend swatches look exactly like the map
let snowLayer = null, snowTiles = null, snowLabels = null, snowZoom = null, snowBucket = null, snowErrs = 0;
// October through May: when the snow screens can appear.
const snowSeason = () => { const m = locNow().m; return m >= 10 || m <= 5; };
const SNOW_US = [[23, -127], [51, -65]];
/* paint NOAA's depth colors with ours (pixels in place) */
function recolorSnow(d){
  for (let k = 0; k < d.length; k += 4){
    if (d[k + 3] < 20){ d[k + 3] = 0; continue; }
    let best = -1, bd = 1e9;
    for (let c = 0; c < SNOW_SRC.length; c++){ const s = SNOW_SRC[c], e = (d[k] - s[0]) ** 2 + (d[k + 1] - s[1]) ** 2 + (d[k + 2] - s[2]) ** 2; if (e < bd){ bd = e; best = c; } }
    if (bd > 2500){ d[k + 3] = 0; continue; }          // not one of the depth colors (e.g. "no snow")
    d[k] = SNOW_DST[best][0]; d[k + 1] = SNOW_DST[best][1]; d[k + 2] = SNOW_DST[best][2]; d[k + 3] = SNOW_DST[best][3];
  }
}
/* Map tiles cut from NOAA's snow analysis at whatever zoom is on screen, so zooming in stays sharp. */
/* ---- fast snow tiles ----
   NOAA's server answers most requests in a fraction of a second but randomly stalls for ~20 s, so:
   finished (recolored) tiles are kept in the browser's cache and shown instantly next time; a stalled request is
   asked again after 4 s; yesterday's copy fills a gap while today's loads; and the national view is preloaded. */
const SNOW_CACHE = 'sw24-snow-v1', SNOW_FRESH = 3 * 3600e3, SNOW_KEEP = 3 * 864e5;
const snowMem = new Map();                       // tile key -> { blob, at }
// Cache key for one snow-depth tile.
const snowKey = (z, x, y) => `https://sw24.local/snow/${z}/${x}/${y}`;
// A saved snow tile, from memory or the browser's cache.
async function snowCacheGet(key){
  if (snowMem.has(key)) return snowMem.get(key);
  try{
    const r = await (await caches.open(SNOW_CACHE)).match(key); if (!r) return null;
    const v = { blob: await r.blob(), at: +r.headers.get('x-at') || 0 };
    if (Date.now() - v.at > SNOW_KEEP) return null;
    snowMem.set(key, v); return v;
  }catch{ return null; }
}
// Save a snow tile in memory and in the browser's cache.
function snowCachePut(key, blob){
  const v = { blob, at: Date.now() }; snowMem.set(key, v);
  try{ caches.open(SNOW_CACHE).then(c => c.put(key, new Response(blob, { headers:{ 'content-type':'image/png', 'x-at': String(v.at) } }))).catch(() => {}); }catch{}
}
// NOAA snow-analysis image URL for one map tile.
function snowTileUrl(z, x, y, size, salt){
  const R = 20037508.342789244, span = 2 * R / 2 ** z * (size / 256);
  const minx = -R + x * span, maxy = R - y * span;
  return NOHRSC + '?' + new URLSearchParams({ bbox:[minx, maxy - span, minx + span, maxy].join(','), bboxSR:3857, imageSR:3857, size:`${size},${size}`,
    layers:'show:0,3', format:'png32', transparent:true, f:'image', t: Math.floor(Date.now() / SNOW_FRESH) + (salt ? '-' + salt : '') });
}
/* download one tile from NOAA, retrying a stalled request, then recolor it; resolves to a PNG blob */
async function snowDownload(z, x, y, size){
  const once = salt => { const ac = new AbortController();
    const pr = fetch(snowTileUrl(z, x, y, size, salt), { signal: ac.signal }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); });
    return { pr, ac }; };
  // ask once; if NOAA hasn't answered in 4 s, ask again and take whichever answer comes first
  const tries = [once(0)]; let settled = false;
  const hedge = new Promise(res => setTimeout(res, 4000)).then(() => { if (settled) return new Promise(() => {}); const t = once(1); tries.push(t); return t.pr; });
  const any = ps => new Promise((res, rej) => { let n = ps.length; ps.forEach(p => p.then(res, e => { if (--n === 0) rej(e); })); });
  const first = tries[0].pr.catch(e => hedge.then(() => tries[1].pr).catch(() => { throw e; }));
  const blob = await Promise.race([any([first, hedge]), new Promise((_, rej) => setTimeout(() => rej(new Error('snow tile timed out')), 45000))])
    .finally(() => { settled = true; tries.forEach(t => t.ac.abort()); });
  const bmp = await createImageBitmap(blob), cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
  const ctx = cv.getContext('2d'); ctx.drawImage(bmp, 0, 0);
  const im = ctx.getImageData(0, 0, cv.width, cv.height); recolorSnow(im.data); ctx.putImageData(im, 0, 0);
  return new Promise(res => cv.toBlob(res, 'image/png'));
}
const snowPending = new Map();
/* a tile, as fresh as possible: { blob, fresh } via callback(s) — stale copy first if that's all we have */
async function snowTile(z, x, y, size, onBlob){
  const key = snowKey(z, x, y), c = await snowCacheGet(key);
  if (c){ onBlob(c.blob); if (Date.now() - c.at < SNOW_FRESH) return; }
  let job = snowPending.get(key);
  if (!job){ job = snowDownload(z, x, y, size).then(bl => { snowCachePut(key, bl); return bl; }).finally(() => snowPending.delete(key)); snowPending.set(key, job); }
  try{ onBlob(await job); }catch(e){ if (!c) throw e; }
}
let SnowTilesCls = null;
// Leaflet layer that draws snow-depth tiles onto canvases (from the cache when possible, else from NOAA).
const SnowTiles = () => SnowTilesCls || (SnowTilesCls = L.GridLayer.extend({
  createTile(coords, done){
    const size = this.getTileSize(), tile = document.createElement('canvas');
    tile.width = size.x; tile.height = size.y;
    let first = true;
    snowTile(coords.z, coords.x, coords.y, size.x, async blob => {
      const bmp = await createImageBitmap(blob), ctx = tile.getContext('2d');
      ctx.clearRect(0, 0, size.x, size.y); ctx.drawImage(bmp, 0, 0, size.x, size.y);
      if (first){ first = false; done(null, tile); }
    }).catch(e => { if (first){ first = false; done(e, tile); } });
    return tile;
  },
}));
/* fetch the national view's tiles quietly in the background so the screen appears ready */
let snowWarmAt = 0;
// Preload the national snow tiles in the background so the screen appears instantly.
function warmSnow(){
  if (!inLower48() || !snowSeason() || Date.now() - snowWarmAt < SNOW_FRESH) return;
  snowWarmAt = Date.now();
  const sz = map2.getSize(); if (!sz.x) return;
  const z = Math.round(map2.getBoundsZoom(L.latLngBounds([[25, -124.5], [49, -67.5]]), false, L.point(20, 20)));
  const tz = z - 1;   // 512-px tiles: one tile zoom below the map zoom covers the same area
  const nw = L.CRS.EPSG3857.latLngToPoint(L.latLng(SNOW_US[1][0], SNOW_US[0][1]), tz).divideBy(256).floor();
  const se = L.CRS.EPSG3857.latLngToPoint(L.latLng(SNOW_US[0][0], SNOW_US[1][1]), tz).divideBy(256).floor();
  const jobs = [];
  for (let x = nw.x; x <= se.x; x++) for (let y = nw.y; y <= se.y; y++) jobs.push([tz, x, y]);
  const next = () => { const j = jobs.shift(); if (j) snowTile(j[0], j[1], j[2], 512, () => {}).catch(() => {}).finally(next); };
  next(); next(); next();
}
/* city names for orientation: the big ones zoomed out, more cities as you zoom in */
function placeSnowLabels(){
  if (!snowLabels || map2Mode !== 'snow') return;
  snowLabels.clearLayers();
  const z = map2.getZoom(), size = map2.getSize(), view = map2.getBounds().pad(-0.02);
  const list = z < 5.5 ? NAT_CITIES.slice(0, 24) : [...NAT_CITIES, ...CITIES.filter(c => c.country === 'US')];
  const minGap = z < 5.5 ? size.x * 0.13 : size.x * 0.09, placed = [], seen = new Set();
  for (const c of list){
    const key = c.name + c.lat; if (seen.has(key) || !view.contains([c.lat, c.lon])) continue; seen.add(key);
    const p = map2.latLngToContainerPoint([c.lat, c.lon]);
    if (placed.some(q => Math.abs(q.x - p.x) < minGap && Math.abs(q.y - p.y) < minGap * 0.4)) continue;
    placed.push(p);
    L.marker([c.lat, c.lon], { interactive:false, icon: L.divIcon({ className:'', iconSize:[0, 0], html:`<div class="snow-city"><i></i>${esc(c.name)}</div>` }) }).addTo(snowLabels);
  }
}
/* the snow map can be zoomed and dragged; the other maps on this screen stay fixed */
function setMap2Interactive(on){
  ['dragging', 'scrollWheelZoom', 'doubleClickZoom', 'touchZoom', 'boxZoom'].forEach(h => map2[h] && (on ? map2[h].enable() : map2[h].disable()));
  if (on && !snowZoom) snowZoom = L.control.zoom({ position:'topright' }).addTo(map2);
  if (!on && snowZoom){ snowZoom.remove(); snowZoom = null; }
  document.body.classList.toggle('map2-live', on);
}
// Touching or scrolling a zoomable map holds the rotation on that screen.
function holdForExplore(){ if (document.body.classList.contains('map2-live') && !state.paused) togglePause(); }
/* Let the person zoom and drag the map on this screen. Touching it holds the rotation here (▶ Resume carries on).
   onMove redraws anything that depends on the view; returns the cleanup that locks the map again. */
function explore(onMove, opts = {}){
  setMap2Interactive(true);
  map2.setMinZoom(opts.min ?? 3); map2.setMaxZoom(opts.max ?? 8);
  map2.setMaxBounds(L.latLngBounds(opts.bounds || SNOW_US).pad(0.25));
  const box = $('#map2'), hold = () => holdForExplore();
  box.addEventListener('pointerdown', hold); box.addEventListener('wheel', hold, { passive:true });
  if (onMove) map2.on('zoomend moveend', onMove);
  return () => {
    if (onMove) map2.off('zoomend moveend', onMove);
    box.removeEventListener('pointerdown', hold); box.removeEventListener('wheel', hold);
    setMap2Interactive(false);
    map2.setMaxBounds(null); map2.setMinZoom(0); map2.setMaxZoom(12);
    setMap2('obs');
  };
}
// National Snow Depth screen (zoomable).
function showSnowMap(){
  snowLayer = snowLayer || L.layerGroup();
  snowLabels = snowLabels || L.layerGroup().addTo(snowLayer);
  const bucket = Math.floor(Date.now() / SNOW_FRESH);   // NOAA updates daily; look for a new one every 3 hours
  if (!snowTiles || snowBucket !== bucket){
    if (snowTiles) snowLayer.removeLayer(snowTiles);
    snowBucket = bucket; snowErrs = 0;
    snowTiles = new (SnowTiles())({ tileSize:512, bucket, bounds:L.latLngBounds(SNOW_US), keepBuffer:1, updateWhenZooming:false, zIndex:2 });
    snowTiles.on('load', () => { if (snowErrs < 3) $('#snowMsg').style.display = 'none'; });
    snowTiles.on('tileerror', () => { if (++snowErrs >= 3){ const m = $('#snowMsg'); m.textContent = 'Snow analysis unavailable right now'; m.style.display = 'block'; } });
    snowTiles.on('tileload', () => { snowErrs = 0; });
    snowLayer.addLayer(snowTiles);
  }
  setMap2('snow');
  setMap2Interactive(true);
  map2.setMaxBounds(L.latLngBounds(SNOW_US).pad(0.25));
  map2.setMinZoom(3); map2.setMaxZoom(10);
  map2.invalidateSize();
  map2.fitBounds([[25, -124.5], [49, -67.5]], { padding:[10, 10], animate:false });
  $('#snowLegend').innerHTML = '<span class="leg-name">SNOW DEPTH</span>' + SNOW_LEG.map(([inch, met, k]) =>
    { const [r, g, b, a] = SNOW_DST[k], c = `rgba(${r},${g},${b},${(a / 255).toFixed(2)})`;
      return `<span class="sw"><i style="background:linear-gradient(${c},${c}),${MAP_LAND}"></i>${imp() ? inch : met}</span>`; }).join('');
  const msg = $('#snowMsg'); msg.textContent = 'Loading snow analysis…'; msg.style.display = 'block';
  if (!snowTiles.isLoading?.()) setTimeout(() => { if (snowErrs < 3) msg.style.display = 'none'; }, 1500);
  placeSnowLabels();
  map2.on('zoomend moveend', placeSnowLabels);
  const box = $('#map2'), hold = () => holdForExplore();
  box.addEventListener('pointerdown', hold); box.addEventListener('wheel', hold, { passive:true });
  return () => {
    map2.off('zoomend moveend', placeSnowLabels);
    box.removeEventListener('pointerdown', hold); box.removeEventListener('wheel', hold);
    setMap2Interactive(false);
    map2.setMaxBounds(null); map2.setMinZoom(0); map2.setMaxZoom(12);
    msg.style.display = 'none'; setMap2('obs');
  };
}

/* ================= severe storm outlook (NOAA Storm Prediction Center, days 1-3) ================= */
const SPC_CAT = { TSTM:[0,'General thunderstorms','#C1E9C1'], MRGL:[1,'Marginal','#66A366'], SLGT:[2,'Slight','#FFE066'],
  ENH:[3,'Enhanced','#FFA366'], MDT:[4,'Moderate','#E06666'], HIGH:[5,'High','#EE99EE'] };
// Storm Prediction Center categorical outlooks for days 1–3.
async function fetchSpc(){
  const days = await Promise.all([1, 2, 3].map(d => getJSON(`https://www.spc.noaa.gov/products/outlook/day${d}otlk_cat.lyr.geojson`).catch(() => null)));
  if (days.every(d => !d)) throw new Error('storm prediction center unavailable');
  return days.map(j => (j?.features || []).filter(f => f.geometry && SPC_CAT[f.properties.LABEL]));
}
// Is a point inside a polygon ring? (ray casting)
function ringHas(ring, x, y){
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++){
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// Is a point inside a GeoJSON Polygon or MultiPolygon (and not in a hole)?
function geomHas(g, lon, lat){
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return polys.some(p => ringHas(p[0], lon, lat) && !p.slice(1).some(h => ringHas(h, lon, lat)));
}
// Risk level 0–5 of an outlook area.
const spcLevel = f => SPC_CAT[f.properties.LABEL]?.[0] ?? -1;
/* the highest category covering the location on day d (0-2), or null */
function spcLocal(d){
  let best = null;
  for (const f of state.spc?.[d] || []) if (geomHas(f.geometry, state.loc.lon, state.loc.lat) && (!best || spcLevel(f) > spcLevel(best))) best = f;
  return best ? best.properties.LABEL : null;
}
// Show the storm outlook when any day has a marginal risk or higher somewhere.
const spcAvail = () => inLower48() && !!state.spc && state.spc.some(day => day.some(f => spcLevel(f) >= 1));
// "Today", "Wednesday", ...
const spcDayName = d => d === 0 ? 'Today' : state.wx ? dayName(state.wx.daily.time[d], true) : `Day ${d + 1}`;
// "Your area: Slight risk (2 of 5)" for day d.
function spcLocalText(d){
  const l = spcLocal(d);
  if (!l) return 'No severe risk for your area';
  const [lvl, name] = SPC_CAT[l];
  return lvl === 0 ? 'Your area: general thunderstorms' : `Your area: ${name} risk (${lvl} of 5)`;
}
let spcLayer = null, spcShowing = 0;
// Draw one day's outlook areas.
function drawSpcDay(d){
  spcShowing = d;
  spcLayer.clearLayers();
  [...(state.spc?.[d] || [])].sort((a, b) => spcLevel(a) - spcLevel(b)).forEach(f => {
    const c = SPC_CAT[f.properties.LABEL][2];
    L.geoJSON(f, { interactive:false, style:{ color:c, weight:2, fillColor:c, fillOpacity: spcLevel(f) === 0 ? 0.35 : 0.55 } }).addTo(spcLayer);
  });
  L.marker([state.loc.lat, state.loc.lon], { interactive:false, icon: L.divIcon({ className:'', html:'<div class="loc-dot"></div>', iconSize:[14, 14], iconAnchor:[7, 7] }) }).addTo(spcLayer);
  $('#spcDay').innerHTML = `<small>DAY ${d + 1} · ${esc(spcDayName(d).toUpperCase())}</small>${esc(spcLocalText(d))}`;
  updateSub();
}
// Severe Storm Outlook screen: shows days 1, 2 and 3 in turn.
function showSpc(){
  spcLayer = spcLayer || L.layerGroup();
  setMap2('spc');
  map2.invalidateSize();
  map2.fitBounds([[25, -124.5], [49, -67.5]], { padding:[10, 10], animate:false });
  $('#spcLegend').innerHTML = Object.entries(SPC_CAT).map(([k, [lvl, name, c]]) =>
    `<span class="sw"><i style="background:${c}"></i>${lvl ? `${lvl} ${name}` : 'T-storms'}</span>`).join('');
  drawSpcDay(0);
  const t1 = setTimeout(() => state.paused || drawSpcDay(1), 7500), t2 = setTimeout(() => state.paused || drawSpcDay(2), 14000);
  const ex = explore(null);
  return () => { clearTimeout(t1); clearTimeout(t2); ex(); };
}
// Narration for the storm outlook.
function spcSpeak(){
  const l = spcLocal(0), any = state.spc[0].some(f => spcLevel(f) >= 1);
  const local = !l || SPC_CAT[l][0] === 0 ? 'No severe weather is expected in your area today' : `Your area is under a ${SPC_CAT[l][1].toLowerCase()} risk of severe storms today, level ${SPC_CAT[l][0]} of 5`;
  return `Here's the severe weather outlook from the Storm Prediction Center. ${local}${!l && any ? ', though strong storms are possible elsewhere' : ''}.`;
}

/* ================= drive-time (commute) forecast ================= */
function commuteWindows(){
  const h = state.wx.hourly, s = currentHourIndex(), today = h.time[s].slice(0, 10), wins = [];
  for (let k = s; k < h.time.length && wins.length < 2; k++){
    const hr = +h.time[k].slice(11, 13);
    if (hr !== 7 && hr !== 16) continue;
    const idx = [k, k + 1].filter(i => i < h.time.length);
    const date = h.time[k].slice(0, 10), part = hr === 7 ? 'Morning' : 'Evening';
    const name = date === today ? (part === 'Morning' ? 'This Morning' : 'This Evening')
      : `${new Date(date + 'T12:00Z').getUTCDay() === (new Date(today + 'T12:00Z').getUTCDay() + 1) % 7 ? 'Tomorrow' : dayName(date, true)} ${part}`;
    wins.push({ name, range: hr === 7 ? '7 – 9 AM' : '4 – 6 PM', idx, part });
  }
  return wins.map(w => commuteReport(w));
}
// Verdict and hazards for one commute window: ice, snow, fog, storms, heavy rain, crosswinds and sun glare.
function commuteReport(w){
  const h = state.wx.hourly, off = (state.wx.utc_offset_seconds || 0) * 1000, I = w.idx;
  const temps = I.map(i => h.temperature_2m[i]), codes = I.map(i => h.weather_code[i]), pp = Math.max(...I.map(i => h.precipitation_probability[i] ?? 0));
  const tF = Math.min(...temps.map(toF)), vis = h.visibility ? Math.min(...I.map(i => h.visibility[i] ?? 1e5)) : 1e5;
  const gust = h.wind_gusts_10m ? Math.max(...I.map(i => h.wind_gusts_10m[i] ?? 0)) : 0, gustMph = imp() ? gust : gust / 1.609;
  const clouds = h.cloud_cover ? I.reduce((a, i) => a + (h.cloud_cover[i] ?? 0), 0) / I.length : 50;
  const code = pp >= 40 ? Math.max(...codes) : codes[0];
  const haz = [];
  const wetCode = codes.some(c => c >= 51), freezing = codes.some(c => [56, 57, 66, 67].includes(c));
  if (freezing || (wetCode && pp >= 30 && tF <= 32)) haz.push(['Icy roads possible', 'bad']);
  if (codes.some(c => SNOW_CODES.includes(c)) && pp >= 30) haz.push(['Snow — slick roads', 'bad']);
  if (codes.some(c => c === 45 || c === 48) || vis < 1000) haz.push(['Dense fog', 'bad']); else if (vis < 4000) haz.push(['Patchy fog', 'warn']);
  if (codes.some(c => c >= 95)) haz.push(['Thunderstorms', 'bad']);
  else if (codes.some(c => [65, 82].includes(c)) && pp >= 40) haz.push(['Heavy rain', 'bad']);
  else if (wetCode && pp >= 40 && !haz.length) haz.push(['Wet roads', 'warn']);
  if (gustMph >= 40) haz.push([`Gusty crosswinds (${R(gust)} ${spdUnit()})`, 'warn']);
  const mid = Date.parse(h.time[I[0]] + 'Z') - off + 3600e3, sun = altAz('Sun', mid);
  if (sun.alt > 0 && sun.alt < 15 && clouds < 60){
    const dir = sun.az > 45 && sun.az < 135 ? 'east' : sun.az > 225 && sun.az < 315 ? 'west' : null;
    if (dir) haz.push([`Sun glare driving ${dir}`, 'warn']);
  }
  if (tF <= 32 && !haz.some(x => x[0].startsWith('Icy')) && h.precipitation_probability[Math.max(0, I[0] - 6)] >= 50) haz.push(['Watch for black ice', 'warn']);
  const level = haz.some(x => x[1] === 'bad') ? 'bad' : haz.length ? 'warn' : 'good';
  const verdict = { bad:'Leave extra time', warn:'Allow a few extra minutes', good:'Smooth commute' }[level];
  return { ...w, temp: temps[0], code, pp, haz, level, verdict, day: w.part === 'Morning' ? (sun.alt > -6 ? 1 : 0) : (sun.alt > -1 ? 1 : 0) };
}
// Drive Time Forecast screen.
function renderDrive(){
  const ws = commuteWindows();
  $('#drive').innerHTML = ws.map(c => `<div class="panel drv">
      <div class="dn">${esc(c.name)}</div><div class="drv-t">${c.range}</div>
      <div class="drv-mid"><div class="di icon-wrap">${icon(c.code, c.day)}</div><div><div class="drv-temp">${T(c.temp)}</div><div class="dc">${cond(c.code)}</div></div></div>
      <div class="drv-haz">${c.haz.length ? c.haz.map(([t, l]) => `<span class="hz ${l}">${l === 'bad' ? '⚠' : '•'} ${esc(t)}</span>`).join('') : '<span class="hz ok">✓ No travel problems expected</span>'}</div>
      <div class="drv-v ${c.level}">${c.verdict}</div></div>`).join('');
}
// Narration for the drive time forecast.
function driveSpeak(){
  return 'Your drive time forecast. ' + commuteWindows().map(c => `${c.name}: ${cond(c.code).toLowerCase()}, around ${R(c.temp)} degrees. ` +
    (c.haz.length ? c.haz.map(x => x[0].toLowerCase()).join(', ') + '. ' : '') + c.verdict + '.').join(' ');
}

/* ================= tropical outlook: areas the hurricane center is watching ================= */
async function fetchTropOutlook(){
  const q = id => nhcQuery(id).then(j => (j.features || []).filter(f => f.geometry), () => null);
  const areas = await q(3), points = await q(2), motion = await q(398);
  if (!areas && !points) throw new Error('hurricane center outlook unavailable');
  return { areas: areas || [], points: points || [], motion: motion || [] };
}
// First coordinate of any GeoJSON geometry.
const firstCoord = g => { let c = g.coordinates; while (Array.isArray(c[0])) c = c[0]; return c; };
// Tropical outlook areas to show: all in the U.S., otherwise those within 4,000 km.
function outlookShown(){
  const o = state.tropOutlook || { areas:[], points:[], motion:[] };
  const keep = f => { if (inUS()) return true; const [lon, lat] = firstCoord(f.geometry); return km(state.loc.lat, state.loc.lon, lat, lon) < 4000; };
  return { areas: o.areas.filter(keep), points: o.points.filter(keep), motion: o.motion.filter(keep) };
}
// "40%" or 40 -> 40 (null when missing).
const pct = v => { const n = parseInt(String(v ?? '').replace(/[^0-9]/g, ''), 10); return isFinite(n) ? n : null; };
// Color for a tropical outlook's 7-day risk (low yellow, medium orange, high red).
const RISK_CLR = r => /high/i.test(r) ? '#ff3b30' : /med/i.test(r) ? '#ff9a1f' : '#ffd400';
// Basin code -> Atlantic / Eastern Pacific / Central Pacific.
const BASIN_NAME = b => /^a/i.test(b || '') ? 'Atlantic' : /^e/i.test(b || '') ? 'Eastern Pacific' : /^c/i.test(b || '') ? 'Central Pacific' : 'Tropics';
// Draw tropical outlook areas, points and motion arrows.
function drawOutlook(layer){
  const o = outlookShown();
  o.areas.forEach(f => { const c = RISK_CLR(f.properties.risk7day);
    L.geoJSON(f, { interactive:false, style:{ color:c, weight:2.5, dashArray:'8 6', fillColor:c, fillOpacity:0.2 } }).addTo(layer); });
  o.motion.forEach(f => L.geoJSON(f, { interactive:false, style:{ color:'#ffffff', weight:2.5, dashArray:'4 6' } }).addTo(layer));
  o.points.forEach(f => { const p = f.properties, [lon, lat] = f.geometry.coordinates, c = RISK_CLR(p.risk7day);
    L.marker([lat, lon], { interactive:false, icon: L.divIcon({ className:'', iconSize:[0, 0],
      html:`<div class="tx-mark" style="color:${c}">✕<span>${pct(p.prob2day) ?? '?'}% / ${pct(p.prob7day) ?? '?'}%</span></div>` }) }).addTo(layer); });
  return o;
}
// Disturbances with their 2- and 7-day chances, most likely first.
function outlookItems(){
  const o = outlookShown(), src = o.points.length ? o.points : o.areas;
  return src.map(f => ({ basin: BASIN_NAME(f.properties.basin), p2: pct(f.properties.prob2day), p7: pct(f.properties.prob7day), risk: f.properties.risk7day || '' }))
    .sort((a, b) => (b.p7 ?? 0) - (a.p7 ?? 0));
}
// How many disturbances are being watched.
const outlookCount = () => outlookItems().length;
// Info box text for the tropical outlook.
function outlookInfo(){
  return outlookItems().slice(0, 3).map(x => `<div class="ts"><div class="tn" style="color:${RISK_CLR(x.risk)}">✕ ${x.basin} disturbance</div>
    <div>Chance of forming: ${x.p2 ?? '?'}% in 2 days · ${x.p7 ?? '?'}% in 7 days</div></div>`).join('');
}
// All outlook shapes (used to zoom the map to them).
function outlookFeatures(){ const o = outlookShown(); return [...o.areas, ...o.points]; }

/* ================= overnight dimming and burn-in protection (kiosk / TV mode) ================= */
function checkDim(){
  const v = settings.dim || '23-6';
  let on = false;
  if (v !== 'off' && document.body.classList.contains('kiosk')){
    const [a, b] = v.split('-').map(Number), hr = new Date().getHours();
    on = a > b ? (hr >= a || hr < b) : (hr >= a && hr < b);
  }
  if (params.has('dim')) on = true;      // ?dim forces it, for testing
  document.body.classList.toggle('dim', on);
}
// In kiosk mode, nudge the picture a few pixels every few minutes to avoid burn-in.
function burnShift(){
  const tv = $('.tv'); if (!tv) return;
  if (!document.body.classList.contains('kiosk')){ tv.style.transform = ''; return; }
  const r = () => Math.round(Math.random() * 8 - 4);   // a few pixels, every few minutes
  tv.style.transform = `translate(${r()}px, ${r()}px)`;
}
setInterval(() => { try{ checkDim(); }catch{} }, 30e3);
setInterval(() => { try{ burnShift(); }catch{} }, 180e3);

/* ================= 10-day forecast ================= */
function tenDayTrend(){
  const d = state.wx.daily, n = Math.min(10, d.time.length);
  if (n < 8) return '';
  const a = d.temperature_2m_max.slice(0, 5), b = d.temperature_2m_max.slice(5, n);
  const avg = v => v.reduce((x, y) => x + y, 0) / v.length, diff = toF(avg(b)) - toF(avg(a));
  const when = i => i === 0 ? 'today' : i === 1 ? 'tomorrow' : (i >= 7 ? 'next ' : '') + dayName(d.time[i], true);
  const wetDays = d.precipitation_probability_max.slice(0, n).map((p, i) => ({ p: p ?? 0, i })).filter(x => x.p >= 50);
  const temp = diff >= 6 ? 'Warmer weather is on the way for the second half of the period.' : diff <= -6 ? 'Cooler air arrives later in the period.' : 'Temperatures stay fairly steady through the period.';
  const rain = wetDays.length === 0 ? 'Mostly dry.' : wetDays.length === 1 ? `Best chance of rain: ${when(wetDays[0].i)}.`
    : `Rain chances on ${wetDays.length} days — the best ${when(wetDays.sort((x, y) => y.p - x.p)[0].i).replace(/^(?!today|tomorrow)/, 'on ')}.`;
  return `${temp} ${rain}`;
}
// 10-Day Forecast screen.
function renderTenDay(){
  const d = state.wx.daily, n = Math.min(10, d.time.length);
  let html = '';
  for (let i = 0; i < n; i++){
    html += `<div class="panel tday">
      <div class="dn">${i === 0 ? 'Today' : dayName(d.time[i])}<small>${new Date(d.time[i] + 'T12:00Z').toLocaleDateString('en-US', { month:'numeric', day:'numeric', timeZone:'UTC' })}</small></div>
      <div class="di icon-wrap">${icon(d.weather_code[i], 1)}</div>
      <div class="lohi"><div><small>HI</small><b class="yellow">${T(d.temperature_2m_max[i])}</b></div><div><small>LO</small><b class="cyan">${T(d.temperature_2m_min[i])}</b></div></div>
      <div class="dp">💧 ${d.precipitation_probability_max[i] ?? 0}%</div></div>`;
  }
  $('#tenday').innerHTML = html;
  $('#tendayNote').textContent = tenDayTrend();
}

/* ================= 8–14 day outlook (NOAA Climate Prediction Center) ================= */
const CPC = 'https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/cpc_8_14_day_outlk/MapServer/';
const CPC_STEPS = [33, 40, 50, 60, 70, 80, 90];
const CPC_CLR = {
  temp: { Above:['#ffd8a8','#ffb066','#ff8a3d','#f25a24','#d9301a','#b3170f','#800d0b'], Below:['#cfe5ff','#9cc8ff','#6aa6ff','#3d7dff','#2650d9','#1a33a8','#101f75'] },
  prcp: { Above:['#d4f2c4','#a6e08f','#74c95f','#45ad3a','#2a8a26','#186b18','#0d4f0d'], Below:['#f2dfc4','#e3c08f','#cf9a5c','#b07636','#8c5522','#6b3c14','#4d2a0c'] },
};
// Which color step a CPC probability falls in.
const cpcStep = p => Math.max(0, CPC_STEPS.filter(s => p >= s).length - 1);
// Fill color for a CPC outlook area.
const cpcColor = (kind, f) => f.properties.cat === 'Normal' ? '#b9bdc9' : (CPC_CLR[kind][f.properties.cat] || CPC_CLR[kind].Above)[cpcStep(+f.properties.prob)];
// NOAA CPC 8–14 day temperature and precipitation outlooks.
async function fetchCpc(){
  const q = id => getJSON(`${CPC}${id}/query?` + new URLSearchParams({ where:'1=1', outFields:'prob,cat,start_date,end_date', outSR:4326, maxAllowableOffset:0.02, f:'geojson' }));
  const [temp, prcp] = await Promise.all([q(0), q(1)]);
  const feats = j => (j.features || []).filter(f => f.geometry).sort((a, b) => (+a.properties.prob) - (+b.properties.prob));
  const t = feats(temp), p = feats(prcp);
  if (!t.length && !p.length) throw new Error('8–14 day outlook unavailable');
  const any = t[0] || p[0];
  return { temp: t, prcp: p, start: +any.properties.start_date, end: +any.properties.end_date };
}
// "Dec 9 – Dec 15" for the outlook period.
const cpcRange = () => { const c = state.cpc, o = { month:'short', day:'numeric', timeZone:'UTC' };
  return c ? `${new Date(c.start).toLocaleDateString('en-US', o)} – ${new Date(c.end).toLocaleDateString('en-US', o)}` : ''; };
/* what the outlook says at the forecast location: { cat, prob } (the highest-probability area covering it) */
function cpcLocal(kind){
  let best = null;
  for (const f of state.cpc?.[kind] || []) if (geomHas(f.geometry, state.loc.lon, state.loc.lat) && (!best || +f.properties.prob >= +best.properties.prob)) best = f;
  return best ? { cat: best.properties.cat, prob: Math.round(+best.properties.prob) } : null;
}
// "60% chance colder than normal" for the location.
function cpcWords(kind, l){
  if (!l) return 'No clear signal';
  const w = kind === 'temp' ? { Above:'warmer than normal', Below:'colder than normal', Normal:'near normal' }
                            : { Above:'wetter than normal', Below:'drier than normal', Normal:'near normal' };
  return l.cat === 'Normal' ? `Near normal (${l.prob}%)` : `${l.prob}% chance ${w[l.cat]}`;
}
// The 8–14 day outlook covers the lower 48 only.
const cpcAvail = () => inLower48() && !!state.cpc;
let cpcLayer = null, cpcKind = 'temp';
// Draw the temperature or precipitation outlook with its legend.
function drawCpc(kind){
  cpcKind = kind;
  cpcLayer.clearLayers();
  for (const f of state.cpc[kind]){ const c = cpcColor(kind, f);
    L.geoJSON(f, { interactive:false, style:{ color:c, weight:1, opacity:.95, fillColor:c, fillOpacity:.85 } }).addTo(cpcLayer); }
  L.marker([state.loc.lat, state.loc.lon], { interactive:false, icon: L.divIcon({ className:'', html:'<div class="loc-dot"></div>', iconSize:[14, 14], iconAnchor:[7, 7] }) }).addTo(cpcLayer);
  const name = kind === 'temp' ? 'TEMPERATURE' : 'PRECIPITATION', lo = kind === 'temp' ? 'COLDER' : 'DRIER', hi = kind === 'temp' ? 'WARMER' : 'WETTER';
  const ramp = (cat) => CPC_CLR[kind][cat].slice(0, 6).map(c => `<i style="background:${c}"></i>`);
  $('#cpcLegend').innerHTML = `<span class="leg-name">${name}</span><span class="cpc-end">${lo}</span>
    <span class="cpc-ramp">${ramp('Below').reverse().join('')}<i style="background:#b9bdc9" title="near normal"></i>${ramp('Above').join('')}</span><span class="cpc-end">${hi}</span>`;
  $('#cpcDay').innerHTML = `<small>${name} · ${esc(cpcRange().toUpperCase())}</small>Your area: ${esc(cpcWords(kind, cpcLocal(kind)))}`;
  updateSub();
}
// 8–14 Day Outlook screen: temperature, then precipitation.
function showCpc(){
  cpcLayer = cpcLayer || L.layerGroup();
  setMap2('cpc');
  map2.invalidateSize();
  map2.fitBounds([[25, -124.5], [49, -67.5]], { padding:[10, 10], animate:false });
  drawCpc('temp');
  const t = setTimeout(() => state.paused || drawCpc('prcp'), 9500);
  const ex = explore(null);
  return () => { clearTimeout(t); ex(); };
}
// Narration for the 8–14 day outlook.
function cpcSpeak(){
  const t = cpcLocal('temp'), p = cpcLocal('prcp'), s = state.cpc, o = { month:'long', day:'numeric', timeZone:'UTC' };
  const say = (kind, l) => !l ? null : l.cat === 'Normal' ? 'near-normal ' + (kind === 'temp' ? 'temperatures' : 'precipitation')
    : (kind === 'temp' ? { Above:'warmer', Below:'colder' } : { Above:'wetter', Below:'drier' })[l.cat] + '-than-normal ' + (kind === 'temp' ? 'temperatures' : 'conditions');
  const bits = [say('temp', t), say('prcp', p)].filter(Boolean);
  return `Looking ahead 8 to 14 days, ${new Date(s.start).toLocaleDateString('en-US', o)} through ${new Date(s.end).toLocaleDateString('en-US', o)}, ` +
    (bits.length ? `the Climate Prediction Center favors ${bits.join(' and ')} for your area.` : 'there is no strong signal for your area.');
}

/* ================= weather-matched music ================= */
function musicMood(){
  if (!state.wx) return ['SkyWatch Lounge', 'Jet Stream'];
  const c = state.wx.current, hr = +state.wx.hourly.time[currentHourIndex()].slice(11, 13), code = c.weather_code;
  if (hr >= 23 || hr < 5) return ['Overnight Ambient', 'SkyWatch Lounge'];                 // late night: calm
  if (code >= 95) return ['Night Drive', 'Overnight Ambient'];                               // storms: moody
  if (SNOW_CODES.includes(code)) return ['Overnight Ambient', 'SkyWatch Lounge'];            // snow: quiet
  if (code >= 51) return ['SkyWatch Lounge', 'Night Drive'];                                 // rain: mellow
  if (!c.is_day) return ['Night Drive', 'SkyWatch Lounge'];                                  // evening
  if (code <= 2 && hr < 11) return ['Morning Commute', 'Coastal Breeze'];                    // sunny morning: upbeat
  if (code <= 2 && toF(c.temperature_2m) >= 75) return ['Coastal Breeze', 'Jet Stream'];     // warm & sunny
  if (code <= 2) return ['Jet Stream', 'Coastal Breeze'];                                    // sunny
  return ['SkyWatch Lounge', 'Jet Stream'];                                                  // cloudy / foggy
}
Music.setMood(musicMood);

/* ================= forecast check: yesterday's forecast vs. what happened ================= */
async function fetchFcheck(loc){
  const n = locNow(), ymd = new Date(Date.UTC(n.y, n.m - 1, n.d - 1)).toISOString().slice(0, 10);
  return cached(`fcheck-${locKey(loc)}-${ymd}-${settings.units}`, 3 * 3600e3, async () => {
    const j = await getJSON('https://previous-runs-api.open-meteo.com/v1/forecast?' + new URLSearchParams({
      latitude: loc.lat, longitude: loc.lon, timezone:'auto', past_days:2, forecast_days:1,
      hourly:'temperature_2m,temperature_2m_previous_day1,precipitation,precipitation_previous_day1',
      ...unitParams(), precipitation_unit: imp() ? 'inch' : 'mm' }));
    const h = j.hourly || {}, idx = (h.time || []).map((t, i) => t.startsWith(ymd) ? i : -1).filter(i => i >= 0);
    if (idx.length < 20) throw new Error('forecast history not available yet');
    const vals = a => idx.map(i => a?.[i]).filter(v => v != null);
    const mx = a => Math.max(...vals(a)), mn = a => Math.min(...vals(a)), sum = a => vals(a).reduce((x, y) => x + y, 0);
    if (!vals(h.temperature_2m_previous_day1).length) throw new Error('forecast history not available yet');
    const fc = { hi: mx(h.temperature_2m_previous_day1), lo: mn(h.temperature_2m_previous_day1), pr: sum(h.precipitation_previous_day1) };
    let ob = { hi: mx(h.temperature_2m), lo: mn(h.temperature_2m), pr: sum(h.precipitation), src:'weather model analysis' };
    if (inUS()) try{   // official observed high/low from NOAA where available
      const st = await acisStation(loc);
      if (st){
        const a = await getJSON('https://data.rcc-acis.org/StnData?' + new URLSearchParams({ params: JSON.stringify({ sid: st.sid, sdate: ymd, edate: ymd, elems:['maxt', 'mint', 'pcpn'] }) }));
        const r = a.data?.[0], num = v => v === 'T' ? 0 : (v == null || v === 'M' || isNaN(+v)) ? null : +v;
        if (r && num(r[1]) != null && num(r[2]) != null){
          const p = num(r[3]);
          ob = { hi: fromF(num(r[1])), lo: fromF(num(r[2])), pr: p == null ? ob.pr : (imp() ? p : p * 25.4),
                 src: st.name.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()) };
        }
      }
    }catch{}
    return { date: ymd, fc, ob };
  });
}
/* keep a short log of misses (in °F) to show a weekly accuracy score */
function fcheckLog(r){
  const k = 'sw24.fclog.' + locKey(), log = store.get(k) || {};
  log[r.date] = { h: Math.abs(toF(r.fc.hi) - toF(r.ob.hi)), l: Math.abs(toF(r.fc.lo) - toF(r.ob.lo)) };
  const keep = Object.keys(log).sort().slice(-7), out = {}; keep.forEach(d => out[d] = log[d]);
  store.set(k, out);
  const v = Object.values(out); return { days: v.length, avg: v.reduce((a, x) => a + (x.h + x.l) / 2, 0) / v.length };
}
// How close a forecast high/low was: Spot on / Close / Off a bit / Missed.
const missWord = eF => eF <= 1 ? 'Spot on!' : eF <= 3 ? 'Close' : eF <= 6 ? 'Off a bit' : 'Missed';
// Color for missWord.
const missClr = eF => eF <= 1 ? '#3ccf4e' : eF <= 3 ? '#8ff07a' : eF <= 6 ? '#ffd400' : '#ff4b3e';
// Did the rain forecast verify? (forecast vs. observed)
function rainCall(fc, ob){
  const t = imp() ? 0.01 : 0.3, wf = fc >= t, wo = ob >= t;
  return wf && wo ? ['Rain called correctly', '#3ccf4e'] : !wf && !wo ? ['Dry, as forecast', '#3ccf4e'] : wf ? ["Rain didn't show up", '#ffd400'] : ['Surprise rain', '#ff9a1f'];
}
// Rain amount text.
const amt = v => imp() ? `${v.toFixed(2)}"` : `${v.toFixed(1)} mm`;
// How Did We Do? screen: yesterday's forecast vs. what happened.
function renderFcheck(){
  const r = state.fcheck; if (!r) return;
  const eh = Math.abs(toF(r.fc.hi) - toF(r.ob.hi)), el = Math.abs(toF(r.fc.lo) - toF(r.ob.lo)), worst = Math.max(eh, el);
  const wk = fcheckLog(r), [rw, rc] = rainCall(r.fc.pr, r.ob.pr);
  const off = e => R(imp() ? e : e * 5 / 9);
  const card = (name, f, o, e) => `<div class="panel fc-card"><div class="dn">${name}</div>
      <div class="fc-row"><span>Forecast</span><b>${T(f)}</b></div><div class="fc-row"><span>Actual</span><b class="yellow">${T(o)}</b></div>
      <div class="fc-badge" style="background:${missClr(e)}">${missWord(e)}${e > 1 ? ` · off ${off(e)}°` : ''}</div></div>`;
  const verdict = worst <= 2 ? 'Nailed it! ⭐' : worst <= 4 ? 'Pretty close!' : worst <= 7 ? 'Not bad.' : 'We missed this one.';
  $('#fcheck').innerHTML = card('High', r.fc.hi, r.ob.hi, eh) + card('Low', r.fc.lo, r.ob.lo, el) +
    `<div class="panel fc-card"><div class="dn">Rain</div><div class="fc-row"><span>Forecast</span><b>${amt(r.fc.pr)}</b></div>
      <div class="fc-row"><span>Actual</span><b class="yellow">${amt(r.ob.pr)}</b></div><div class="fc-badge" style="background:${rc}">${rw}</div></div>
     <div class="panel fc-verdict"><b>${verdict}</b>${wk.days >= 2 ? ` · Our average miss over ${wk.days} days: ${off(wk.avg)}°` : ''}
      <small>Actual: ${esc(r.ob.src)}</small></div>`;
}
// Narration for the forecast check.
function fcheckSpeak(){
  const r = state.fcheck, eh = Math.abs(toF(r.fc.hi) - toF(r.ob.hi)), el = Math.abs(toF(r.fc.lo) - toF(r.ob.lo));
  return `How did we do? Yesterday we forecast a high of ${R(r.fc.hi)} and a low of ${R(r.fc.lo)}. ` +
    `The actual high was ${R(r.ob.hi)}, and the low was ${R(r.ob.lo)}. ` + (Math.max(eh, el) <= 2 ? 'We nailed it!' : Math.max(eh, el) <= 4 ? 'Pretty close!' : 'We missed that one a bit.');
}

/* ================= winter weather center ================= */
const WINTER_ALERT = /Winter Storm|Blizzard|Ice Storm|Winter Weather|Wind Chill|Freezing Rain|Lake Effect Snow|Snow Squall|Extreme Cold|Cold Weather/;
const ICE_CODES = [56, 57, 66, 67];
// Snow, ice and wind chill for the next 3 days, and whether winter weather is coming.
function winterInfo(){
  const w = state.wx, d = w.daily, h = w.hourly, cmIn = v => (v || 0) / 2.54;
  const days = [0, 1, 2].filter(i => d.time[i]).map(i => {
    const hrs = h.time.map((t, k) => t.startsWith(d.time[i]) ? k : -1).filter(k => k >= 0);
    return { i, date: d.time[i], snowIn: cmIn(d.snowfall_sum?.[i]),
      ice: hrs.some(k => ICE_CODES.includes(h.weather_code[k]) && (h.precipitation_probability[k] ?? 0) >= 30),
      feels: d.apparent_temperature_min?.[i] ?? d.temperature_2m_min[i] };
  });
  const alerts = state.alerts.filter(a => WINTER_ALERT.test(a.event || ''));
  // school-delay estimate for the next school morning: snow and ice from 6 PM the evening before through 8 AM
  const s = currentHourIndex(), hr = +h.time[s].slice(11, 13), target = hr < 8 ? 0 : 1, tDate = d.time[target];
  const wd = new Date(tDate + 'T12:00Z').getUTCDay();
  let snow = 0, ice = false;
  h.time.forEach((t, k) => {
    const day = t.slice(0, 10), hh = +t.slice(11, 13);
    const inWin = (day === tDate && hh <= 8) || (target === 1 && day === d.time[0] && hh >= 18);
    if (!inWin) return;
    snow += cmIn(h.snowfall?.[k]);
    if (ICE_CODES.includes(h.weather_code[k]) && (h.precipitation_probability[k] ?? 0) >= 30) ice = true;
  });
  const feelsF = toF(d.apparent_temperature_min?.[target] ?? d.temperature_2m_min[target]);
  let risk = 'Low', why = 'No wintry weather expected';
  if (ice || snow >= 2 || alerts.some(a => /Warning|Blizzard|Ice Storm/.test(a.event))){ risk = 'High'; why = ice ? 'Freezing rain on the roads' : snow >= 2 ? `About ${snow.toFixed(1)}" of snow overnight` : 'Winter storm warning'; }
  else if (snow >= 0.5 || feelsF <= -10){ risk = 'Moderate'; why = snow >= 0.5 ? `Light snow overnight (${snow.toFixed(1)}")` : 'Dangerous wind chills'; }
  else if (snow > 0.05 || feelsF <= 0){ risk = 'Low'; why = snow > 0.05 ? 'A dusting is possible' : 'Bitter cold morning'; }
  const weekend = wd === 0 || wd === 6;
  const active = alerts.length > 0 || days.some(x => x.snowIn >= 0.1 || x.ice || toF(x.feels) <= 10);
  return { days, alerts, risk, why, weekend, target, active };
}
// Show the Winter Weather Center only when winter weather is coming.
const winterAvail = () => !!state.wx && winterInfo().active;
// Snow amount text (inches arrive as numbers).
function snowAmt(inch){ if (inch < 0.1) return inch > 0.01 ? 'Trace' : '—'; return imp() ? `${inch < 1 ? inch.toFixed(1) : R(inch)}"` : `${R(inch * 2.54)} cm`; }
// Winter Weather Center screen.
function renderWinter(){
  const w = winterInfo(), d = state.wx.daily, RISK = { Low:'#3ccf4e', Moderate:'#ffd400', High:'#ff4b3e' };
  const card = x => `<div class="panel wday"><div class="dn">${x.i === 0 ? 'Today' : dayName(x.date, true)}</div>
      <div class="w-snow">❄ <b>${snowAmt(x.snowIn)}</b><small>snow</small></div>
      ${x.ice ? '<div class="w-ice">⚠ Freezing rain</div>' : '<div class="w-ice none">No ice expected</div>'}
      <div class="w-chill"><small>FEELS LIKE LOW</small><b class="${toF(x.feels) <= 10 ? 'cold' : ''}">${T(x.feels)}</b></div></div>`;
  $('#winter').innerHTML = w.days.map(card).join('') +
    `<div class="panel w-alerts"><div class="sub">Winter Alerts</div>${w.alerts.length ? w.alerts.slice(0, 3).map(a => `<div class="w-al">⚠ ${esc(a.event)}</div>`).join('') : '<div class="w-none">No winter alerts in effect</div>'}</div>
     <div class="panel w-school"><div class="sub">School Delay Risk · ${w.target === 0 ? 'This morning' : 'Tomorrow morning'}</div>
       ${w.weekend ? '<div class="w-none">No school — it\'s the weekend</div>' : `<div class="w-risk" style="background:${RISK[w.risk]}">${w.risk}</div><div class="w-why">${esc(w.why)}</div>`}
       <small>SkyWatch estimate — always check with your school district</small></div>`;
}
// Narration for the Winter Weather Center.
function winterSpeak(){
  const w = winterInfo(), snowDays = w.days.filter(x => x.snowIn >= 0.1), iceDays = w.days.filter(x => x.ice);
  let t = 'Now, the Winter Weather Center. ';
  if (w.alerts.length) t += `A ${w.alerts[0].event} is in effect. `;
  if (snowDays.length) t += snowDays.map(x => `${x.i === 0 ? 'Today' : dayName(x.date, true)}, about ${snowAmt(x.snowIn).replace('"', ' inches').replace('Trace', 'a trace')} of snow.`).join(' ') + ' ';
  if (iceDays.length) t += `Watch for freezing rain ${iceDays[0].i === 0 ? 'today' : 'on ' + dayName(iceDays[0].date, true)}. `;
  if (!w.weekend) t += `The school delay risk for ${w.target === 0 ? 'this' : 'tomorrow'} morning is ${w.risk.toLowerCase()}.`;
  return t;
}
