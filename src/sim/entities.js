import { getScaleNote, MAX_DEGREE } from '../audio/scales.js';

let nextEntityId = 1;

/**
 * Create a new resonant chime entity.
 * @param {number} x Normalized [0, 1]
 * @param {number} y Normalized [0, 1]
 * @param {number} [degree] Musical scale degree [0..14]
 */
export function createChime(x, y, degree = 4) {
  return {
    id: `chime-${nextEntityId++}`,
    x: clamp01(x),
    y: clamp01(y),
    degree: Math.max(0, Math.min(MAX_DEGREE, Math.round(degree))),
    energy: 0,
    cooldown: 0,
    prevWave: 0,
    halos: [], // Active expanding visual rings: { age, maxAge, strength }
  };
}

/**
 * Create a new periodic pulse emitter entity.
 * @param {number} x Normalized [0, 1]
 * @param {number} y Normalized [0, 1]
 * @param {number} [period=2.2] Seconds between pulses
 * @param {number} [phase=0.85] Initial normalized phase [0, 1)
 * @param {number} [amplitude=0.95] Impulse height
 */
export function createEmitter(x, y, period = 2.2, phase = 0.85, amplitude = 0.95) {
  return {
    id: `emitter-${nextEntityId++}`,
    x: clamp01(x),
    y: clamp01(y),
    period: Math.max(0.45, Math.min(6.0, period)),
    phase: ((phase % 1) + 1) % 1,
    amplitude: Math.max(0.3, Math.min(1.4, amplitude)),
    pulseEnergy: 0,
  };
}

/**
 * Create an acoustic mirror polyline.
 * @param {Array<{x: number, y: number}>} points
 * @param {number} [thickness=0.0085]
 */
export function createMirror(points, thickness = 0.0085) {
  return {
    id: `mirror-${nextEntityId++}`,
    points: points.map((p) => ({ x: clamp01(p.x), y: clamp01(p.y) })),
    thickness,
  };
}

/**
 * Manages acoustic entities (chimes, emitters, mirrors) and couples them to the WaveField.
 */
export class AcousticWorld {
  /**
   * @param {import('./waveField.js').WaveField} waveField
   */
  constructor(waveField) {
    this.waveField = waveField;
    /** @type {Array<ReturnType<typeof createChime>>} */
    this.chimes = [];
    /** @type {Array<ReturnType<typeof createEmitter>>} */
    this.emitters = [];
    /** @type {Array<ReturnType<typeof createMirror>>} */
    this.mirrors = [];

    this.scaleId = 'lydian';
    /** Secondary ripple re-emission strength [0..0.55] — capped below unity to avoid runaway feedback */
    this.feedback = 0.24;
    this.triggerThreshold = 0.062;
  }

  /**
   * Remove all entities and clear walls/waves.
   */
  clearAll() {
    this.chimes = [];
    this.emitters = [];
    this.mirrors = [];
    this.waveField.clearWalls();
    this.waveField.clearWaves();
  }

  /**
   * Add a chime (capped at 28 to preserve musical clarity & performance).
   * @param {number} x
   * @param {number} y
   * @param {number} degree
   */
  addChime(x, y, degree) {
    if (this.chimes.length >= 28) {
      this.chimes.shift();
    }
    const chime = createChime(x, y, degree);
    this.chimes.push(chime);
    return chime;
  }

  /**
   * Add a periodic pulse emitter (capped at 8).
   * @param {number} x
   * @param {number} y
   * @param {number} [period=2.1]
   * @param {number} [phase=0.88]
   * @param {number} [amplitude=0.92]
   */
  addEmitter(x, y, period = 2.1, phase = 0.88, amplitude = 0.92) {
    if (this.emitters.length >= 8) {
      this.emitters.shift();
    }
    const emitter = createEmitter(x, y, period, phase, amplitude);
    this.emitters.push(emitter);
    return emitter;
  }

  /**
   * Add a mirror polyline and re-rasterize walls.
   * @param {Array<{x: number, y: number}>} points
   * @param {number} [thickness=0.0085]
   */
  addMirror(points, thickness = 0.0085) {
    if (!points || points.length < 2) return null;
    const mirror = createMirror(points, thickness);
    this.mirrors.push(mirror);
    this.waveField.rebuildWalls(this.mirrors);
    return mirror;
  }

  /**
   * Re-rasterize all current mirrors (e.g. after resize or preset load).
   */
  syncWalls() {
    this.waveField.rebuildWalls(this.mirrors);
  }

