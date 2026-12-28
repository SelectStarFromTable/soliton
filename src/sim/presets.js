/**
 * Curated acoustic environments in normalized [0, 1] coordinates
 * so every preset adapts naturally to both widescreen desktop and tall mobile viewports.
 */

/**
 * Helper to generate a smooth circular/elliptical arc polyline.
 */
function makeArc(cx, cy, rx, ry, startAngle, endAngle, segments = 26) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = startAngle + (endAngle - startAngle) * t;
    pts.push({
      x: cx + Math.cos(a) * rx,
      y: cy + Math.sin(a) * ry,
    });
  }
  return pts;
}

/**
 * Helper to generate a smooth parabolic reflector polyline facing left or right.
 */
function makeParabola(vertexX, centerY, halfHeight, depthX, segments = 24) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const s = (i / segments) * 2 - 1; // [-1, 1]
    pts.push({
      x: vertexX + depthX * s * s,
      y: centerY + halfHeight * s,
    });
  }
  return pts;
}

export const PRESETS = [
  {
    id: 'sanctuary',
    name: 'Parabolic Sanctuary',
    subtitle: 'Opposing parabolic reflectors focusing harmonic waves',
    scaleId: 'lydian',
    timbre: 'bell',
    waveSpeed: 0.74,
    damping: 0.0075,
    feedback: 0.26,
    build(world) {
      // Two opposing parabolic acoustic mirrors framing the basin
      world.addMirror(makeParabola(0.11, 0.48, 0.28, 0.095), 0.0085);
      world.addMirror(makeParabola(0.89, 0.48, 0.28, -0.095), 0.0085);

      // Gentle emitter near left focus
      world.addEmitter(0.24, 0.48, 2.45, 0.92, 1.0);

      // Constellation of 7 Lydian chimes catching direct & focused reflections
      const chimes = [
        [0.42, 0.34, 9],
        [0.42, 0.62, 5],
        [0.54, 0.25, 12],
        [0.54, 0.48, 2],
        [0.54, 0.71, 7],
        [0.68, 0.37, 11],
        [0.68, 0.59, 4],
      ];
      for (const [x, y, deg] of chimes) {
        world.addChime(x, y, deg);
      }

      // Immediate welcoming ripple so the canvas shimmers on first frame
      world.waveField.injectImpulse(0.24, 0.48, 1.05, 0.024);
    },
  },
  {
    id: 'phase',
    name: 'Phase Drift',
    subtitle: 'Two detuned pulse sources weaving shifting polyrhythms',
    scaleId: 'hirajoshi',
    timbre: 'marimba',
    waveSpeed: 0.72,
    damping: 0.009,
    feedback: 0.2,
    build(world) {
      // Subtle angled wing mirrors on top and bottom edges
      world.addMirror(
        [
          { x: 0.33, y: 0.14 },
          { x: 0.50, y: 0.11 },
          { x: 0.67, y: 0.14 },
        ],
        0.008
      );
      world.addMirror(
        [
          { x: 0.33, y: 0.82 },
          { x: 0.50, y: 0.85 },
          { x: 0.67, y: 0.82 },
        ],
        0.008
      );

      // Slightly detuned periods (1.85s vs 2.04s) for Steve Reich-style phasing
      world.addEmitter(0.18, 0.32, 1.85, 0.9, 0.92);
      world.addEmitter(0.82, 0.64, 2.04, 0.42, 0.92);

      // Diagonal staggered Hirajoshi spine
      const chimes = [
        [0.34, 0.66, 0],
        [0.39, 0.52, 3],
        [0.44, 0.38, 6],
        [0.50, 0.56, 4],
        [0.50, 0.30, 10],
        [0.56, 0.62, 5],
        [0.56, 0.44, 8],
        [0.62, 0.32, 12],
        [0.66, 0.48, 9],
      ];
      for (const [x, y, deg] of chimes) {
        world.addChime(x, y, deg);
      }

      world.waveField.injectImpulse(0.18, 0.32, 0.95, 0.022);
      world.waveField.injectImpulse(0.82, 0.64, 0.85, 0.022);
    },
  },
  {
    id: 'slit',
    name: 'Double Slit Choir',
    subtitle: 'Wave diffraction interference playing a harmonic arc',
    scaleId: 'just',
    timbre: 'glass',
    waveSpeed: 0.78,
    damping: 0.0065,
    feedback: 0.16,
    build(world) {
      // Central barrier with two diffraction apertures
      const wallX = 0.40;
      world.addMirror(
        [
          { x: wallX, y: 0.10 },
          { x: wallX, y: 0.34 },
        ],
        0.0095
      );
      world.addMirror(
        [
          { x: wallX, y: 0.42 },
          { x: wallX, y: 0.54 },
        ],
        0.0095
      );
      world.addMirror(
        [
          { x: wallX, y: 0.62 },
          { x: wallX, y: 0.86 },
        ],
        0.0095
      );

      // Coherent wave source illuminating both slits
      world.addEmitter(0.18, 0.48, 1.55, 0.95, 1.12);

      // Semicircular detector arc of Just Intonation chimes in the interference zone
      const count = 9;
      const degrees = [0, 2, 4, 6, 7, 9, 11, 13, 14];
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const angle = -Math.PI * 0.36 + t * Math.PI * 0.72;
        const x = 0.46 + Math.cos(angle) * 0.31;
        const y = 0.48 + Math.sin(angle) * 0.34;
        world.addChime(x, y, degrees[i]);
      }

      world.waveField.injectImpulse(0.18, 0.48, 1.15, 0.024);
    },
  },
  {
    id: 'mandala',
    name: 'Tidal Mandala',
    subtitle: 'Four outer arcs reflecting ripples back through a chime ring',
    scaleId: 'pentatonic',
    timbre: 'bell',
    waveSpeed: 0.7,
    damping: 0.007,
    feedback: 0.28,
    build(world) {
      // Four outer concave mirror arcs around the perimeter
      const cx = 0.5;
      const cy = 0.48;
      const rx = 0.35;
      const ry = 0.34;
      const arcSpan = 0.56;
      const centers = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];
      for (const mid of centers) {
        world.addMirror(makeArc(cx, cy, rx, ry, mid - arcSpan, mid + arcSpan, 18), 0.008);
      }

      // Slow breathing central pulse
      world.addEmitter(cx, cy, 3.2, 0.92, 0.95);

      // Concentric ring of 8 pentatonic chimes
      const ringDegrees = [2, 5, 7, 10, 4, 8, 11, 13];
      for (let i = 0; i < ringDegrees.length; i++) {
        const a = (i / ringDegrees.length) * Math.PI * 2 - Math.PI / 2;
        world.addChime(cx + Math.cos(a) * 0.18, cy + Math.sin(a) * 0.19, ringDegrees[i]);
      }

      world.waveField.injectImpulse(cx, cy, 1.0, 0.024);
    },
  },
];

export function getPresetById(id) {
  return PRESETS.find((p) => p.id === id) || PRESETS[0];
}
