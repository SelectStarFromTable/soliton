import test from 'node:test';
import assert from 'node:assert/strict';

import { WaveField } from '../src/sim/waveField.js';
import { AcousticWorld } from '../src/sim/entities.js';
import { PRESETS } from '../src/sim/presets.js';
import { SCALES, getScaleNote, MAX_DEGREE } from '../src/audio/scales.js';
import { createSilentWavDataUri } from '../src/audio/synthEngine.js';

test('WaveField stays numerically stable over 600 steps at maximum speed and minimal damping', () => {
  const wf = new WaveField(1280, 720, 12000);
  wf.waveSpeed = 1.0;
  wf.damping = 0.0015;
  wf.injectImpulse(0.5, 0.5, 2.0, 0.02);
  wf.injectImpulse(0.48, 0.52, 2.0, 0.02);

  for (let i = 0; i < 600; i++) {
    wf.step();
  }

  for (let i = 0; i < wf.size; i++) {
    assert.ok(Number.isFinite(wf.curr[i]), `Non-finite cell at index ${i}`);
    assert.ok(Math.abs(wf.curr[i]) <= 3.0, `Amplitude exceeded clamp at index ${i}: ${wf.curr[i]}`);
  }
});

test('WaveField energy decays smoothly due to fluid damping and sponge boundaries', () => {
  const wf = new WaveField(1000, 1000, 10000);
  wf.injectImpulse(0.5, 0.5, 1.2, 0.03);
  const initialRms = wf.getEnergyRMS();
  assert.ok(initialRms > 0.01);

  for (let i = 0; i < 400; i++) {
    wf.step();
  }
  const finalRms = wf.getEnergyRMS();
  assert.ok(finalRms < initialRms * 0.45, `Expected energy decay: ${initialRms} -> ${finalRms}`);
});

test('AcousticWorld mirrors rasterize onto wall cells and chimes trigger on passing wave crests', () => {
  const wf = new WaveField(1200, 800, 12000);
  const world = new AcousticWorld(wf);
  world.addMirror(
    [
      { x: 0.2, y: 0.2 },
      { x: 0.2, y: 0.8 },
    ],
    0.01
  );
  let wallCount = 0;
  for (let i = 0; i < wf.size; i++) wallCount += wf.wall[i];
  assert.ok(wallCount > 15, 'Mirror should rasterize wall cells');

  world.addChime(0.56, 0.5, 6);
  wf.injectImpulse(0.45, 0.5, 1.3, 0.022);

  let rings = 0;
  for (let i = 0; i < 120; i++) {
    wf.step();
    world.update(1 / 60, (evt) => {
      rings++;
      assert.ok(evt.freq > 100 && evt.freq < 3000);
      assert.ok(evt.velocity >= 0.16 && evt.velocity <= 1.0);
    });
  }
  assert.ok(rings >= 1, `Expected chime to trigger from wave crest, got ${rings}`);
});

test('All scales are strictly ascending in frequency and cover MAX_DEGREE', () => {
  for (const scale of Object.values(SCALES)) {
    let prevFreq = 0;
    for (let d = 0; d <= MAX_DEGREE; d++) {
      const note = getScaleNote(scale.id, d);
      assert.ok(note.freq > prevFreq, `${scale.id} degree ${d} not ascending`);
      assert.ok(note.label.length >= 2);
      prevFreq = note.freq;
    }
  }
});

test('All four presets construct valid mirrors, emitters, and chimes without errors', () => {
  for (const preset of PRESETS) {
    const wf = new WaveField(1280, 720, 10000);
    const world = new AcousticWorld(wf);
    preset.build(world);
    assert.ok(world.chimes.length >= 7, `Preset ${preset.id} should have chimes`);
    assert.ok(world.mirrors.length >= 2, `Preset ${preset.id} should have mirrors`);
    assert.ok(world.emitters.length >= 1, `Preset ${preset.id} should have emitters`);
    for (let i = 0; i < 60; i++) {
      wf.step();
      world.update(1 / 60);
    }
    assert.ok(Number.isFinite(wf.getEnergyRMS()));
  }
});

test('createSilentWavDataUri emits a valid 8kHz mono silent PCM WAV', () => {
  const uri = createSilentWavDataUri();
  assert.ok(uri.startsWith('data:audio/wav;base64,'));
  const bytes = Buffer.from(uri.slice('data:audio/wav;base64,'.length), 'base64');
  assert.equal(bytes.length, 844);
  assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(bytes.readUInt32LE(4), 836);
  assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WAVE');
  assert.equal(bytes.subarray(12, 16).toString('ascii'), 'fmt ');
  assert.equal(bytes.readUInt16LE(20), 1); // PCM
  assert.equal(bytes.readUInt16LE(22), 1); // mono
  assert.equal(bytes.readUInt32LE(24), 8000); // sampleRate
  assert.equal(bytes.subarray(36, 40).toString('ascii'), 'data');
  assert.equal(bytes.readUInt32LE(40), 800);
  for (let i = 44; i < bytes.length; i++) {
    assert.equal(bytes[i], 0x80);
  }
});
