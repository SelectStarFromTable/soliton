/**
 * 2D damped acoustic wave PDE solver using a 9-point isotropic Laplacian
 * and explicit leapfrog integration with CFL-safe speed clamping and
 * an absorbing sponge rim around the domain perimeter.
 */

export class WaveField {
  /**
   * @param {number} aspectWidth
   * @param {number} aspectHeight
   * @param {number} [targetCells=34000]
   */
  constructor(aspectWidth = 16, aspectHeight = 10, targetCells = 34000) {
    this.targetCells = targetCells;
    this.cols = 0;
    this.rows = 0;
    this.size = 0;

    /** @type {Float32Array} */
    this.prev = new Float32Array(0);
    /** @type {Float32Array} */
    this.curr = new Float32Array(0);
    /** @type {Float32Array} */
    this.next = new Float32Array(0);
    /** @type {Uint8Array} */
    this.wall = new Uint8Array(0);
    /** @type {Float32Array} */
    this.sponge = new Float32Array(0);

    // Simulation parameters (all clamped inside step() for stability)
    this.waveSpeed = 0.72; // Normalized [0.35, 1.0]
    this.damping = 0.0085; // Global fluid damping [0.002, 0.04]

    this.resize(aspectWidth, aspectHeight);
  }

  /**
   * Recompute isotropic grid dimensions from viewport aspect ratio.
   * @param {number} width
   * @param {number} height
   */
  resize(width, height) {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    const aspect = safeW / safeH;

    let cols = Math.round(Math.sqrt(this.targetCells * aspect));
    let rows = Math.round(cols / aspect);

    cols = Math.max(96, Math.min(260, cols));
    rows = Math.max(96, Math.min(260, rows));

    if (cols === this.cols && rows === this.rows) return false;

    this.cols = cols;
    this.rows = rows;
    this.size = cols * rows;

    this.prev = new Float32Array(this.size);
    this.curr = new Float32Array(this.size);
    this.next = new Float32Array(this.size);
    this.wall = new Uint8Array(this.size);
    this.sponge = new Float32Array(this.size);

    this._buildSpongeBoundary();
    return true;
  }

  /**
   * Smooth quadratic absorbing layer near domain edges so waves fade cleanly
   * out of the basin rather than reflecting harshly off viewport walls.
   */
  _buildSpongeBoundary() {
    const { cols, rows, sponge } = this;
    const margin = Math.min(14, Math.floor(Math.min(cols, rows) * 0.11));

    for (let y = 0; y < rows; y++) {
      const dy = Math.min(y, rows - 1 - y);
      const sy = dy < margin ? (margin - dy) / margin : 0;
      for (let x = 0; x < cols; x++) {
        const dx = Math.min(x, cols - 1 - x);
        const sx = dx < margin ? (margin - dx) / margin : 0;
        const edge = Math.max(sx, sy);
        // Quadratic ramp up to 0.22 extra damping right at the outer frame
        sponge[y * cols + x] = edge * edge * 0.22;
      }
    }
  }

  /**
   * Zero out all wave amplitudes while keeping walls intact.
   */
  clearWaves() {
    this.prev.fill(0);
    this.curr.fill(0);
    this.next.fill(0);
  }

  /**
   * Clear all acoustic mirror masks.
   */
  clearWalls() {
    this.wall.fill(0);
  }

