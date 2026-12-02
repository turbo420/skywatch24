/* Background music.
   Plays real tracks if you list them in music/playlist.json or pick files in Settings.
   Otherwise it plays "SkyWatch Radio": original music generated live in the browser,
   six tracks in different styles that shuffle (with crossfades) or loop one you choose. */
const Music = (() => {
  let audio = null, on = false, files = [], userFiles = [], order = [], pos = 0;
  const VOL = 0.55, TRACK_MS = 150e3;
  let onTrack = () => {};

  /* ---------------- real audio files ---------------- */
  async function loadPlaylist(){
    try{
      const r = await fetch('music/playlist.json', { cache:'no-store' });
      if (!r.ok) throw 0;
      const j = await r.json();
      const list = Array.isArray(j) ? j : (j.tracks || []);
      files = list.map(t => typeof t === 'string'
        ? { src: 'music/' + t, title: t.replace(/\.[^.]+$/, '') }
        : { src: 'music/' + t.file, title: t.title || t.file });
    }catch{ files = []; }
  }
  // Songs to play: ones picked in Settings this session, else music/playlist.json.
  const tracks = () => userFiles.length ? userFiles : files;
  // A shuffled list of 0..n-1.
  function shuffle(n){ const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  // Play the next real song, reshuffling after each full pass.
  function playNext(){
    const list = tracks();
    if (!list.length) return;
    if (pos >= order.length){ order = shuffle(list.length); pos = 0; }
    const t = list[order[pos++]];
    audio.src = t.src;
    audio.play().catch(() => {});
    onTrack(t.title);
  }

  /* ---------------- instruments ---------------- */
  // osc: [type, frequency multiple, detune cents, level]; a/d/s/r envelope; lp = low-pass cutoff
  const INST = {
    epiano:   { osc:[['sine',1,0,1],['triangle',2,3,.12]], a:.012, d:.5, s:.35, r:.5, lp:2600 },
    vibes:    { osc:[['sine',1,0,1],['sine',4,0,.07]], a:.005, d:.8, s:.15, r:.7 },
    nylon:    { osc:[['triangle',1,0,1],['sine',2,0,.25]], a:.004, d:.35, s:.12, r:.25, lp:2200 },
    flute:    { osc:[['sine',1,0,1],['triangle',1,4,.15]], a:.07, d:.2, s:.75, r:.15, lp:3000 },
    synthpad: { osc:[['sawtooth',1,-9,.5],['sawtooth',1,9,.5]], a:.35, d:.6, s:.7, r:.8, lp:1300 },
    warmpad:  { osc:[['triangle',1,-6,.6],['sawtooth',1,6,.22],['sine',.5,0,.3]], a:1.4, d:1, s:.8, r:2, lp:950 },
    arp:      { osc:[['square',1,0,.6]], a:.004, d:.12, s:.2, r:.08, lp:2300 },
    clav:     { osc:[['square',1,0,.6],['sawtooth',2,0,.2]], a:.003, d:.09, s:.15, r:.05, lp:2800, q:4 },
    lead:     { osc:[['sawtooth',1,-5,.5],['square',1,5,.3]], a:.02, d:.25, s:.55, r:.2, lp:2400 },
    bell:     { osc:[['sine',1,0,1],['sine',2.76,0,.3],['sine',5.4,0,.1]], a:.003, d:1.4, s:.05, r:1.2 },
    bass:     { osc:[['triangle',1,0,1],['sine',.5,0,.35]], a:.008, d:.3, s:.6, r:.12, lp:900 },
    synthbass:{ osc:[['sawtooth',1,0,.8],['square',.5,0,.4]], a:.005, d:.18, s:.5, r:.08, lp:650, q:3 },
    subbass:  { osc:[['sine',1,0,1]], a:.3, d:1, s:.8, r:1.5 },
  };

  /* ---------------- the six tracks ----------------
     chords: { b: bass MIDI note, n: voicing }, one per bar (or per `per` bars).
     comp / bass / drums use 16th-note positions within the bar (0-15). */
  const C = (b, ...n) => ({ b, n });
  const STYLES = [
    { name:'SkyWatch Lounge', bpm:96, swing:.28, gain:1.2,
      chords:[C(43,58,62,65,69), C(36,58,62,64,67), C(41,57,60,64,67), C(38,57,60,64,65)],
      comp:{ inst:'epiano', vol:.05, strum:.014, hits:[[0,15]] }, tremolo:4.2,
      bass:{ inst:'bass', vol:.16, notes:[[0,0,7],[8,7,6]] },
      drums:[['brush',[0,2,4,6,8,10,12,14],.05],['kick',[0],.25]],
      lead:{ inst:'vibes', vol:.05, scale:[65,67,69,72,74,77,79,81], density:.75 } },
    { name:'Coastal Breeze', bpm:128, swing:0, gain:1,
      chords:[C(36,55,59,62,64), C(36,55,59,62,64), C(38,54,57,60,64), C(38,54,57,60,64), C(38,53,57,60,64), C(43,53,57,59,64), C(36,55,59,62,64), C(43,53,57,59,64)],
      comp:{ inst:'nylon', vol:.06, strum:.02, hits:[[0,3],[3,3],[6,4],[10,3],[12,3]] },
      bass:{ inst:'bass', vol:.16, notes:[[0,0,5],[6,7,2],[8,7,5],[14,0,2]] },
      drums:[['shaker',[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15],.035],['rim',[3,6,10,12],.09],['kick',[0,8],.2]],
      lead:{ inst:'flute', vol:.06, scale:[72,74,76,79,81,83,84,86], density:.6 } },
    { name:'Night Drive', bpm:100, swing:0, gain:1.45,
      chords:[C(45,57,60,64), C(41,57,60,65), C(36,55,60,64), C(43,55,59,62)],
      comp:{ inst:'synthpad', vol:.035, strum:0, hits:[[0,16]] },
      arp:{ inst:'arp', vol:.035 },
      bass:{ inst:'synthbass', vol:.12, notes:[[0,0,2],[2,0,2],[4,0,2],[6,0,2],[8,0,2],[10,0,2],[12,0,2],[14,12,2]] },
      drums:[['kick',[0,8],.4],['snare',[4,12],.22],['hat',[2,6,10,14],.07]],
      lead:null },
    { name:'Morning Commute', bpm:108, swing:.12, gain:1, per:2,
      chords:[C(38,54,60,64), C(43,59,65,69), C(38,54,60,64), C(45,55,62,64)],
      comp:{ inst:'clav', vol:.05, strum:0, hits:[[2,1],[6,1],[7,1],[10,1],[14,1]] },
      bass:{ inst:'bass', vol:.17, notes:[[0,0,2],[3,12,1],[6,0,2],[8,7,2],[10,10,2],[14,0,1]] },
      drums:[['kick',[0,7,10],.32],['snare',[4,12],.16],['hat',[0,2,4,6,8,10,12,14],.05],['hat',[1,3,5,7,9,11,13,15],.025]],
      lead:{ inst:'lead', vol:.035, scale:[74,76,78,81,83,86,88], density:.55 } },
    { name:'Overnight Ambient', bpm:60, swing:0, gain:1.15, per:2,
      chords:[C(41,57,60,64,67), C(36,55,62,64,67), C(45,55,60,64,67), C(46,58,62,65,69)],
      comp:{ inst:'warmpad', vol:.04, strum:.05, hits:[[0,30]], everyOther:true },
      bass:{ inst:'subbass', vol:.12, notes:[[0,0,30]], everyOther:true },
      drums:[],
      lead:{ inst:'bell', vol:.045, scale:[76,79,81,84,86,88,91], density:.45, sparse:true } },
    { name:'Jet Stream', bpm:118, swing:0, gain:.9,
      chords:[C(40,56,59,63,66), C(37,56,59,63,64), C(45,56,59,61,64), C(47,57,61,64,66)],
      comp:{ inst:'epiano', vol:.045, strum:.01, hits:[[0,5],[6,3],[10,5]] },
      bass:{ inst:'bass', vol:.15, notes:[[0,0,2],[2,12,1],[4,0,2],[6,12,1],[8,0,2],[10,12,1],[12,0,2],[14,7,2]] },
      drums:[['kick',[0,8,11],.32],['snare',[4,12],.16],['hat',[0,2,4,6,8,10,12],.05],['ohat',[14],.05]],
      lead:{ inst:'lead', vol:.035, scale:[68,71,73,76,78,80,83,85], density:.65 } },
  ];

  /* ---------------- synth engine ---------------- */
  // MIDI note number -> frequency in Hz.
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  let noiseBuf = null;
  // One second of white noise (for drums), made once and reused.
  function noise(ctx){
    if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }
  // Start one SkyWatch Radio track: build the mix (compressor, echo) and schedule its notes ahead of time.
  // Returns controls to stop, duck, or pre-render it.
  function playStyle(ctx, st, startAt){
    const t0 = startAt ?? ctx.currentTime + 0.1;
    const master = ctx.createGain(); master.gain.setValueAtTime(0.0001, t0); master.gain.linearRampToValueAtTime(0.32 * st.gain, t0 + 2);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    master.connect(comp); comp.connect(ctx.destination);
    const bus = ctx.createGain(); bus.connect(master);
    const delay = ctx.createDelay(); delay.delayTime.value = 60 / st.bpm * 0.75;
    const fb = ctx.createGain(); fb.gain.value = .3; const wet = ctx.createGain(); wet.gain.value = .3;
    bus.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(master);
    let compDest = bus;
    if (st.tremolo){
      const trem = ctx.createGain(); trem.connect(bus);
      const lfo = ctx.createOscillator(), amt = ctx.createGain();
      lfo.frequency.value = st.tremolo; amt.gain.value = .15; lfo.connect(amt); amt.connect(trem.gain); lfo.start(t0);
      compDest = trem;
    }
    const nodes = [];
    function voice(m, t, dur, vol, inst, dest){
      const g = ctx.createGain(); let out = g;
      if (inst.lp){ const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = inst.lp; f.Q.value = inst.q || .7; g.connect(f); out = f; }
      out.connect(dest);
      const peak = Math.max(vol, .0002), sus = Math.max(vol * inst.s, .0001);
      const hold = Math.max(t + inst.a + inst.d, t + dur), end = hold + inst.r;
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + inst.a);
      g.gain.exponentialRampToValueAtTime(sus, t + inst.a + inst.d); g.gain.setValueAtTime(sus, hold);
      g.gain.exponentialRampToValueAtTime(.0001, end);
      inst.osc.forEach(([type, mult, det, lvl]) => {
        const o = ctx.createOscillator(), og = ctx.createGain();
        o.type = type; o.frequency.value = mtof(m) * mult; o.detune.value = det; og.gain.value = lvl;
        o.connect(og); og.connect(g); o.start(t); o.stop(end + .05);
      });
    }
    function hit(t, vol, { hp, bp, dur, tone }){
      const src = ctx.createBufferSource(); src.buffer = noise(ctx);
      const f = ctx.createBiquadFilter(); f.type = bp ? 'bandpass' : 'highpass'; f.frequency.value = bp || hp; if (bp) f.Q.value = 1.2;
      const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(master); src.start(t, Math.random() * .5); src.stop(t + dur + .02);
      if (tone){ const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.value = tone; og.gain.setValueAtTime(vol * .6, t); og.gain.exponentialRampToValueAtTime(.0001, t + .08); o.connect(og); og.connect(master); o.start(t); o.stop(t + .1); }
    }
    const DRUM = {
      kick(t, v){ const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + .12);
        g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + .32); o.connect(g); g.connect(master); o.start(t); o.stop(t + .35); },
      snare: (t, v) => hit(t, v, { hp:1200, dur:.18, tone:190 }),
      hat:   (t, v) => hit(t, v, { hp:7500, dur:.04 }),
      ohat:  (t, v) => hit(t, v, { hp:7000, dur:.22 }),
      shaker:(t, v) => hit(t, v, { bp:6000, dur:.06 }),
      brush: (t, v) => hit(t, v, { bp:4000, dur:.12 }),
      rim:   (t, v) => hit(t, v, { bp:1700, dur:.035, tone:820 }),
    };

    const beat = 60 / st.bpm, s16 = beat / 4, barLen = beat * 4, per = st.per || 1;
    const T = k => k * s16 + (k % 4 === 2 ? st.swing * s16 : 0);
    const rnd = n => Math.floor(Math.random() * n);
    let motif = null;
    function makeMotif(){
      const slots = [0, 2, 3, 4, 6, 8, 10, 11, 12, 14].filter(() => Math.random() < .5).slice(0, 5);
      if (!slots.length) slots.push(0);
      let d = 2 + rnd(3);
      return slots.map((k, j) => { d = Math.max(0, Math.min(st.lead.scale.length - 1, d + [-2, -1, 1, 2, 0][rnd(5)]));
        const next = slots[j + 1] ?? 16; return { k, d, len: Math.min(4, next - k) }; });
    }
    function scheduleBar(i, t){
      const chord = st.chords[Math.floor(i / per) % st.chords.length], first = i % per === 0;
      const c = st.comp;
      if (c && (!c.everyOther || first)) c.hits.forEach(([k, len]) => chord.n.forEach((m, j) => voice(m, t + T(k) + j * c.strum, len * s16, c.vol, INST[c.inst], compDest)));
      const b = st.bass;
      if (b && (!b.everyOther || first)) b.notes.forEach(([k, iv, len]) => voice(chord.b + iv, t + T(k), len * s16 * .95, b.vol, INST[b.inst], master));
      st.drums.forEach(([name, ks, v]) => ks.forEach(k => DRUM[name](t + T(k), v * (.85 + Math.random() * .3))));
      if (st.arp) for (let k = 0; k < 16; k++){
        const n = chord.n, m = n[k % n.length] + 12 * (Math.floor(k / n.length) % 2);
        voice(m, t + T(k), s16 * .8, st.arp.vol * (k % 4 === 0 ? 1.3 : 1), INST[st.arp.inst], bus);
      }
      const L = st.lead; if (!L) return;
      if (L.sparse){   // ambient: a few slow bell notes
        for (let q = 0; q < 4; q++) if (Math.random() < L.density * .5) voice(L.scale[rnd(L.scale.length)], t + q * beat + Math.random() * .2, beat * 2, L.vol, INST[L.inst], bus);
        return;
      }
      if (i % 4 === 0 || !motif) motif = makeMotif();
      const phrase = i % 4;
      if (phrase === 3 && Math.random() < .6) return;             // breathe at the end of a phrase
      if (Math.random() > L.density + .25) return;
      const shift = phrase === 2 ? [-1, 1, 2][rnd(3)] : 0;
      const pcs = chord.n.map(m => m % 12);
      motif.forEach(({ k, d, len }) => {
        let m = L.scale[Math.max(0, Math.min(L.scale.length - 1, d + shift))];
        if (k % 8 === 0 && !pcs.includes(m % 12)){       // land on a chord tone on strong beats
          const near = L.scale.filter(x => pcs.includes(x % 12)).sort((a, z) => Math.abs(a - m) - Math.abs(z - m))[0];
          if (near) m = near;
        }
        voice(m, t + T(k), len * s16 * .9, L.vol, INST[L.inst], bus);
      });
    }

    let next = t0 + .05, i = 0, timer = null;
    const pump = horizon => { while (next < horizon){ scheduleBar(i++, next); next += barLen; } };
    if (ctx instanceof (window.OfflineAudioContext || Object)) return { scheduleUntil: pump };
    timer = setInterval(() => pump(ctx.currentTime + .7), 100);
    return {
      duck(down){ const g = master.gain; g.cancelScheduledValues(ctx.currentTime); g.setTargetAtTime(down ? .09 * st.gain : .32 * st.gain, ctx.currentTime, .15); },
      stop(fade = .6){ clearInterval(timer); const g = master.gain, now = ctx.currentTime;
        g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(.0001, now + fade);
        setTimeout(() => { try{ master.disconnect(); comp.disconnect(); }catch{} }, fade * 1000 + 3000); },
    };
  }

  /* ---------------- SkyWatch Radio ---------------- */
  let ctx = null, synth = null, synthOn = false, trackTimer = null, sOrder = [], sPos = 0, current = null;
  let station = (() => { try{ return localStorage.getItem('sw24.station') || 'mood'; }catch{ return 'mood'; } })();
  let moodFn = null;   // returns track names that suit the weather right now, best first
  const getCtx = () => { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; };
  // Which track next: the one chosen in Settings, one that suits the weather ("Match the weather"), or a shuffle.
  function pickStyle(){
    const fixed = STYLES.find(s => s.name === station);
    if (fixed) return fixed;
    if (station === 'mood' && moodFn){
      let names = []; try{ names = moodFn() || []; }catch{}
      const fits = names.map(n => STYLES.find(s => s.name === n)).filter(Boolean).slice(0, 2);
      const pool = fits.filter(s => s !== current);
      if (pool.length || fits.length) return (pool.length ? pool : fits)[Math.floor(Math.random() * (pool.length || fits.length))];
    }
    if (sPos >= sOrder.length){ sOrder = shuffle(STYLES.length); sPos = 0; if (current && STYLES[sOrder[0]] === current) sOrder.push(sOrder.shift()); }
    return STYLES[sOrder[sPos++]];
  }
  // Crossfade to the next SkyWatch Radio track; a new one comes every few minutes unless one track is chosen.
  function startSynth(fade){
    const st = pickStyle(); current = st;
    synth?.stop(fade ? 2.5 : .6);
    synth = playStyle(getCtx(), st);
    synthOn = true; onTrack(`${st.name} — SkyWatch Radio`);
    clearTimeout(trackTimer);
    if (!STYLES.some(s => s.name === station)) trackTimer = setTimeout(() => { if (synthOn) startSynth(true); }, TRACK_MS);
  }

  // Music on: real songs if there are any, else SkyWatch Radio.
  async function start(){
    on = true;
    await loadPlaylist();
    if (!on) return;
    if (tracks().length){
      audio = new Audio(); audio.volume = VOL;
      audio.addEventListener('ended', playNext);
      audio.addEventListener('error', () => setTimeout(playNext, 500));
      order = []; pos = 0; playNext();
    } else startSynth(false);
  }
  // Music off.
  function stop(){
    on = false; synthOn = false; clearTimeout(trackTimer);
    if (audio){ audio.pause(); audio.src = ''; audio = null; }
    if (synth){ synth.stop(); synth = null; }
    onTrack(null);
  }
  // Skip to the next song or track.
  function next(){
    if (!on) return;
    if (audio) playNext(); else startSynth(true);
  }
  // Turn the music down while the narrator speaks or the alarm sounds.
  function duck(down){
    if (audio) audio.volume = down ? VOL * 0.3 : VOL;
    if (synth) synth.duck(down);
  }
  // Use audio files picked in Settings (this session only). Returns how many were usable.
  function addFiles(list){
    userFiles.forEach(t => URL.revokeObjectURL(t.src));
    userFiles = [...list].filter(f => f.type.startsWith('audio/') || /\.(mp3|m4a|ogg|wav|flac)$/i.test(f.name))
      .map(f => ({ src: URL.createObjectURL(f), title: f.name.replace(/\.[^.]+$/, '') }));
    if (on){ stop(); start(); }
    return userFiles.length;
  }
  // Choose the station: 'mood', 'all' (shuffle), or one track's name. Remembered across visits.
  function setStation(name){
    station = name || 'mood';
    try{ localStorage.setItem('sw24.station', station); }catch{}
    if (on && !audio) startSynth(true);
  }
  // test hook: render a few seconds of a track offline and report its loudness
  async function measure(name, seconds = 12){
    const st = STYLES.find(s => s.name === name), oc = new OfflineAudioContext(2, 44100 * seconds, 44100);
    playStyle(oc, st, 0).scheduleUntil(seconds);
    const buf = await oc.startRendering(), d = buf.getChannelData(0);
    let peak = 0, sum = 0; for (let k = 0; k < d.length; k++){ const v = Math.abs(d[k]); if (v > peak) peak = v; sum += v * v; }
    return { name, peak: +peak.toFixed(3), rms: +Math.sqrt(sum / d.length).toFixed(4) };
  }

  return {
    start, stop, duck, addFiles, next, setStation, measure,
    setMood(fn){ moodFn = fn; },
    stations: () => STYLES.map(s => s.name),
    station: () => station,
    isOn: () => on,
    onTrack(fn){ onTrack = fn; },
  };
})();