  /**
   * Erase the nearest chime, emitter, or mirror within normalized radius.
   * @param {number} nx
   * @param {number} ny
   * @param {number} aspect Viewport width/height for circular hit-testing
   * @param {number} [hitRadius=0.036]
   * @returns {boolean} True if something was removed
   */
  eraseAt(nx, ny, aspect = 1.6, hitRadius = 0.036) {
    const dist = (ax, ay, bx, by) => {
      const dx = (ax - bx) * aspect;
      const dy = ay - by;
      return Math.hypot(dx, dy);
    };

    // 1. Check chimes
    for (let i = this.chimes.length - 1; i >= 0; i--) {
      const c = this.chimes[i];
      if (dist(nx, ny, c.x, c.y) <= hitRadius) {
        this.chimes.splice(i, 1);
        return true;
      }
    }

    // 2. Check emitters
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i];
      if (dist(nx, ny, e.x, e.y) <= hitRadius) {
        this.emitters.splice(i, 1);
        return true;
      }
    }

    // 3. Check mirrors (distance to any segment)
    for (let i = this.mirrors.length - 1; i >= 0; i--) {
      const pts = this.mirrors[i].points;
      for (let j = 0; j < pts.length - 1; j++) {
        if (
          pointToSegmentDist(nx, ny, pts[j].x, pts[j].y, pts[j + 1].x, pts[j + 1].y, aspect) <=
          hitRadius * 0.85
        ) {
          this.mirrors.splice(i, 1);
          this.syncWalls();
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Find a chime near normalized coordinates (nx, ny) for hover labels or inspection.
   * @param {number} nx
   * @param {number} ny
   * @param {number} aspect
   * @param {number} [hitRadius=0.032]
   */
  findChimeNear(nx, ny, aspect = 1.6, hitRadius = 0.032) {
    let best = null;
    let bestD = hitRadius;
    for (const c of this.chimes) {
      const d = Math.hypot((nx - c.x) * aspect, ny - c.y);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  /**
   * Update emitters and chime triggers for elapsed simulation time dt (seconds).
   * @param {number} dt Clamped delta time in seconds
   * @param {(event: { chime: any, velocity: number, freq: number, label: string, pan: number }) => void} [onChimeRing]
   */
  update(dt, onChimeRing) {
    // 1. Update periodic emitters
    for (const emitter of this.emitters) {
      emitter.pulseEnergy = Math.max(0, emitter.pulseEnergy - dt * 1.9);
      emitter.phase += dt / emitter.period;
      if (emitter.phase >= 1) {
        emitter.phase -= Math.floor(emitter.phase);
        emitter.pulseEnergy = 1;
        this.waveField.injectImpulse(emitter.x, emitter.y, emitter.amplitude, 0.02);
      }
    }

    // 2. Update chimes: sample wave crests, ring, and re-emit subtle secondary ripples
    const fb = Math.max(0, Math.min(0.45, this.feedback));
    for (const chime of this.chimes) {
      chime.energy = Math.max(0, chime.energy - dt * 1.15);
      chime.cooldown = Math.max(0, chime.cooldown - dt);

      // Advance expanding visual halos
      for (let i = chime.halos.length - 1; i >= 0; i--) {
        const h = chime.halos[i];
        h.age += dt;
        if (h.age >= h.maxAge) {
          chime.halos.splice(i, 1);
        }
      }

      const waveVal = this.waveField.sample(chime.x, chime.y);
      const risingSlope = waveVal - chime.prevWave;
      chime.prevWave = waveVal;

      if (
        chime.cooldown <= 0 &&
        waveVal > this.triggerThreshold &&
        risingSlope > 0.004
      ) {
        const velocity = Math.max(
          0.16,
          Math.min(1.0, (waveVal - this.triggerThreshold) * 2.1 + 0.18)
        );
        chime.cooldown = 0.28;
        chime.energy = Math.min(1, chime.energy * 0.25 + velocity);
        chime.halos.push({ age: 0, maxAge: 1.15, strength: velocity });
        if (chime.halos.length > 4) chime.halos.shift();

        // Phase-locked subtle secondary ripple creates cascading resonant canons
        if (fb > 0.01) {
          this.waveField.injectImpulse(
            chime.x,
            chime.y,
            velocity * fb * 0.58,
            0.016
          );
        }

        if (onChimeRing) {
          const note = getScaleNote(this.scaleId, chime.degree);
          const pan = Math.max(-0.85, Math.min(0.85, (chime.x - 0.5) * 1.7));
          onChimeRing({
            chime,
            velocity,
            freq: note.freq,
            label: note.label,
            pan,
          });
        }
      }
    }
  }
}

function clamp01(v) {
  return Math.max(0.02, Math.min(0.98, v));
}

function pointToSegmentDist(px, py, ax, ay, bx, by, aspect) {
  const pax = (px - ax) * aspect;
  const pay = py - ay;
  const bax = (bx - ax) * aspect;
  const bay = by - ay;
  const lenSq = bax * bax + bay * bay;
  const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, (pax * bax + pay * bay) / lenSq)) : 0;
  const dx = pax - bax * t;
  const dy = pay - bay * t;
  return Math.hypot(dx, dy);
}
