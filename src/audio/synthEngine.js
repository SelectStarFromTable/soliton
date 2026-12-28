/**
 * 100% procedural Web Audio API modal synthesizer for Soliton.
 * Features explicit user-gesture unlock, three synthesized timbres
 * (Crystal Bell, Warm Marimba, Glass Harmonica), stereo ping-pong echo,
 * voice-stealing polyphony cap, and soft dynamics compression to prevent clipping.
 */

const MAX_VOICES = 12;

export const TIMBRES = [
  { id: 'bell', name: 'Crystal Bell' },
  { id: 'marimba', name: 'Warm Marimba' },
  { id: 'glass', name: 'Glass Harmonica' },
];

export class SynthEngine {
  constructor() {
    /** @type {AudioContext | null} */
    this.ctx = null;
    this.enabled = false;
    this.timbre = 'bell';
    this.volume = 0.72;

    /** @type {GainNode | null} */
    this.masterGain = null;
    /** @type {GainNode | null} */
    this.dryBus = null;
    /** @type {GainNode | null} */
    this.wetBus = null;
    /** @type {DynamicsCompressorNode | null} */
    this.compressor = null;

    /** @type {Array<{ endTime: number, choke: (now: number) => void }>} */
    this.activeVoices = [];
    this.lastDropTime = 0;
  }

