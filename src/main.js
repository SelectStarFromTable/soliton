import { WaveField } from './sim/waveField.js';
import { AcousticWorld } from './sim/entities.js';
import { getPresetById } from './sim/presets.js';
import { SynthEngine } from './audio/synthEngine.js';
import { WaveRenderer } from './render/waveRenderer.js';
import { initControls } from './ui/controls.js';

/**
 * Soliton application bootstrapper.
 * Coordinates fixed-timestep wave physics (with clamped delta time),
 * acoustic entity updates, procedural Web Audio synthesis, and high-DPI rendering.
 */
function bootstrap() {
  const canvas = document.getElementById('basin-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error('Missing #basin-canvas element');
  }

  const waveField = new WaveField(window.innerWidth, window.innerHeight, 34000);
  const world = new AcousticWorld(waveField);
  const synth = new SynthEngine();
  const renderer = new WaveRenderer(canvas);

  const uiState = {
    tool: 'ripple',
    paused: false,
    settingsOpen: false,
    activePresetId: 'sanctuary',
    hoveredChimeId: null,
    chimeDraft: null,
    mirrorDraft: null,
    pointer: { x: 0.5, y: 0.5, visible: false },
  };

  let controlsApi = null;

  function loadPreset(presetId) {
    const preset = getPresetById(presetId);
    uiState.activePresetId = preset.id;
    world.clearAll();
    world.scaleId = preset.scaleId;
    world.feedback = preset.feedback;
    waveField.waveSpeed = preset.waveSpeed;
    waveField.damping = preset.damping;
    synth.setTimbre(preset.timbre);
    preset.build(world);
    world.syncWalls();
  }

  function handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.resize(w, h);
    const gridChanged = waveField.resize(w, h);
    if (gridChanged) {
      world.syncWalls();
    }
  }

  controlsApi = initControls({
    canvas,
    waveField,
    world,
    synth,
    uiState,
    onLoadPreset: (id) => loadPreset(id),
    onTogglePause: () => {
      uiState.paused = !uiState.paused;
    },
    onClearAll: () => {
      world.clearAll();
    },
    onCalmWaves: () => {
      waveField.clearWaves();
    },
  });

  handleResize();
  loadPreset('sanctuary');
  controlsApi.syncControlsFromState();

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(handleResize, 60);
  });

  // Fixed-timestep simulation loop with clamped dt for rock-solid physics stability
  const FIXED_STEP = 1 / 60;
  const MAX_FRAME_DT = 0.05; // Clamp frame deltas so tab switching never causes instability
  let accumulator = 0;
  let lastTime = performance.now();

  function frame(now) {
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.max(0, Math.min(MAX_FRAME_DT, rawDt));

    if (!uiState.paused) {
      accumulator += dt;
      let substeps = 0;
      const maxSubsteps = 3;

      while (accumulator >= FIXED_STEP && substeps < maxSubsteps) {
        waveField.step();
        world.update(FIXED_STEP, ({ freq, velocity, label, pan }) => {
          synth.playChime(freq, velocity, pan);
          controlsApi.pushNoteWhisper(label);
        });
        accumulator -= FIXED_STEP;
        substeps++;
      }

      if (substeps === maxSubsteps) {
        accumulator = 0;
      }
    }

    renderer.render(waveField, world, uiState);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

bootstrap();
