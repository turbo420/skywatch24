# ☁️ SkyWatch 24 — Your Retro 24-Hour Weather Channel

**SkyWatch 24** turns any browser, TV, or Raspberry Pi into a nonstop, retro-style local weather channel — the kind you'd leave on in the background, inspired by the classic "local forecast" cable broadcasts of the '80s and '90s. It cycles through about 30 full-screen forecast segments with live radar, a scrolling crawl, a calm narrator, and smooth background music.

### ▶ **[Watch it live: turbo420.github.io/skywatch24](https://turbo420.github.io/skywatch24/)**

No app to install, no account, no API keys — it's a static web page that pulls live data straight from free, public weather services.

> SkyWatch 24 is an original design. It isn't affiliated with, and doesn't reproduce the branding of, any real TV network.

---

## Contents

- [Features](#features)
- [The segments](#the-segments)
- [Controls](#controls)
- [Settings](#settings)
- [Web address options](#web-address-options)
- [Running it on a TV](#running-it-on-a-tv)
- [Running it yourself](#running-it-yourself)
- [Data sources](#data-sources)
- [How it works](#how-it-works)
- [Project layout](#project-layout)
- [Troubleshooting](#troubleshooting)
- [Credits](#credits)

---

## Features

**A real "channel" experience**
- Automatic rotation through forecast segments, each with its own timing, title bar, and retro wipe transition
- "**Local on the 8s**" — the local forecast restarts at :08, :18, :28 … past every hour
- Station breaks between segments: station IDs, "Coming up…" promos, *This Day in Weather History*, and weather trivia
- A scrolling **crawl** with conditions, a forecaster's note, holiday greetings, alerts, and tropical updates
- Three looks: **1980s classic**, **1990s**, and **2000s glossy**, plus smooth or **pixel-art** weather icons
- Day/night sky backgrounds, and seasonal decorations (fall leaves, winter snowflakes, spring petals)
- **The Weather Story** — a big headline for the days ahead ("COLD SNAP ARRIVES THURSDAY"), picked automatically from the forecast
- **English or Español** — screens, crawl and narrator in Spanish
- **Split screen** for wide monitors (a live "At a Glance" side panel), an optional **old-TV look** (scanlines, curved glass, VHS tracking), **desktop alerts**, and your own **screen order**
- **Winter extras** — White Christmas odds, season snowfall vs. normal, a smooth snowfall-forecast map, NOAA's Winter Storm Severity map, and spotter storm reports
- **📱 Phone remote** — scan a QR code to control the TV from your phone, and **🔗 Share** a link to any city and screen

**Radar & maps**
- Animated **local and national radar** with a classic green-to-red rain scale and a separate white-to-violet **snow** scale
- **Lightning** strikes from the last 15 minutes, glowing on the radar
- **Satellite** infrared loop (GOES-East / GOES-West / Himawari)
- **Zoom and drag** on the radar, national forecast, snow depth, storm outlook, 8–14 day outlook, and wind maps
- Animated **wind-flow** particle map, **national snow depth**, **severe storm outlook** (days 1–3), and **8–14 day outlook** maps

**Safety**
- NWS **weather alerts** with a dedicated alert screen and a red crawl
- A **severe-weather alarm** (tornado, severe thunderstorm, flash flood, hurricane, blizzard warnings) that jumps straight to the warning
- **Tropical updates**: hurricane cones, tracks and forecast points, plus areas the National Hurricane Center is watching

**Sound**
- A **narrator** that reads each segment in a calm, natural voice (Edge's free neural voices sound best), with on-screen captions
- **SkyWatch Radio** — six original background tracks generated live in your browser (smooth jazz, bossa nova, synthwave, funk, ambient, fusion). "Match the weather" mode picks music for the time of day and sky. Or add your own MP3s.

**Built for an always-on TV**
- Full-screen **kiosk mode**, overnight **dimming**, and anti burn-in pixel shifting
- Works offline from the last saved forecast, recovers automatically after the network drops or the computer sleeps
- Installable as an app (PWA), and resizes to any window or screen shape

---

## The segments

Segments appear when they're relevant — for example, the Winter Weather Center only shows up when snow, ice or bitter cold is coming, and the Tropical Update only when the tropics are active.

| Local | Maps | Planning | Extras |
|---|---|---|---|
| Next Few Hours (rain/snow timeline) | Snowfall Forecast map | Season Snowfall | White Christmas Watch (Dec 1–25) |
| Current Conditions | Local Radar | Drive Time Forecast | Outdoor Outlook (incl. snowmobiling, deer hunting, ice fishing) |
| Weather Alert | Regional Observations | Extended Forecast (5-day) | Air Quality & pollen |
| Today's Forecast | Wind Flow | 10-Day Forecast | Marine Forecast |
| Local Forecast (NWS text) | National Forecast | 8–14 Day Outlook | Tonight's Sky (planets, moon, meteors) |
| Hourly Forecast | Severe Storm Outlook | Your Weekend (Thu–Sat) | Aurora Watch |
| 48-Hour Outlook graph | National Snow Depth | Comfort Outlook (heat/wind chill/frost) | Earthquake Report |
| Winter Weather Center | National Radar | Travel Forecast | How Did We Do? (forecast check) |
| | Satellite | | Almanac (sun, moon, records & normals) |
| The Weather Story | Tropical Update / Outlook | Holiday Travel (airports) | Frost & Growing Season |
| Your Places (saved cities) | Wildfire Smoke | | River Levels & flooding |
| | Drought Monitor | | Tides (on the Marine screen) |
| | Winter Storm Severity | The Week in Review (Sun & Mon) | |
| | Storm Reports (past 48 h) | | |
| | 24-Hour Temp Change | | |

Any segment can be switched off in **⚙ Settings → Segments**.

---

## Controls

Move the mouse (or tap) to show the button bar; it fades away after a few seconds so the weather fills the window.

| Button / key | What it does |
|---|---|
| **City or ZIP** + Go | Change location (anywhere in the world) |
| **◎ My Location** | Use your device's location |
| **☆ Save** | Save this place; saved places can rotate automatically |
| **◀ / ▶** or **← / →** | Previous / next segment |
| **❚❚ Hold** or **Space** | Pause on the current segment |
| **°F / mph** | Switch imperial ↔ metric |
| **♪ Music** | Background music on/off — **N** skips to the next song |
| **🗣 Narrator** | Spoken narration on/off |
| **🔗** | Copy a link to this city and screen |
| **📱** | Phone remote — shows a QR code to scan |
| **⛶ Kiosk** or **K** | Full-screen TV mode (Esc to leave) |
| **D** | System status panel — shows every data source and when it last updated |
| **⚙ Settings** | Everything else (below) |

---

## Settings

- **Look** — 1980s, 1990s, or 2000s style
- **Screen shape** — classic 4:3 TV, fill the whole window, or split screen with a side panel (wide monitors)
- **Crawl speed** — slow, normal, fast
- **Icons** — smooth animated or pixel art
- **Narrator voice** — pick any installed voice, with a test button
- **Extras** — lightning, severe-weather alarm, Local on the 8s, seasonal decorations, station breaks, captions, overnight dimming hours
- **Saved locations** — and whether to cycle through them
- **Old-TV look** — scanlines, curved glass and VHS tracking
- **Desktop alerts** — a pop-up when a new weather alert is issued while SkyWatch is open
- **Screens** — choose which ones appear and drag them into your own order
- **Music** — station ("Match the weather", shuffle, or one track) and your own songs

Settings are stored in your browser, so each TV/phone/computer keeps its own.

---

## Web address options

Add these to the end of the address to set things up without touching any buttons — handy for TVs and kiosks. Combine them with `&`.

| Option | Example | What it does |
|---|---|---|
| `q` | `?q=Gordon, WI` or `?q=54838` | Start at a city or ZIP |
| `kiosk` | `?kiosk` | Full screen, no buttons |
| `fill` | `?fill` | Fill the whole screen instead of 4:3 |
| `era` | `?era=90s` | `80s`, `90s`, or `2000s` look |
| `icons` | `?icons=pixel` | Pixel-art icons |
| `seg` | `?seg=radar` | Open and hold on one segment (e.g. `radar`, `national`, `tenday`, `snowmap`) |
| `lang` | `?lang=es` | Spanish |
| `nointro` | `?nointro` | Skip the opening animation |
| `status` | `?status` | Open the system status panel |

Example for a living-room TV:

```
https://turbo420.github.io/skywatch24/?kiosk&fill&q=Viroqua, WI
```

---

## Running it on a TV

The easiest setup is a **Raspberry Pi** plugged into any TV (even an old tube TV with an HDMI-to-RCA adapter) that boots straight into SkyWatch 24. Step-by-step instructions are in **[KIOSK-SETUP.md](KIOSK-SETUP.md)** — use the live web address above instead of the local one if you don't want to copy the files to the Pi.

Any smart TV or streaming stick with a web browser also works: open the link and press **⛶ Kiosk**.

---

## Running it yourself

SkyWatch 24 is plain HTML, CSS, and JavaScript — no build step and no installs.

1. Download or clone this repository:
   ```
   git clone https://github.com/turbo420/skywatch24.git
   ```
2. Serve the folder with any simple web server (browsers block some features on `file://` pages), for example:
   ```
   cd skywatch24
   python -m http.server 8024
   ```
3. Open **http://localhost:8024** in your browser.

To host your own copy, fork the repository and turn on **Settings → Pages** (deploy from the `main` branch).

**Adding your own music:** put MP3 files in the `music/` folder and list them in `music/playlist.json`, for example:
```json
["smooth-jazz-1.mp3", { "file": "lounge.mp3", "title": "Late Night Lounge" }]
```
Only use music you have the rights to share. You can also pick songs in Settings without uploading them — those play only in your browser.

---

## Data sources

All data comes from free, public services that allow use from a web page without a key. SkyWatch 24 caches and paces its requests to stay well within their limits.

| Data | Source |
|---|---|
| Forecasts, hourly/daily data, regional & national temperatures, wind, snow depth, geocoding | [Open-Meteo](https://open-meteo.com) |
| Air quality & pollen, marine conditions | Open-Meteo Air Quality & Marine APIs |
| Forecast check (yesterday's forecast) | Open-Meteo Previous Runs API |
| Alerts, text forecasts, national warnings (U.S.) | [National Weather Service](https://www.weather.gov) |
| Radar | [RainViewer](https://www.rainviewer.com) |
| Lightning | NOAA [nowCOAST](https://nowcoast.noaa.gov) |
| Satellite | NASA [GIBS](https://earthdata.nasa.gov/gibs) |
| Hurricanes & tropical outlook | NOAA National Hurricane Center map services |
| Severe storm outlook | NOAA [Storm Prediction Center](https://www.spc.noaa.gov) |
| 8–14 day outlook | NOAA [Climate Prediction Center](https://www.cpc.ncep.noaa.gov) |
| National snow depth | NOAA NOHRSC snow analysis |
| Records, normals, observed highs/lows, season snowfall, White Christmas history | NOAA [ACIS](https://www.rcc-acis.org) |
| Winter Storm Severity Index | NOAA [Weather Prediction Center](https://www.wpc.ncep.noaa.gov) |
| Storm reports | NWS Local Storm Reports (NOAA map services) |
| Aurora outlook | NOAA [Space Weather Prediction Center](https://www.swpc.noaa.gov) |
| Earthquakes | [U.S. Geological Survey](https://earthquake.usgs.gov) |
| River levels & flood stages | NOAA [National Water Prediction Service](https://water.noaa.gov) |
| Tides | NOAA [Tides & Currents](https://tidesandcurrents.noaa.gov) |
| Wildfire smoke | NOAA smoke forecast (NDGD) |
| Drought | [U.S. Drought Monitor](https://droughtmonitor.unl.edu) |
| Phone remote relay | [ntfy.sh](https://ntfy.sh) |
| Base maps | Esri / OpenStreetMap contributors |

U.S.-only features (NWS alerts, storm outlook, snow depth, records) simply don't appear for locations outside the U.S.

---

## How it works

- **No server.** Everything runs in the browser; the "backend" is the public data services above.
- **Scheduler.** Each data source refreshes on its own timer (radar every 5 minutes, alerts every 3, forecasts every 10, outlooks hourly or daily). Failed sources back off gradually, and nothing is fetched while the page is hidden.
- **Radar.** Frames load newest-first, a couple at a time, and the loop only shows frames that have fully loaded. Radar requests are budgeted under RainViewer's per-connection limit, with an automatic cool-down if the server ever pushes back. RainViewer's colors are repainted client-side into the classic green-yellow-red rain scale and a white-blue-violet snow scale.
- **Snow map.** NOAA's snow analysis is cut into tiles, recolored, saved in the browser, and preloaded in the background so it appears instantly.
- **Narration & music.** Speech uses the browser's built-in voices (Web Speech API); SkyWatch Radio is synthesized in real time with the Web Audio API — no audio files.
- **Astronomy.** Planet positions, moonrise/moonset and moon phase are calculated in the browser from orbital elements.
- **Offline.** A service worker keeps the app itself available offline, and the last forecast is saved so the channel keeps running through internet outages.

---

## Project layout

```
index.html            Page structure: the TV screen, segments, controls, settings dialog
css/style.css         All styling, the three era themes, and layout scaling
js/app.js             Core: data loading, scheduler, segments, radar/satellite, narrator, settings
js/extras.js          Additional segments: maps, outlooks, sky, aurora, quakes, winter center, etc.
js/extras2.js         Weather Story, rivers, tides, frost, holiday travel, remote, share, Spanish
js/music.js           SkyWatch Radio synthesizer and your-own-music player
js/icons.js           Animated and pixel-art weather icons
js/cities.js          City list for regional, national and travel forecasts
sw.js                 Service worker (offline support and updates)
manifest.webmanifest  Install-as-app settings
icon.svg              App icon
music/playlist.json   Optional list of your own songs
KIOSK-SETUP.md        Raspberry Pi / TV setup guide
```

---

## Troubleshooting

- **Not seeing a recent change?** Reload with **Ctrl+Shift+R** (or Ctrl+F5).
- **Radar says "Radar is busy — retrying shortly"?** The radar server limits how much each internet connection can download per minute. It recovers on its own within about a minute; close any extra SkyWatch tabs on the same network.
- **No sound?** Browsers only allow audio after you click the page once. On a Raspberry Pi kiosk, the setup guide includes a setting that removes this restriction.
- **"My Location" doesn't work?** The browser needs location permission, and the page must be opened over `https://` (the live site is).
- **Something stuck?** Press **D** to open the status panel and see which data source is having trouble.

---

## Credits

Created by **[turbo420](https://github.com/turbo420)**, built with the help of Claude (Anthropic).

Weather data courtesy of Open-Meteo, the National Weather Service, NOAA (NHC, SPC, CPC, NOHRSC, SWPC, nowCOAST, ACIS), NASA GIBS, RainViewer, and the USGS. Maps © Esri and OpenStreetMap contributors. Mapping library: [Leaflet](https://leafletjs.com). Fonts from Google Fonts.

Weather information is provided for general interest only. Always follow official warnings from the National Weather Service and local authorities.
