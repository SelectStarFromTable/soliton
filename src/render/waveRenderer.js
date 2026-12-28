import { getScaleNote, MAX_DEGREE } from '../audio/scales.js';

/**
 * High-DPI Canvas 2D renderer for Soliton.
 * Renders the 2D wave PDE field via real-time surface-normal caustic shading
 * on an offscreen ImageData buffer, composited smoothly beneath crisp
 * devicePixelRatio-scaled vector acoustic mirrors, bronze chimes, and emitters.
 */
export class WaveRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not acquire 2D rendering context');
    this.ctx = ctx;

    this.width = 1;
    this.height = 1;
    this.dpr = 1;

    // Offscreen low-res buffer matching wave grid dimensions
    this.offscreen = document.createElement('canvas');
    this.offCtx = this.offscreen.getContext('2d');
    /** @type {ImageData | null} */
    this.imageData = null;
    this.bufCols = 0;
    this.bufRows = 0;
    /** @type {Float32Array} */
    this.vignette = new Float32Array(0);
  }

  /**
   * Resize display canvas cleanly with devicePixelRatio clamping (<= 2 for smooth 60fps).
   * @param {number} cssWidth
   * @param {number} cssHeight
   */
  resize(cssWidth, cssHeight) {
    this.width = Math.max(1, Math.floor(cssWidth));
    this.height = Math.max(1, Math.floor(cssHeight));
    this.dpr = Math.min(2, window.devicePixelRatio || 1);

    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
  }

  /**
   * Ensure offscreen pixel buffer matches wave field grid size.
   * @param {number} cols
   * @param {number} rows
   */
  _ensureBuffer(cols, rows) {
    if (cols === this.bufCols && rows === this.bufRows && this.imageData) return;
    this.bufCols = cols;
    this.bufRows = rows;
    this.offscreen.width = cols;
    this.offscreen.height = rows;
    this.imageData = this.offCtx.createImageData(cols, rows);

    // Precompute subtle radial depth shading for the basin floor
    this.vignette = new Float32Array(cols * rows);
    for (let y = 0; y < rows; y++) {
      const ny = (y / Math.max(1, rows - 1)) * 2 - 1;
      for (let x = 0; x < cols; x++) {
        const nx = (x / Math.max(1, cols - 1)) * 2 - 1;
        const r2 = nx * nx * 0.72 + ny * ny * 0.85;
        this.vignette[y * cols + x] = Math.max(0.42, 1.0 - r2 * 0.36);
      }
    }
  }

  /**
   * Render one frame of the wave field, acoustic entities, and interactive overlays.
   * @param {import('../sim/waveField.js').WaveField} waveField
   * @param {import('../sim/entities.js').AcousticWorld} world
   * @param {object} uiState Live pointer/tool preview state
   */
  render(waveField, world, uiState) {
    const { ctx, width, height, dpr } = this;
    const { cols, rows, curr, wall } = waveField;

    this._ensureBuffer(cols, rows);
    const data = this.imageData.data;
    const vig = this.vignette;

    // 1. Surface-normal caustic shading of the 2D wave surface
    // Upper-left directional sky light and half-vector for specular liquid glints
    const lx = -0.52;
    const ly = -0.64;
    const lz = 0.56;
    const hx = -0.30;
    const hy = -0.37;
    const hz = 0.88;

    for (let y = 0; y < rows; y++) {
      const row = y * cols;
      const yUp = y > 0 ? row - cols : row;
      const yDn = y < rows - 1 ? row + cols : row;

      for (let x = 0; x < cols; x++) {
        const idx = row + x;
        const p = idx << 2;
        const v = vig[idx];

        if (wall[idx]) {
          // Match calm ambient water floor so the crisp high-DPI vector mirror sits cleanly with zero stair-stepping
          data[p] = (14 * v) | 0;
          data[p + 1] = (37 * v) | 0;
          data[p + 2] = (47 * v) | 0;
          data[p + 3] = 255;
          continue;
        }

        const h = curr[idx];
        const xL = x > 0 ? idx - 1 : idx;
        const xR = x < cols - 1 ? idx + 1 : idx;
        const dx = (curr[xR] - curr[xL]) * 2.55;
        const dy = (curr[yDn + x] - curr[yUp + x]) * 2.55;

        // Fast normalized surface normal (-dx, -dy, 1)
        const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);
        const nx = -dx * invLen;
        const ny = -dy * invLen;
        const nz = invLen;

        // Diffuse shading + crisp specular caustic glint
        const ndotl = nx * lx + ny * ly + nz * lz;
        const diff = ndotl > 0 ? ndotl : 0;
        const ndoth = nx * hx + ny * hy + nz * hz;
        let spec = 0;
        if (ndoth > 0.72) {
          const s = (ndoth - 0.72) * 3.57; // map [0.72..1] -> [0..1]
          spec = s * s * s;
        }

        // Height-driven bioluminescent seafoam crest vs deep mineral slate trough
        const crest = h > 0 ? Math.min(1.35, h * 1.35) : 0;
        const trough = h < 0 ? Math.min(1.0, -h * 1.15) : 0;
        const slopeMag = Math.min(1.0, Math.sqrt(dx * dx + dy * dy) * 0.65);

        // Obsidian-teal tidepool base modulated by basin depth vignette
        let r = (7 + diff * 13 + crest * 54 - trough * 4 + slopeMag * 12) * v + spec * 185;
        let g = (18 + diff * 34 + crest * 142 - trough * 10 + slopeMag * 34) * v + spec * 224;
        let b = (24 + diff * 42 + crest * 134 - trough * 11 + slopeMag * 38) * v + spec * 212;

        // Warm champagne highlight on very strong constructive interference crests
        if (crest > 0.55) {
          const glow = (crest - 0.55) * 1.15;
          r += glow * 72;
          g += glow * 64;
          b += glow * 34;
        }

        data[p] = r < 0 ? 0 : r > 255 ? 255 : r | 0;
        data[p + 1] = g < 0 ? 0 : g > 255 ? 255 : g | 0;
        data[p + 2] = b < 0 ? 0 : b > 255 ? 255 : b | 0;
        data[p + 3] = 255;
      }
    }

    this.offCtx.putImageData(this.imageData, 0, 0);

    // Composite onto high-DPI main canvas
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.offscreen, 0, 0, width, height);

    // 2. Render Acoustic Mirrors
    this._drawMirrors(ctx, world.mirrors, width, height);

    // Live mirror stroke preview
    if (uiState.mirrorDraft && uiState.mirrorDraft.length > 1) {
      this._drawMirrorStroke(ctx, uiState.mirrorDraft, width, height, 0.72);
    }

    // 3. Render Periodic Pulse Emitters
    this._drawEmitters(ctx, world.emitters, width, height);

    // 4. Render Resonant Chimes
    this._drawChimes(ctx, world, width, height, uiState);

    // 5. Render Live Placement / Tuning / Erase Cursors
    this._drawToolPreview(ctx, world, width, height, uiState);

    ctx.restore();
  }

  _drawMirrors(ctx, mirrors, width, height) {
    for (const mirror of mirrors) {
      this._drawMirrorStroke(ctx, mirror.points, width, height, 1.0);
    }
  }

  _drawMirrorStroke(ctx, points, width, height, alpha) {
    if (!points || points.length < 2) return;
    const minDim = Math.min(width, height);
    const strokeW = Math.max(4.5, minDim * 0.0095);

    const tracePath = () => {
      ctx.beginPath();
      ctx.moveTo(points[0].x * width, points[0].y * height);
      for (let i = 1; i < points.length - 1; i++) {
        const mx = ((points[i].x + points[i + 1].x) * 0.5) * width;
        const my = ((points[i].y + points[i + 1].y) * 0.5) * height;
        ctx.quadraticCurveTo(points[i].x * width, points[i].y * height, mx, my);
      }
      const last = points[points.length - 1];
      ctx.lineTo(last.x * width, last.y * height);
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = alpha;

    // Submerged ambient shadow halo
    tracePath();
    ctx.strokeStyle = 'rgba(2, 8, 12, 0.65)';
    ctx.lineWidth = strokeW + 6;
    ctx.stroke();

    // Brushed ceramic-silver waveguide body
    tracePath();
    ctx.strokeStyle = 'rgba(202, 222, 226, 0.86)';
    ctx.lineWidth = strokeW;
    ctx.stroke();

    // Fine top-edge specular gleam
    tracePath();
    ctx.strokeStyle = 'rgba(246, 253, 255, 0.72)';
    ctx.lineWidth = Math.max(1.2, strokeW * 0.28);
    ctx.stroke();

    ctx.restore();
  }

  _drawEmitters(ctx, emitters, width, height) {
    const minDim = Math.min(width, height);
    const baseR = Math.max(11, Math.min(16, minDim * 0.017));

    for (const em of emitters) {
      const x = em.x * width;
      const y = em.y * height;
      const pulse = em.pulseEnergy;

      ctx.save();

      // Subtle expanding pulse bloom when firing
      if (pulse > 0.01) {
        const bloomR = baseR + (1 - pulse) * baseR * 2.4;
        ctx.beginPath();
        ctx.arc(x, y, bloomR, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(240, 148, 102, ${pulse * 0.55})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Dark translucent dial well
      ctx.beginPath();
      ctx.arc(x, y, baseR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(10, 18, 22, 0.74)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(240, 148, 102, 0.28)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Radial phase progress arc (fills smoothly until next droplet)
      const startAngle = -Math.PI / 2;
      const endAngle = startAngle + em.phase * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(x, y, baseR, startAngle, endAngle);
      ctx.strokeStyle = `rgba(244, 152, 104, ${0.72 + pulse * 0.28})`;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Glowing coral-amber center bead
      const dotR = 3.1 + pulse * 2.4;
      ctx.beginPath();
      ctx.arc(x, y, dotR, 0, Math.PI * 2);
      ctx.fillStyle = pulse > 0.25 ? '#ffe3cf' : '#ef9264';
      ctx.fill();

      ctx.restore();
    }
  }

  _drawChimes(ctx, world, width, height, uiState) {
    const minDim = Math.min(width, height);
    const scaleFactor = Math.max(0.85, Math.min(1.2, minDim / 780));

    for (const chime of world.chimes) {
      const x = chime.x * width;
      const y = chime.y * height;
      // Lower notes are larger & deeper; higher notes are smaller & brighter
      const pitchNorm = chime.degree / MAX_DEGREE; // 0 = bass, 1 = treble
      const radius = (15.5 - pitchNorm * 5.8) * scaleFactor;
      const energy = chime.energy;
      const isHovered = uiState.hoveredChimeId === chime.id;

      ctx.save();

      // Expanding luminous resonance halos on strike
      for (const halo of chime.halos) {
        const t = halo.age / halo.maxAge;
        const ease = 1 - Math.pow(1 - t, 3);
        const haloR = radius + ease * (34 + halo.strength * 28) * scaleFactor;
        const alpha = (1 - t) * (1 - t) * (0.48 * halo.strength + 0.14);
        ctx.beginPath();
        ctx.arc(x, y, haloR, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(247, 214, 148, ${alpha})`;
        ctx.lineWidth = Math.max(1, (1 - t) * 2.4);
        ctx.stroke();
      }

      // Soft ambient golden aura while ringing
      if (energy > 0.03) {
        const grad = ctx.createRadialGradient(x, y, radius * 0.2, x, y, radius * 2.5);
        grad.addColorStop(0, `rgba(246, 212, 146, ${energy * 0.42})`);
        grad.addColorStop(1, 'rgba(246, 212, 146, 0)');
        ctx.beginPath();
        ctx.arc(x, y, radius * 2.5, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
      }

      // Outer burnished bronze resonator ring
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(11, 20, 24, ${0.72 - energy * 0.18})`;
      ctx.fill();

      const ringR = Math.round(222 + energy * 33);
      const ringG = Math.round(176 + energy * 62);
      const ringB = Math.round(104 + energy * 102);
      ctx.strokeStyle = `rgba(${ringR}, ${ringG}, ${ringB}, ${0.78 + energy * 0.22})`;
      ctx.lineWidth = isHovered ? 2.6 : 1.9 + energy * 0.9;
      ctx.stroke();

      // Inner harmonic core dot
      const coreR = Math.max(2.4, radius * 0.28) + energy * 1.8;
      ctx.beginPath();
      ctx.arc(x, y, coreR, 0, Math.PI * 2);
      ctx.fillStyle =
        energy > 0.35
          ? `rgba(255, 246, 224, ${0.82 + energy * 0.18})`
          : `rgba(228, 184, 114, 0.72)`;
      ctx.fill();

      // Delicate note label on hover or strong excitation
      if (isHovered || energy > 0.42) {
        const note = getScaleNote(world.scaleId, chime.degree);
        const labelAlpha = isHovered ? 0.96 : Math.min(0.88, (energy - 0.35) * 1.45);
        ctx.font = '500 11px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = `rgba(245, 238, 220, ${labelAlpha})`;
        ctx.fillText(note.label, x, y - radius - 6);
      }

      ctx.restore();
    }
  }

  _drawToolPreview(ctx, world, width, height, uiState) {
    // Active chime placement pitch-tuning overlay
    if (uiState.chimeDraft) {
      const { x, y, degree } = uiState.chimeDraft;
      const px = x * width;
      const py = y * height;
      const pitchNorm = degree / MAX_DEGREE;
      const radius = 15.5 - pitchNorm * 5.8;
      const note = getScaleNote(world.scaleId, degree);

      ctx.save();
      // Subtle vertical pitch guide rail
      ctx.beginPath();
      ctx.moveTo(px, py - 46);
      ctx.lineTo(px, py + 46);
      ctx.strokeStyle = 'rgba(236, 198, 132, 0.28)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([3, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Ghost chime ring
      ctx.beginPath();
      ctx.arc(px, py, radius + 2, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(248, 222, 168, 0.92)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Crisp pill badge showing live note name while tuning
      const text = `${note.label} · drag ↕ to tune`;
      ctx.font = '500 11.5px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
      const tw = ctx.measureText(text).width;
      const bx = Math.max(12, Math.min(width - tw - 28, px - tw / 2 - 8));
      const by = Math.max(58, py - radius - 34);

      ctx.fillStyle = 'rgba(9, 18, 23, 0.88)';
      roundRect(ctx, bx, by, tw + 16, 22, 11);
      ctx.fill();
      ctx.strokeStyle = 'rgba(232, 188, 118, 0.42)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#f6e7c6';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + 8, by + 11.5);
      ctx.restore();
      return;
    }

    // Erase cursor ring on desktop hover
    if (uiState.tool === 'erase' && uiState.pointer && uiState.pointer.visible) {
      const px = uiState.pointer.x * width;
      const py = uiState.pointer.y * height;
      const r = Math.min(width, height) * 0.032;
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, Math.max(18, r), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(240, 140, 112, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