  /**
   * Rasterize a list of normalized mirror polylines onto the wall grid.
   * @param {Array<{ points: Array<{x: number, y: number}>, thickness?: number }>} mirrors
   */
  rebuildWalls(mirrors) {
    this.wall.fill(0);
    const { cols, rows, wall, curr, prev } = this;
    const minDim = Math.min(cols, rows);

    for (const mirror of mirrors) {
      const pts = mirror.points;
      if (!pts || pts.length === 0) continue;
      const radiusCells = Math.max(1.35, (mirror.thickness ?? 0.008) * minDim);
      const rCeil = Math.ceil(radiusCells);
      const rSq = radiusCells * radiusCells;

      const stampPoint = (gx, gy) => {
        const x0 = Math.max(1, Math.floor(gx - rCeil));
        const x1 = Math.min(cols - 2, Math.ceil(gx + rCeil));
        const y0 = Math.max(1, Math.floor(gy - rCeil));
        const y1 = Math.min(rows - 2, Math.ceil(gy + rCeil));
        for (let y = y0; y <= y1; y++) {
          const dy = y - gy;
          const rowOff = y * cols;
          for (let x = x0; x <= x1; x++) {
            const dx = x - gx;
            if (dx * dx + dy * dy <= rSq) {
              const idx = rowOff + x;
              wall[idx] = 1;
              curr[idx] = 0;
              prev[idx] = 0;
            }
          }
        }
      };

      if (pts.length === 1) {
        stampPoint(pts[0].x * (cols - 1), pts[0].y * (rows - 1));
        continue;
      }

      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i].x * (cols - 1);
        const ay = pts[i].y * (rows - 1);
        const bx = pts[i + 1].x * (cols - 1);
        const by = pts[i + 1].y * (rows - 1);
        const dist = Math.hypot(bx - ax, by - ay);
        const steps = Math.max(1, Math.ceil(dist * 1.5));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          stampPoint(ax + (bx - ax) * t, ay + (by - ay) * t);
        }
      }
    }
  }

  /**
   * Inject a smooth Gaussian impulse at normalized coordinates (nx, ny).
   * @param {number} nx Normalized X in [0, 1]
   * @param {number} ny Normalized Y in [0, 1]
   * @param {number} [strength=0.9] Positive for crest, negative for trough
   * @param {number} [radiusNorm=0.022] Gaussian sigma as fraction of min dimension
   */
  injectImpulse(nx, ny, strength = 0.9, radiusNorm = 0.022) {
    const { cols, rows, curr, prev, wall } = this;
    const gx = nx * (cols - 1);
    const gy = ny * (rows - 1);
    const sigma = Math.max(1.4, radiusNorm * Math.min(cols, rows));
    const reach = Math.ceil(sigma * 2.6);
    const invTwoSigmaSq = 1 / (2 * sigma * sigma);

    const x0 = Math.max(1, Math.floor(gx - reach));
    const x1 = Math.min(cols - 2, Math.ceil(gx + reach));
    const y0 = Math.max(1, Math.floor(gy - reach));
    const y1 = Math.min(rows - 2, Math.ceil(gy + reach));

    for (let y = y0; y <= y1; y++) {
      const dy = y - gy;
      const dySq = dy * dy;
      const rowOff = y * cols;
      for (let x = x0; x <= x1; x++) {
        const idx = rowOff + x;
        if (wall[idx]) continue;
        const dx = x - gx;
        const falloff = Math.exp(-(dx * dx + dySq) * invTwoSigmaSq);
        const delta = strength * falloff;
        curr[idx] = Math.max(-2.6, Math.min(2.6, curr[idx] + delta));
        prev[idx] = Math.max(-2.6, Math.min(2.6, prev[idx] + delta * 0.92));
      }
    }
  }

  /**
   * Sample wave height bilinearly at normalized coordinates (nx, ny).
   * @param {number} nx
   * @param {number} ny
   * @returns {number}
   */
  sample(nx, ny) {
    const { cols, rows, curr } = this;
    const gx = Math.max(0, Math.min(cols - 1.001, nx * (cols - 1)));
    const gy = Math.max(0, Math.min(rows - 1.001, ny * (rows - 1)));
    const x0 = gx | 0;
    const y0 = gy | 0;
    const fx = gx - x0;
    const fy = gy - y0;
    const i00 = y0 * cols + x0;
    const i10 = i00 + 1;
    const i01 = i00 + cols;
    const i11 = i01 + 1;

    const top = curr[i00] + (curr[i10] - curr[i00]) * fx;
    const bot = curr[i01] + (curr[i11] - curr[i01]) * fx;
    return top + (bot - top) * fy;
  }

  /**
   * Advance the 2D wave PDE by one fixed simulation step.
   * Uses a 9-point isotropic Laplacian with CFL-clamped wave speed so circular
   * wavefronts remain round and numerically stable indefinitely.
   */
  step() {
    const { cols, rows, prev, curr, next, wall, sponge } = this;

    // 9-point Laplacian max eigenvalue magnitude is 16/3 ~= 5.333.
    // Stability requires c^2 * 5.333 < 4 => c^2 < 0.75. We clamp strictly to <= 0.38.
    const speedNorm = Math.max(0.3, Math.min(1.0, this.waveSpeed));
    const c2 = Math.min(0.38, 0.08 + speedNorm * speedNorm * 0.30);
    const baseDamp = Math.max(0.0015, Math.min(0.06, this.damping));

    const invSix = 1 / 6;

    for (let y = 1; y < rows - 1; y++) {
      const row = y * cols;
      const rowUp = row - cols;
      const rowDn = row + cols;

      for (let x = 1; x < cols - 1; x++) {
        const idx = row + x;
        if (wall[idx]) {
          next[idx] = 0;
          continue;
        }

        const uC = curr[idx];
        const cardinal =
          curr[idx - 1] + curr[idx + 1] + curr[rowUp + x] + curr[rowDn + x];
        const diagonal =
          curr[rowUp + x - 1] +
          curr[rowUp + x + 1] +
          curr[rowDn + x - 1] +
          curr[rowDn + x + 1];

        const laplacian = (4 * cardinal + diagonal - 20 * uC) * invSix;
        const damp = Math.min(0.32, baseDamp + sponge[idx]);

        // Velocity-damped leapfrog update
        let val = (2 - damp) * uC - (1 - damp) * prev[idx] + c2 * laplacian;

        // Soft amplitude ceiling prevents runaway standing-wave resonance in closed mirror traps
        if (val > 2.2) {
          val = 2.2 + Math.tanh((val - 2.2) * 0.5) * 0.6;
        } else if (val < -2.2) {
          val = -2.2 + Math.tanh((val + 2.2) * 0.5) * 0.6;
        }

        next[idx] = val;
      }
    }

    // Zero outer 1-cell border
    for (let x = 0; x < cols; x++) {
      next[x] = 0;
      next[(rows - 1) * cols + x] = 0;
    }
    for (let y = 0; y < rows; y++) {
      next[y * cols] = 0;
      next[y * cols + (cols - 1)] = 0;
    }

    // Rotate ping-pong buffers (zero allocation)
    this.prev = curr;
    this.curr = next;
    this.next = prev;
  }

  /**
   * Compute total wave RMS energy (useful for testing stability and telemetry).
   * @returns {number}
   */
  getEnergyRMS() {
    const { curr, size } = this;
    if (size === 0) return 0;
    let sumSq = 0;
    for (let i = 0; i < size; i++) {
      sumSq += curr[i] * curr[i];
    }
    return Math.sqrt(sumSq / size);
  }
}
