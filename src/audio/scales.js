/**
 * Curated musical scales for Soliton's harmonic resonators.
 * Each scale exposes 15 ordered degrees spanning ~2+ octaves with frequencies (Hz)
 * and readable note labels.
 */

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

/**
 * Convert MIDI note number to equal-temperament frequency in Hz.
 * @param {number} midi
 * @returns {number}
 */
function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Format MIDI note number to note name + octave (e.g. "C4").
 * @param {number} midi
 * @returns {string}
 */
function midiToLabel(midi) {
  const note = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${note}${octave}`;
}

/**
 * Build a 15-degree scale from semitone intervals above a base MIDI note.
 * @param {number} baseMidi
 * @param {number[]} intervals
 * @param {number} count
 */
function buildSemitoneScale(baseMidi, intervals, count = 15) {
  const degrees = [];
  for (let i = 0; i < count; i++) {
    const octaveShift = Math.floor(i / intervals.length) * 12;
    const semitone = intervals[i % intervals.length];
    const midi = baseMidi + octaveShift + semitone;
    degrees.push({
      degree: i,
      freq: midiToFreq(midi),
      label: midiToLabel(midi),
    });
  }
  return degrees;
}

/**
 * Build a 15-degree pure Just Intonation scale rooted on C3 (130.81 Hz).
 */
function buildJustScale() {
  const rootHz = 130.81278; // C3
  const ratios = [
    { ratio: 1 / 1, name: 'C' },
    { ratio: 9 / 8, name: 'D' },
    { ratio: 5 / 4, name: 'E' },
    { ratio: 4 / 3, name: 'F' },
    { ratio: 3 / 2, name: 'G' },
    { ratio: 5 / 3, name: 'A' },
    { ratio: 15 / 8, name: 'B' },
  ];
  const degrees = [];
  for (let i = 0; i < 15; i++) {
    const oct = Math.floor(i / ratios.length);
    const entry = ratios[i % ratios.length];
    degrees.push({
      degree: i,
      freq: rootHz * entry.ratio * Math.pow(2, oct),
      label: `${entry.name}${3 + oct}`,
    });
  }
  return degrees;
}

export const SCALES = {
  lydian: {
    id: 'lydian',
    name: 'Lydian Drift',
    notes: buildSemitoneScale(48, [0, 2, 4, 6, 7, 9, 11], 15), // C3 Lydian
  },
  hirajoshi: {
    id: 'hirajoshi',
    name: 'Hirajoshi',
    notes: buildSemitoneScale(48, [0, 2, 3, 7, 8], 15), // C3 Hirajoshi
  },
  pentatonic: {
    id: 'pentatonic',
    name: 'Major Pentatonic',
    notes: buildSemitoneScale(48, [0, 2, 4, 7, 9], 15), // C3 Pentatonic
  },
  dorian: {
    id: 'dorian',
    name: 'Dorian Mist',
    notes: buildSemitoneScale(50, [0, 2, 3, 5, 7, 9, 10], 15), // D3 Dorian
  },
  just: {
    id: 'just',
    name: 'Just Intonation',
    notes: buildJustScale(),
  },
  wholetone: {
    id: 'wholetone',
    name: 'Whole Tone',
    notes: buildSemitoneScale(48, [0, 2, 4, 6, 8, 10], 15), // C3 Whole Tone
  },
};

export const SCALE_LIST = Object.values(SCALES);
export const MAX_DEGREE = 14;

/**
 * Look up frequency & label for a given scale and degree index.
 * @param {string} scaleId
 * @param {number} degree
 */
export function getScaleNote(scaleId, degree) {
  const scale = SCALES[scaleId] || SCALES.lydian;
  const clamped = Math.max(0, Math.min(scale.notes.length - 1, Math.round(degree)));
  return scale.notes[clamped];
}
