export class Audio {
  constructor() { this.on = false; this.ctx = null; }
  init() {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return false; const c = this.ctx = new C();
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(c.destination);
    const len = c.sampleRate * 4, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + .02 * w) / 1.02; d[i] = last * 3.5; }
    const mk = (f, q, g, type = 'lowpass') => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const ga = c.createGain(); ga.gain.value = g; s.connect(fl); fl.connect(ga); ga.connect(this.master); s.start(0, Math.random() * 3); return { fl, ga }; };
    this.hum = mk(260, .6, .55); this.flow = mk(900, 1.2, .1, 'bandpass');
    const lfo = c.createOscillator(); lfo.frequency.value = .13; const lg = c.createGain(); lg.gain.value = 300; lfo.connect(lg); lg.connect(this.flow.fl.frequency); lfo.start();
    this.timer = setInterval(() => { if (this.on && Math.random() < .5) this.blip(.02 + Math.random() * .03, 500 + Math.random() * 900); }, 700);
    return true;
  }
  blip(g, f) { const c = this.ctx; if (!c || !this.on) return; const o = c.createOscillator(), a = c.createGain(); o.type = 'sine'; const t = c.currentTime; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 2.2, t + .08); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + .01); a.gain.exponentialRampToValueAtTime(.0001, t + .12); o.connect(a); a.connect(this.master); o.start(t); o.stop(t + .14); }
  pop(r) { if (Math.random() < .35) this.blip(.015, 700 + Math.random() * 600 - r * 800); }
  plop() { this.blip(.05, 300); }
  tick() { this.blip(.1, 180); }
  toggle() {
    if (!this.ctx && !this.init()) return false; this.on = !this.on; if (this.ctx.state === 'suspended') this.ctx.resume();
    this.master.gain.cancelScheduledValues(0); this.master.gain.linearRampToValueAtTime(this.on ? .22 : 0, this.ctx.currentTime + .8); return this.on;
  }
}
