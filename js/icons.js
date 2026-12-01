/* Weather icons: smooth animated SVG, or a chunky pixel-art version rasterized from the same drawings. */
const Icons = (() => {
  function sunG(cx, cy, r, spin){
    let rays = '';
    for (let i = 0; i < 8; i++){
      const a = i * Math.PI / 4, r1 = r + 3, r2 = r + 8;
      rays += `<line x1="${cx+Math.cos(a)*r1}" y1="${cy+Math.sin(a)*r1}" x2="${cx+Math.cos(a)*r2}" y2="${cy+Math.sin(a)*r2}" stroke="#ffd23f" stroke-width="3" stroke-linecap="round"/>`;
    }
    return `<g ${spin ? `class="ray" style="transform-origin:${cx}px ${cy}px"` : ''}>${rays}</g><circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffd23f" stroke="#f59e0b" stroke-width="2.5"/>`;
  }
  const moonG = (cx, cy, r) =>
    `<path d="M${cx} ${cy-r} A${r} ${r} 0 1 0 ${cx} ${cy+r} A${r*0.72} ${r} 0 1 1 ${cx} ${cy-r}Z" fill="#fff6c8" stroke="#d6c57a" stroke-width="2"/>`;
  const cloudG = (x, y, s, fill = '#fff', stroke = '#a9b8ff') =>
    `<g transform="translate(${x} ${y}) scale(${s})"><path d="M10 24H32A8 8 0 0 0 32 8A11 11 0 0 0 11 9A7.5 7.5 0 0 0 10 24Z" fill="${fill}" stroke="${stroke}" stroke-width="${2/s}" stroke-linejoin="round"/></g>`;
  function drops(n, color = '#7fd3ff', short){
    let s = '';
    for (let i = 0; i < n; i++){
      const x = 18 + i * (28 / Math.max(1, n - 1)), d = (i * 0.27) % 1;
      s += `<line class="drop" style="animation-delay:-${d}s" x1="${x}" y1="46" x2="${x-3}" y2="${short ? 50 : 54}" stroke="${color}" stroke-width="3" stroke-linecap="round"/>`;
    }
    return s;
  }
  function flakes(n){
    let s = '';
    for (let i = 0; i < n; i++){
      const x = 18 + i * (28 / Math.max(1, n - 1)), y = 48 + (i % 2) * 6;
      s += `<g class="flake" style="animation-delay:-${(i*0.55)%2.2}s"><circle cx="${x}" cy="${y}" r="2.6" fill="#fff"/><circle cx="${x}" cy="${y}" r="4.2" fill="none" stroke="#cfe8ff" stroke-width="1" stroke-dasharray="1.5 1.5"/></g>`;
    }
    return s;
  }
  function inner(code, isDay){
    const c = +code;
    const small = isDay ? sunG(22, 20, 9, true) : moonG(22, 20, 11);
    if (c === 0) return isDay ? sunG(32, 32, 14, true) : moonG(30, 32, 18);
    if (c === 1) return small + cloudG(20, 26, 0.95);
    if (c === 2) return small + cloudG(12, 18, 1.2);
    if (c === 3) return cloudG(18, 8, 1.05, '#c8cfe8', '#8c96c4') + cloudG(6, 18, 1.25);
    if (c === 45 || c === 48) return cloudG(8, 6, 1.2, '#dfe4f5') +
      [42,48,54].map((y,i)=>`<line x1="${10+i*3}" y1="${y}" x2="${54-i*3}" y2="${y}" stroke="#e5e9ff" stroke-width="3" stroke-linecap="round" opacity="${1-i*0.2}"/>`).join('');
    if (c >= 51 && c <= 57) return cloudG(6, 8, 1.3) + drops(4, c >= 56 ? '#c7f0ff' : '#7fd3ff', true);
    if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82))
      return (c >= 80 && isDay ? sunG(46, 14, 7, false) : '') + cloudG(6, 8, 1.3, c===65||c===82 ? '#c8cfe8':'#fff') +
        drops(c===61||c===80 ? 3 : 5, c===66||c===67 ? '#c7f0ff' : '#7fd3ff');
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return cloudG(6, 8, 1.3) + flakes(c===71||c===85 ? 3 : 5);
    if (c >= 95) return cloudG(6, 6, 1.3, '#8f97b8', '#5a628a') + drops(3) +
      `<polygon class="bolt" points="34,34 26,48 32,48 27,62 42,43 35,43 40,34" fill="#ffd23f" stroke="#b45309" stroke-width="1.5" stroke-linejoin="round"/>`;
    return cloudG(6, 14, 1.3);
  }
  const svg = (code, isDay) =>
    `<svg viewBox="0 0 64 64" width="100%" height="100%" style="overflow:visible">${inner(code, isDay)}</svg>`;

  /* ---- pixel mode: rasterize the SVG to a tiny grid, snap alpha, scale up with crisp pixels ---- */
  const GRID = 22, cache = new Map(), pending = new Set();
  function pixelKey(code, isDay){ return `${code}-${isDay ? 1 : 0}`; }
  function buildPixel(key, code, isDay){
    if (pending.has(key)) return; pending.add(key);
    const src = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 72 72" width="${GRID}" height="${GRID}">${inner(code, isDay)}</svg>`;
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas'); cv.width = cv.height = GRID;
      const x = cv.getContext('2d'); x.drawImage(img, 0, 0, GRID, GRID);
      const id = x.getImageData(0, 0, GRID, GRID), d = id.data;
      for (let k = 0; k < d.length; k += 4){
        if (d[k+3] < 120){ d[k+3] = 0; continue; }
        const a = d[k+3] / 255; // un-premultiply edge blending, then posterize
        for (let ch = 0; ch < 3; ch++) d[k+ch] = Math.min(255, Math.round(d[k+ch] / a / 48) * 48 + 15);
        d[k+3] = 255;
      }
      x.putImageData(id, 0, 0);
      const url = cv.toDataURL();
      cache.set(key, url);
      document.querySelectorAll(`img[data-px="${key}"]`).forEach(el => { el.src = url; el.removeAttribute('data-px'); });
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
  }
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  function pixel(code, isDay){
    const key = pixelKey(code, isDay);
    if (cache.has(key)) return `<img class="px-icon" alt="" src="${cache.get(key)}">`;
    buildPixel(key, code, isDay);
    return `<img class="px-icon" alt="" data-px="${key}" src="${BLANK}">`;
  }

  let style = 'smooth';
  return {
    setStyle(s){ style = s; },
    html(code, isDay = 1){ return style === 'pixel' ? pixel(code, isDay) : svg(code, isDay); },
  };
})();