  /**
   * Unlock and enable Web Audio from an explicit user gesture.
   * @returns {Promise<boolean>}
   */
  async enable() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this._buildMasterGraph();
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    this.enabled = true;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.volume, now, 0.03);
    }
    return true;
  }

  /**
   * Softly mute audio output without tearing down the graph.
   */
  disable() {
    this.enabled = false;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.04);
    }
  }

  /**
   * Toggle audio state from an explicit user gesture.
   * @returns {Promise<boolean>} New enabled state
   */
  async toggle() {
    if (this.enabled) {
      this.disable();
      return false;
    }
    return this.enable();
  }

  /**
   * Set active timbre ('bell' | 'marimba' | 'glass').
   * @param {string} timbreId
   */
  setTimbre(timbreId) {
    if (TIMBRES.some((t) => t.id === timbreId)) {
      this.timbre = timbreId;
    }
  }

  /**
   * Build the master dynamics compressor and stereo cross-coupled ping-pong echo.
   */
  _buildMasterGraph() {
    const ctx = this.ctx;
    if (!ctx) return;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.16;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    const dryBus = ctx.createGain();
    dryBus.gain.value = 0.84;

    const wetBus = ctx.createGain();
    wetBus.gain.value = 0.34;

    // Algorithmic stereo ping-pong delay with warm lowpass damping
    const delayL = ctx.createDelay(1.2);
    const delayR = ctx.createDelay(1.2);
    delayL.delayTime.value = 0.33;
    delayR.delayTime.value = 0.47;

    const dampL = ctx.createBiquadFilter();
    dampL.type = 'lowpass';
    dampL.frequency.value = 2500;

    const dampR = ctx.createBiquadFilter();
    dampR.type = 'lowpass';
    dampR.frequency.value = 2100;

    const fbL = ctx.createGain();
    const fbR = ctx.createGain();
    fbL.gain.value = 0.36;
    fbR.gain.value = 0.34;

    const panL = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const panR = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panL && panR) {
      panL.pan.value = -0.68;
      panR.pan.value = 0.68;
    }

    // Wire delay feedback loop (L -> R -> L)
    wetBus.connect(delayL);
    delayL.connect(dampL);
    dampL.connect(fbL);
    fbL.connect(delayR);

    delayR.connect(dampR);
    dampR.connect(fbR);
    fbR.connect(delayL);

    if (panL && panR) {
      dampL.connect(panL);
      dampR.connect(panR);
      panL.connect(compressor);
      panR.connect(compressor);
    } else {
      dampL.connect(compressor);
      dampR.connect(compressor);
    }

    dryBus.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.compressor = compressor;
    this.masterGain = masterGain;
    this.dryBus = dryBus;
    this.wetBus = wetBus;
  }

  /**
   * Prune expired voices and steal oldest voice if polyphony cap is reached.
   * @param {number} now
   */
  _enforcePolyphony(now) {
    this.activeVoices = this.activeVoices.filter((v) => v.endTime > now);
    while (this.activeVoices.length >= MAX_VOICES) {
      const oldest = this.activeVoices.shift();
      if (oldest) oldest.choke(now);
    }
  }

  /**
   * Play a modal chime voice with stereo panning and strict gain ceiling.
   * @param {number} freq Fundamental frequency in Hz
   * @param {number} [velocity=0.65] Velocity in [0.1, 1.0]
   * @param {number} [pan=0] Stereo pan in [-0.85, 0.85]
   */
  playChime(freq, velocity = 0.65, pan = 0) {
    if (!this.enabled || !this.ctx || !this.dryBus || !this.wetBus) return;
    if (this.ctx.state !== 'running') return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    this._enforcePolyphony(now);

    const safeFreq = Math.max(90, Math.min(2600, freq));
    const vel = Math.max(0.12, Math.min(1.0, velocity));
    const voicePeak = vel * 0.22; // Headroom-safe peak per voice

    const voiceOut = ctx.createGain();
    voiceOut.gain.setValueAtTime(1.0, now);

    let outputNode = voiceOut;
    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, pan)), now);
      voiceOut.connect(panner);
      outputNode = panner;
    }

    outputNode.connect(this.dryBus);
    outputNode.connect(this.wetBus);

    const oscs = [];
    let maxDur = 2.4;

    if (this.timbre === 'marimba') {
      maxDur = 1.15;
      const partials = [
        { ratio: 1.0, amp: 1.0, decay: 0.95, type: 'sine' },
        { ratio: 3.98, amp: 0.24 * vel, decay: 0.22, type: 'sine' },
        { ratio: 2.0, amp: 0.08, decay: 0.35, type: 'triangle' },
      ];
      for (const p of partials) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = p.type;
        osc.frequency.setValueAtTime(safeFreq * p.ratio * 1.006, now);
        osc.frequency.exponentialRampToValueAtTime(safeFreq * p.ratio, now + 0.018);

        const peak = Math.max(0.0005, voicePeak * p.amp);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(peak, now + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);

        osc.connect(g);
        g.connect(voiceOut);
        osc.start(now);
        osc.stop(now + p.decay + 0.05);
        oscs.push(osc);
      }
    } else if (this.timbre === 'glass') {
      maxDur = 3.1;
      const partials = [
        { ratio: 1.0, amp: 0.68, attack: 0.08, decay: 2.75 },
        { ratio: 1.0028, amp: 0.42, attack: 0.11, decay: 2.55 },
        { ratio: 2.0, amp: 0.18 * vel, attack: 0.06, decay: 1.75 },
        { ratio: 3.004, amp: 0.07 * vel, attack: 0.05, decay: 1.15 },
      ];
      for (const p of partials) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(safeFreq * p.ratio, now);

        const peak = Math.max(0.0005, voicePeak * p.amp);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(peak, now + p.attack);
        g.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);

        osc.connect(g);
        g.connect(voiceOut);
        osc.start(now);
        osc.stop(now + p.decay + 0.08);
        oscs.push(osc);
      }
    } else {
      // Crystal Bell (default): pure fundamental + authentic metallic modal overtones
      maxDur = 2.65;
      const partials = [
        { ratio: 1.0, amp: 0.92, decay: 2.4 },
        { ratio: 2.0, amp: 0.28, decay: 1.45 },
        { ratio: 2.756, amp: 0.18 * vel, decay: 0.85 },
        { ratio: 5.404, amp: 0.075 * vel, decay: 0.34 },
      ];
      for (const p of partials) {
        const f = safeFreq * p.ratio;
        if (f > 11000) continue; // Keep well below Nyquist
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now);

        const peak = Math.max(0.0005, voicePeak * p.amp);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(peak, now + 0.0035);
        g.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);

        osc.connect(g);
        g.connect(voiceOut);
        osc.start(now);
        osc.stop(now + p.decay + 0.06);
        oscs.push(osc);
      }
    }

    const endTime = now + maxDur;
    this.activeVoices.push({
      endTime,
      choke: (t) => {
        try {
          voiceOut.gain.cancelScheduledValues(t);
          voiceOut.gain.setTargetAtTime(0.0001, t, 0.015);
          for (const osc of oscs) {
            osc.stop(t + 0.06);
          }
        } catch {
          // Oscillator may have already stopped naturally
        }
      },
    });
  }

  /**
   * Play a delicate acoustic water droplet sound on manual ripple taps.
   * Rate-limited so dragging never spams audio nodes.
   * @param {number} pan
   * @param {number} [strength=0.6]
   */
  playWaterDrop(pan = 0, strength = 0.6) {
    if (!this.enabled || !this.ctx || !this.dryBus) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    if (now - this.lastDropTime < 0.095) return;
    this.lastDropTime = now;

    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';

    const startHz = 420 + Math.random() * 140;
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(startHz * 1.95, now + 0.055);

    const peak = Math.max(0.005, Math.min(0.055, strength * 0.045));
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    osc.connect(g);
    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, pan)), now);
      g.connect(panner);
      panner.connect(this.dryBus);
    } else {
      g.connect(this.dryBus);
    }

    osc.start(now);
    osc.stop(now + 0.09);
  }
}
