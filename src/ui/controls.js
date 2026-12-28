import { getScaleNote, MAX_DEGREE, SCALE_LIST } from '../audio/scales.js';
import { PRESETS } from '../sim/presets.js';
import { TIMBRES } from '../audio/synthEngine.js';

/**
 * Wires Pointer Events (desktop mouse + mobile touch), floating HUD controls,
 * settings popover, and keyboard shortcuts for Soliton.
 */
export function initControls({
  canvas,
  waveField,
  world,
  synth,
  uiState,
  onLoadPreset,
  onTogglePause,
  onClearAll,
  onCalmWaves,
}) {
  const toolButtons = Array.from(document.querySelectorAll('[data-tool]'));
  const audioBtn = document.getElementById('btn-audio');
  const audioLabel = document.getElementById('audio-label');
  const pauseBtn = document.getElementById('btn-pause');
  const settingsBtn = document.getElementById('btn-settings');
  const clearBtn = document.getElementById('btn-clear');
  const calmBtn = document.getElementById('btn-calm');
  const resetPresetBtn = document.getElementById('btn-reset-preset');
  const settingsPanel = document.getElementById('settings-panel');
  const closeSettingsBtn = document.getElementById('btn-close-settings');
  const presetGrid = document.getElementById('preset-grid');
  const presetSelect = document.getElementById('preset-select');
  const scaleSelect = document.getElementById('scale-select');
  const timbreGroup = document.getElementById('timbre-group');
  const speedSlider = document.getElementById('slider-speed');
  const resonanceSlider = document.getElementById('slider-resonance');
  const feedbackSlider = document.getElementById('slider-feedback');
  const speedValue = document.getElementById('val-speed');
  const resonanceValue = document.getElementById('val-resonance');
  const feedbackValue = document.getElementById('val-feedback');
  const statusSubtitle = document.getElementById('status-subtitle');
  const noteWhisper = document.getElementById('note-whisper');
  const toolHint = document.getElementById('tool-hint');

  const TOOL_HINTS = {
    ripple: 'Tap or drag across the basin to send ripples',
    chime: 'Tap to place a chime · drag vertically to tune pitch',
    mirror: 'Draw smooth curved reflectors to focus and bounce waves',
    emitter: 'Place a steady pulse dropper (drag ↕ to adjust tempo)',
    erase: 'Tap or sweep over any chime, emitter, or mirror to remove',
  };

  // Populate scale dropdown
  if (scaleSelect) {
    scaleSelect.innerHTML = '';
    for (const sc of SCALE_LIST) {
      const opt = document.createElement('option');
      opt.value = sc.id;
      opt.textContent = sc.name;
      scaleSelect.appendChild(opt);
    }
  }

  // Populate compact preset select in dock
  if (presetSelect) {
    presetSelect.innerHTML = '';
    for (const p of PRESETS) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      presetSelect.appendChild(opt);
    }
  }

  // Populate preset cards in settings drawer
  if (presetGrid) {
    presetGrid.innerHTML = '';
    for (const p of PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-card';
      btn.dataset.presetId = p.id;
      btn.innerHTML = `<span class="preset-card-title">${p.name}</span><span class="preset-card-sub">${p.subtitle}</span>`;
      btn.addEventListener('click', () => {
        onLoadPreset(p.id);
        syncControlsFromState();
      });
      presetGrid.appendChild(btn);
    }
  }

  // Populate timbre pills
  if (timbreGroup) {
    timbreGroup.innerHTML = '';
    for (const t of TIMBRES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-choice';
      btn.dataset.timbreId = t.id;
      btn.textContent = t.name;
      btn.addEventListener('click', () => {
        synth.setTimbre(t.id);
        syncControlsFromState();
      });
      timbreGroup.appendChild(btn);
    }
  }

  function setTool(tool) {
    uiState.tool = tool;
    uiState.mirrorDraft = null;
    uiState.chimeDraft = null;
    for (const btn of toolButtons) {
      const active = btn.dataset.tool === tool;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    canvas.dataset.tool = tool;
    if (toolHint) {
      toolHint.textContent = TOOL_HINTS[tool] || '';
    }
  }

  function setSettingsOpen(open) {
    uiState.settingsOpen = open;
    if (settingsPanel) {
      settingsPanel.classList.toggle('is-open', open);
      settingsPanel.setAttribute('aria-hidden', open ? 'false' : 'true');
    }
    if (settingsBtn) {
      settingsBtn.classList.toggle('is-active', open);
      settingsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
  }

  function syncAudioUI() {
    if (!audioBtn || !audioLabel) return;
    audioBtn.classList.toggle('is-live', synth.enabled);
    audioBtn.setAttribute('aria-pressed', synth.enabled ? 'true' : 'false');
    audioLabel.textContent = synth.enabled ? 'Sound On' : 'Enable Sound';
  }

  function syncPauseUI() {
    if (!pauseBtn) return;
    pauseBtn.classList.toggle('is-active', uiState.paused);
    pauseBtn.setAttribute('aria-pressed', uiState.paused ? 'true' : 'false');
    pauseBtn.setAttribute('aria-label', uiState.paused ? 'Resume simulation' : 'Pause simulation');
    pauseBtn.title = uiState.paused ? 'Resume (Space)' : 'Pause (Space)';
    const iconPlay = pauseBtn.querySelector('.icon-play');
    const iconPause = pauseBtn.querySelector('.icon-pause');
    if (iconPlay && iconPause) {
      iconPlay.style.display = uiState.paused ? 'block' : 'none';
      iconPause.style.display = uiState.paused ? 'none' : 'block';
    }
  }

  function syncControlsFromState() {
    if (presetSelect) presetSelect.value = uiState.activePresetId;
    if (scaleSelect) scaleSelect.value = world.scaleId;

    if (presetGrid) {
      for (const el of presetGrid.querySelectorAll('.preset-card')) {
        el.classList.toggle('is-active', el.dataset.presetId === uiState.activePresetId);
      }
    }
    if (timbreGroup) {
      for (const el of timbreGroup.querySelectorAll('.pill-choice')) {
        el.classList.toggle('is-active', el.dataset.timbreId === synth.timbre);
      }
    }

    if (speedSlider && speedValue) {
      const pct = Math.round(((waveField.waveSpeed - 0.35) / 0.65) * 100);
      speedSlider.value = String(Math.max(0, Math.min(100, pct)));
      speedValue.textContent = `${speedSlider.value}%`;
    }

    // Resonance is inverse of damping: high resonance = low damping
    if (resonanceSlider && resonanceValue) {
      const resNorm = 1 - (waveField.damping - 0.003) / (0.032 - 0.003);
      const pct = Math.round(Math.max(0, Math.min(100, resNorm * 100)));
      resonanceSlider.value = String(pct);
      resonanceValue.textContent = `${pct}%`;
    }

    if (feedbackSlider && feedbackValue) {
      const pct = Math.round((world.feedback / 0.42) * 100);
      feedbackSlider.value = String(Math.max(0, Math.min(100, pct)));
      feedbackValue.textContent = `${feedbackSlider.value}%`;
    }

    const activePreset = PRESETS.find((p) => p.id === uiState.activePresetId);
    if (statusSubtitle && activePreset) {
      statusSubtitle.textContent = activePreset.name;
    }

    syncAudioUI();
    syncPauseUI();
  }

  // Recent note whisper tracker
  const recentNotes = [];
  let whisperTimeout = 0;
  function pushNoteWhisper(label) {
    if (!noteWhisper) return;
    if (recentNotes[0] !== label) {
      recentNotes.unshift(label);
      if (recentNotes.length > 3) recentNotes.pop();
    }
    noteWhisper.textContent = recentNotes.join(' · ');
    noteWhisper.classList.add('is-visible');
    window.clearTimeout(whisperTimeout);
    whisperTimeout = window.setTimeout(() => {
      noteWhisper.classList.remove('is-visible');
    }, 2400);
  }

  // Wire HUD buttons
  for (const btn of toolButtons) {
    btn.addEventListener('click', () => setTool(btn.dataset.tool));
  }

  if (audioBtn) {
    audioBtn.addEventListener('click', async () => {
      await synth.toggle();
      syncAudioUI();
      // Give an immediate delicate preview chime when sound is unlocked
      if (synth.enabled) {
        const note = getScaleNote(world.scaleId, 7);
        synth.playChime(note.freq, 0.45, 0);
        pushNoteWhisper(note.label);
      }
    });
  }

  if (pauseBtn) {
    pauseBtn.addEventListener('click', () => {
      onTogglePause();
      syncPauseUI();
    });
  }

  if (settingsBtn) {
    settingsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setSettingsOpen(!uiState.settingsOpen);
    });
  }

  if (closeSettingsBtn) {
    closeSettingsBtn.addEventListener('click', () => setSettingsOpen(false));
  }

  if (presetSelect) {
    presetSelect.addEventListener('change', () => {
      onLoadPreset(presetSelect.value);
      syncControlsFromState();
    });
  }

  if (scaleSelect) {
    scaleSelect.addEventListener('change', () => {
      world.scaleId = scaleSelect.value;
      syncControlsFromState();
    });
  }

  if (speedSlider) {
    speedSlider.addEventListener('input', () => {
      const t = Number(speedSlider.value) / 100;
      waveField.waveSpeed = 0.35 + t * 0.65;
      if (speedValue) speedValue.textContent = `${speedSlider.value}%`;
    });
  }

  if (resonanceSlider) {
    resonanceSlider.addEventListener('input', () => {
      const t = Number(resonanceSlider.value) / 100;
      // High resonance = low damping (0.003), low resonance = 0.032
      waveField.damping = 0.032 - t * (0.032 - 0.003);
      if (resonanceValue) resonanceValue.textContent = `${resonanceSlider.value}%`;
    });
  }

  if (feedbackSlider) {
    feedbackSlider.addEventListener('input', () => {
      const t = Number(feedbackSlider.value) / 100;
      world.feedback = t * 0.42;
      if (feedbackValue) feedbackValue.textContent = `${feedbackSlider.value}%`;
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      onClearAll();
      setSettingsOpen(false);
    });
  }

  if (calmBtn) {
    calmBtn.addEventListener('click', () => {
      onCalmWaves();
    });
  }

  if (resetPresetBtn) {
    resetPresetBtn.addEventListener('click', () => {
      onLoadPreset(uiState.activePresetId);
      syncControlsFromState();
    });
  }

  // Pointer Events on canvas (unified mouse + touch + stylus)
  let activePointerId = null;
  let lastDragPos = null;
  let draftStartY = 0;
  let draftBaseDegree = 6;
  let activeEmitter = null;
  let emitterStartY = 0;

  function toNorm(e) {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    return {
      x: Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / w)),
      y: Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / h)),
      aspect: w / h,
    };
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    if (uiState.settingsOpen) {
      setSettingsOpen(false);
    }

    // Wake iPadOS/iOS Safari if AudioContext was interrupted or suspended
    synth.ensureRunning();

    canvas.setPointerCapture(e.pointerId);
    activePointerId = e.pointerId;
    const pos = toNorm(e);
    uiState.pointer = { x: pos.x, y: pos.y, visible: true };
    lastDragPos = pos;

    if (uiState.tool === 'ripple') {
      waveField.injectImpulse(pos.x, pos.y, 1.12, 0.022);
      synth.playWaterDrop((pos.x - 0.5) * 1.6, 0.7);
    } else if (uiState.tool === 'chime') {
      // Initial degree mapped smoothly from vertical position (higher up = higher pitch)
      const deg = Math.round((1 - pos.y) * MAX_DEGREE);
      draftStartY = pos.y;
      draftBaseDegree = deg;
      uiState.chimeDraft = { x: pos.x, y: pos.y, degree: deg };
      // Preview pitch immediately if audio is unlocked
      const note = getScaleNote(world.scaleId, deg);
      synth.playChime(note.freq, 0.42, (pos.x - 0.5) * 1.6);
      pushNoteWhisper(note.label);
    } else if (uiState.tool === 'mirror') {
      uiState.mirrorDraft = [{ x: pos.x, y: pos.y }];
    } else if (uiState.tool === 'emitter') {
      activeEmitter = world.addEmitter(pos.x, pos.y, 2.0, 0.96, 0.98);
      emitterStartY = pos.y;
      waveField.injectImpulse(pos.x, pos.y, 0.95, 0.02);
    } else if (uiState.tool === 'erase') {
      world.eraseAt(pos.x, pos.y, pos.aspect, 0.042);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const pos = toNorm(e);
    uiState.pointer = { x: pos.x, y: pos.y, visible: e.pointerType === 'mouse' };

    if (activePointerId !== e.pointerId) {
      // Hover inspection for chimes on desktop
      const hovered = world.findChimeNear(pos.x, pos.y, pos.aspect, 0.032);
      uiState.hoveredChimeId = hovered ? hovered.id : null;
      return;
    }

    if (uiState.tool === 'ripple') {
      const dist = lastDragPos
        ? Math.hypot((pos.x - lastDragPos.x) * pos.aspect, pos.y - lastDragPos.y)
        : 0;
      if (dist > 0.008) {
        waveField.injectImpulse(pos.x, pos.y, 0.58, 0.017);
        lastDragPos = pos;
      }
    } else if (uiState.tool === 'chime' && uiState.chimeDraft) {
      // Drag vertically to shift pitch degree
      const deltaSteps = Math.round((draftStartY - pos.y) * 24);
      const nextDeg = Math.max(0, Math.min(MAX_DEGREE, draftBaseDegree + deltaSteps));
      if (nextDeg !== uiState.chimeDraft.degree) {
        uiState.chimeDraft.degree = nextDeg;
        const note = getScaleNote(world.scaleId, nextDeg);
        synth.playChime(note.freq, 0.36, (uiState.chimeDraft.x - 0.5) * 1.6);
        pushNoteWhisper(note.label);
      }
    } else if (uiState.tool === 'mirror' && uiState.mirrorDraft) {
      const prev = uiState.mirrorDraft[uiState.mirrorDraft.length - 1];
      const dist = Math.hypot((pos.x - prev.x) * pos.aspect, pos.y - prev.y);
      if (dist > 0.014) {
        uiState.mirrorDraft.push({ x: pos.x, y: pos.y });
      }
    } else if (uiState.tool === 'emitter' && activeEmitter) {
      // Drag vertically to tune pulse period (up = faster, down = slower)
      const dy = pos.y - emitterStartY;
      activeEmitter.period = Math.max(0.6, Math.min(4.8, 2.0 + dy * 6.5));
    } else if (uiState.tool === 'erase') {
      world.eraseAt(pos.x, pos.y, pos.aspect, 0.042);
    }
  });

  function finishPointer(e) {
    if (activePointerId !== e.pointerId) return;
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }

    if (uiState.tool === 'chime' && uiState.chimeDraft) {
      const { x, y, degree } = uiState.chimeDraft;
      const chime = world.addChime(x, y, degree);
      chime.energy = 0.7;
      chime.halos.push({ age: 0, maxAge: 0.9, strength: 0.65 });
      waveField.injectImpulse(x, y, 0.42, 0.016);
      uiState.chimeDraft = null;
    } else if (uiState.tool === 'mirror' && uiState.mirrorDraft) {
      if (uiState.mirrorDraft.length >= 2) {
        world.addMirror(uiState.mirrorDraft, 0.0085);
      }
      uiState.mirrorDraft = null;
    }

    activePointerId = null;
    activeEmitter = null;
    lastDragPos = null;
  }

  canvas.addEventListener('pointerup', finishPointer);
  canvas.addEventListener('pointercancel', finishPointer);
  canvas.addEventListener('touchend', () => synth.ensureRunning(), { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      synth.ensureRunning();
    }
  });
  canvas.addEventListener('pointerleave', () => {
    uiState.pointer.visible = false;
    uiState.hoveredChimeId = null;
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', async (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    if (e.key === '1') setTool('ripple');
    else if (e.key === '2') setTool('chime');
    else if (e.key === '3') setTool('mirror');
    else if (e.key === '4') setTool('emitter');
    else if (e.key === '5') setTool('erase');
    else if (e.key === ' ') {
      e.preventDefault();
      onTogglePause();
      syncPauseUI();
    } else if (e.key === 'm' || e.key === 'M') {
      await synth.toggle();
      syncAudioUI();
    } else if (e.key === 'Escape') {
      setSettingsOpen(false);
    }
  });

  setTool('ripple');
  syncControlsFromState();

  return {
    syncControlsFromState,
    pushNoteWhisper,
  };
}
