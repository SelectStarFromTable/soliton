# Soliton

An interactive 2D wave-interference and resonant chime sandbox. Waves propagate across a real-time simulated acoustic basin, reflect and diffract off sculpted mirrors, and trigger procedurally synthesized modal bells—turning spatial geometry into emergent polyrhythmic music.

## Features

- **Real-time 2D Wave PDE Solver:** 9-point isotropic Laplacian leapfrog integration with CFL-safe speed clamping, absorbing sponge boundaries, and smooth acoustic mirror reflection.
- **Interactive Acoustic Tools:** Drop ripples, place pitch-tunable chimes, draw curved ceramic-silver mirrors, add periodic pulse emitters, and erase elements using unified Pointer Events (desktop mouse & mobile touch).
- **Procedural Web Audio Synthesizer:** Explicit user-gesture audio unlock, three synthesized modal timbres (*Crystal Bell*, *Warm Marimba*, *Glass Harmonica*), six harmonic scales (*Lydian Drift*, *Hirajoshi*, *Major Pentatonic*, *Dorian Mist*, *Just Intonation*, *Whole Tone*), stereo ping-pong echo, voice-stealing polyphony cap, and soft dynamics compression.
- **Curated Acoustic Scenes:** *Parabolic Sanctuary*, *Phase Drift*, *Double Slit Choir*, and *Tidal Mandala*.
- **Zero Dependencies:** Pure vanilla ES modules, Canvas 2D surface-normal caustic rendering, and Web Audio API with relative asset paths.

## Local Development

```bash
npm run dev     # Start local server at http://localhost:5173
npm test        # Run simulation and scale unit tests
npm run build   # Validate modules and emit self-contained dist/
```
