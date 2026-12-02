// main.js — race direction for Saffron Circuit GP: state machine
// (title → countdown → racing → results), keyboard and mouse input,
// lap and checkpoint bookkeeping, positions, and the frame loop.
// Geometry lives in track.js, driving in car.js, drawing in render.js.

import { CENTRELINE, SAMPLE_COUNT, CHECKPOINT_FRACTIONS, LAP_LENGTH, pointAhead } from './track.js';
import { makeCar, driveCar, rivalInput, resolveContacts, speedOf } from './car.js';
import { drawRace, formatTime } from './render.js';

const TOTAL_LAPS = 3;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const panels = {
  title: document.getElementById('panel-title'),
  results: document.getElementById('panel-results'),
  pause: document.getElementById('panel-pause'),
};
const CAR_NUMBERS = [7, 3, 11, 5, 9, 13];

const state = {
  phase: 'title', // title | countdown | racing | paused | finished
  time: 0,
  raceTime: 0,
  countdown: 0,
  lastCountShown: 99,
  totalLaps: TOTAL_LAPS,
  cars: [],
  player: null,
  position: 6,
  gapText: 'On the grid',
  message: '', messageUntil: 0,
  toast: '', toastUntil: 0,
  shotMode: false,
};

function buildGrid() {
  // Rivals take the front slots in roster order; the player starts last,
  // which is where the overtaking (and the fun) comes from.
  const order = [1, 2, 3, 4, 5, 0];
  state.cars = order.map((rosterIndex, slot) => {
    const car = makeCar(rosterIndex, slot);
    car.number = CAR_NUMBERS[rosterIndex];
    car.prevFrac = fracOf(car);
    car.lastSample = car.sample;
    car.crossedStart = false;
    return car;
  });
  state.player = state.cars.find((c) => c.isPlayer);
  state.raceTime = 0;
  updateStandings();
}

function fracOf(car) {
  return (((car.progress % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT) / SAMPLE_COUNT;
}

function say(message, seconds = 1.1) {
  state.message = message;
  state.messageUntil = state.time + seconds;
}
function toast(text, seconds = 2.2) {
  state.toast = text;
  state.toastUntil = state.time + seconds;
}

// ---- tiny synthesized sound: countdown beeps and a soft engine hum,
// generated live so the game ships no audio files. ----
let audio = null, engineOsc = null, engineGain = null, muted = false;
function ensureAudio() {
  if (audio || muted) return;
  try {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = audio.createOscillator();
    engineGain = audio.createGain();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    engineGain.gain.value = 0;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420;
    engineOsc.connect(filter).connect(engineGain).connect(audio.destination);
    engineOsc.start();
  } catch { audio = null; }
}
function beep(freq, seconds = 0.14, gain = 0.12) {
  if (!audio || muted) return;
  const osc = audio.createOscillator();
  const g = audio.createGain();
  osc.type = 'square'; osc.frequency.value = freq;
  g.gain.setValueAtTime(gain, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + seconds);
  osc.connect(g).connect(audio.destination);
  osc.start(); osc.stop(audio.currentTime + seconds);
}

// ---- input ----
const keys = new Set();
window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  keys.add(key);
  ensureAudio();
  if (key === 'p' || key === 'escape') togglePause();
  if (key === 'r') startRace();
  if (key === 'm') { muted = !muted; toast(muted ? 'Sound off' : 'Sound on'); }
  if (key === 'enter' && state.phase === 'title') startRace();
});
window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));

function playerInput() {
  const up = keys.has('w') || keys.has('arrowup');
  const down = keys.has('s') || keys.has('arrowdown');
  const left = keys.has('a') || keys.has('arrowleft');
  const right = keys.has('d') || keys.has('arrowright');
  return {
    throttle: up ? 1 : down ? -1 : 0,
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    handbrake: keys.has(' ') || keys.has('shift'),
  };
}

// ---- race flow ----
function showPanel(name) {
  for (const [key, el] of Object.entries(panels)) el.classList.toggle('hidden', key !== name);
}
function startRace() {
  ensureAudio();
  buildGrid();
  state.phase = 'countdown';
  state.countdown = 3.6;
  state.lastCountShown = 99;
  showPanel(null);
  toast('3 laps · checkpoints must be visited in order', 3);
}
function togglePause() {
  if (state.phase === 'racing' || state.phase === 'countdown') {
    state.phaseBeforePause = state.phase;
    state.phase = 'paused';
    showPanel('pause');
  } else if (state.phase === 'paused') {
    state.phase = state.phaseBeforePause ?? 'racing';
    showPanel(null);
  }
}
function finishRace() {
  state.phase = 'finished';
  beep(880, 0.35, 0.14);
  const standings = [...state.cars].sort(compareCars);
  const place = standings.indexOf(state.player) + 1;
  document.getElementById('results-title').textContent =
    place === 1 ? '🏆 You win the Saffron GP!' : `You finish P${place} of ${state.cars.length}`;
  const metresPerSample = (LAP_LENGTH / SAMPLE_COUNT) * 0.111; // world px to metres at speed-dial scale
  document.getElementById('results-list').innerHTML = standings.map((car, i) => {
    const detail = car.finishedAt != null
      ? formatTime(car.finishedAt)
      : `+${Math.round((state.player.progress - car.progress) * metresPerSample)} m`;
    return `<li class="${car.isPlayer ? 'me' : ''}"><span><span class="swatch" style="background:${car.colour}"></span>${i + 1}. ${car.name}</span><span>${detail}</span></li>`;
  }).join('');
  document.getElementById('results-summary').textContent =
    `Total ${formatTime(state.player.finishedAt)} · best lap ${formatTime(state.player.bestLap)} · ` +
    (place === 1 ? 'the saffron fields are yours.' : 'brake later into Lantern and try again.');
  showPanel('results');
}

// Finished cars rank by time; everyone else by road covered.
function compareCars(a, b) {
  if (a.finishedAt != null && b.finishedAt != null) return a.finishedAt - b.finishedAt;
  if (a.finishedAt != null) return -1;
  if (b.finishedAt != null) return 1;
  return b.progress - a.progress;
}
function updateStandings() {
  const standings = [...state.cars].sort(compareCars);
  state.position = standings.indexOf(state.player) + 1;
  if (state.position === 1) {
    state.gapText = 'Leading the race';
  } else {
    const ahead = standings[state.position - 2];
    const metres = Math.max(0, Math.round((ahead.progress - state.player.progress) * (LAP_LENGTH / SAMPLE_COUNT) * 0.111));
    state.gapText = `${metres} m behind ${ahead.name}`;
  }
}

// Lap bookkeeping: progress unwraps the centreline sample index, the
// three checkpoints must be crossed in order, and only then does the
// chequered line complete a lap.
function updateProgress(car) {
  const near = car.sample;
  let delta = near - car.lastSample;
  if (delta > SAMPLE_COUNT / 2) delta -= SAMPLE_COUNT;
  if (delta < -SAMPLE_COUNT / 2) delta += SAMPLE_COUNT;
  if (Math.abs(delta) < 120) car.progress += delta;
  car.lastSample = near;

  const frac = fracOf(car);
  const prev = car.prevFrac;
  if (car.checkpoints < CHECKPOINT_FRACTIONS.length) {
    const target = CHECKPOINT_FRACTIONS[car.checkpoints];
    if (prev < target && frac >= target && frac - prev < 0.1) {
      car.checkpoints++;
      if (car.isPlayer) { toast(`Checkpoint ${car.checkpoints}/3 ✓`); beep(660, 0.09, 0.07); }
    }
  }
  if (prev > 0.9 && frac < 0.1) { // crossed the start/finish line
    if (!car.crossedStart) {
      car.crossedStart = true;
      car.lapStart = state.raceTime;
      car.checkpoints = 0;
    } else if (car.checkpoints >= CHECKPOINT_FRACTIONS.length) {
      const lapTime = state.raceTime - car.lapStart;
      car.lastLap = lapTime;
      car.bestLap = car.bestLap == null ? lapTime : Math.min(car.bestLap, lapTime);
      car.lapStart = state.raceTime;
      car.checkpoints = 0;
      car.lap++;
      if (car.lap > TOTAL_LAPS && car.finishedAt == null) car.finishedAt = state.raceTime;
      if (car.isPlayer && car.finishedAt == null) {
        toast(car.lap === TOTAL_LAPS ? '🔔 Final lap!' : `Lap ${car.lap} — ${formatTime(lapTime)}`);
        beep(990, 0.16, 0.1);
      }
    } else {
      car.checkpoints = 0;
      if (car.isPlayer) toast('Lap not counted — a checkpoint was missed', 3);
    }
  }
  car.prevFrac = frac;
}

function step(dt) {
  state.time += dt;
  if (state.phase === 'countdown') {
    state.countdown -= dt;
    const shown = Math.ceil(state.countdown - 0.6);
    if (shown >= 1 && shown !== state.lastCountShown) {
      state.lastCountShown = shown;
      say(String(shown), 0.9);
      beep(440, 0.16, 0.12);
    }
    if (state.countdown <= 0.6) {
      state.phase = 'racing';
      say('GO!', 1.0);
      beep(880, 0.4, 0.15);
    }
    return;
  }
  if (state.phase !== 'racing') return;

  state.raceTime += dt;
  for (const car of state.cars) {
    const input = car.isPlayer
      ? playerInput()
      : rivalInput(car, state.cars, state.player.progress, state.time);
    driveCar(car, input, dt);
  }
  resolveContacts(state.cars);
  for (const car of state.cars) updateProgress(car);
  updateStandings();

  if (engineOsc && !muted) {
    engineOsc.frequency.value = 55 + speedOf(state.player) * 0.32;
    engineGain.gain.value = 0.028 + Math.min(0.05, speedOf(state.player) / 9000);
  } else if (engineGain) {
    engineGain.gain.value = 0;
  }

  if (state.player.finishedAt != null) finishRace();
}

// ---- screenshot staging (?shot=cover|start|mid|end) ----
// Deterministic real race states for the entry screenshots: cars placed
// on the road at racing speed with genuine lap, time and position data.
function placeCar(car, sampleIndex, lane, speed, lap) {
  const idx = ((sampleIndex % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT;
  const spot = pointAhead(idx, 0, lane);
  car.x = spot.x; car.y = spot.y;
  car.heading = Math.atan2(spot.sample.ty, spot.sample.tx);
  car.vx = spot.sample.tx * speed;
  car.vy = spot.sample.ty * speed;
  car.sample = idx;
  car.lastSample = idx;
  car.progress = (lap - 1) * SAMPLE_COUNT + (sampleIndex < 0 ? sampleIndex : idx);
  car.lap = lap;
  car.crossedStart = true;
  const frac = fracOf(car);
  car.prevFrac = frac;
  car.checkpoints = CHECKPOINT_FRACTIONS.filter((f) => frac >= f).length;
  car.offTrack = false;
  car.dust = 0;
}
function stageShot(kind) {
  state.shotMode = true;
  document.getElementById('toolbar').style.display = 'none';
  buildGrid();
  const [mira, tomas, ivy, pavel, june] = [1, 2, 3, 4, 5].map((i) =>
    state.cars.find((c) => c.name === ['Mira Vale', 'Tomas Rook', 'Ivy Chen', 'Pavel Osk', 'June Park'][i - 1]));
  if (kind === 'start') {
    state.phase = 'title';
    showPanel('title');
  } else if (kind === 'cover') {
    // Lap 2, charging down the home straight toward the chequered line
    // and gantry, two rivals ahead to catch, the rest in the mirrors.
    state.phase = 'racing';
    state.raceTime = 19.412;
    placeCar(mira, -18, 40, 470, 2);
    placeCar(tomas, -44, -38, 455, 2);
    placeCar(state.player, -78, 6, 485, 2);
    placeCar(ivy, -128, -44, 440, 2);
    placeCar(pavel, -172, 44, 425, 2);
    placeCar(june, -218, -20, 410, 2);
    state.player.lastLap = 12.408;
    state.player.bestLap = 12.106;
    toast('Checkpoint 3/3 ✓ — home straight', 99);
    showPanel(null);
  } else if (kind === 'mid') {
    // Mid-race through the Dipper esses, alongside a rival.
    state.phase = 'racing';
    state.raceTime = 21.75;
    const esses = Math.floor(SAMPLE_COUNT * 0.52);
    placeCar(mira, esses + 64, -30, 330, 2);
    placeCar(tomas, esses + 30, 42, 318, 2);
    placeCar(state.player, esses, -34, 342, 2);
    placeCar(ivy, esses - 40, 30, 322, 2);
    placeCar(pavel, esses - 96, -40, 308, 2);
    placeCar(june, esses - 150, 18, 296, 2);
    state.player.lastLap = 12.531;
    state.player.bestLap = 12.214;
    toast('Side by side through the Dipper esses', 99);
    showPanel(null);
  } else if (kind === 'end') {
    state.phase = 'racing';
    state.raceTime = 38.438;
    placeCar(mira, 60, 30, 300, 3);
    placeCar(state.player, 34, -10, 310, 3);
    placeCar(tomas, -30, 40, 430, 3);
    placeCar(ivy, -96, -38, 415, 3);
    placeCar(pavel, -168, 36, 400, 3);
    placeCar(june, -240, -24, 388, 3);
    mira.finishedAt = 37.902;
    state.player.finishedAt = 38.438;
    state.player.lap = 4;
    state.player.lastLap = 12.106;
    state.player.bestLap = 12.106;
    updateStandings();
    finishRace();
  }
  updateStandings();
  drawRace(ctx, state);
}

// ---- wiring and loop ----
document.getElementById('btn-race').addEventListener('click', startRace);
document.getElementById('btn-start').addEventListener('click', startRace);
document.getElementById('btn-restart').addEventListener('click', startRace);
document.getElementById('btn-again').addEventListener('click', startRace);
document.getElementById('btn-pause').addEventListener('click', togglePause);
document.getElementById('btn-resume').addEventListener('click', togglePause);
document.getElementById('btn-help').addEventListener('click', () => {
  if (state.phase === 'racing' || state.phase === 'countdown') togglePause();
  showPanel('title');
  if (state.phase !== 'paused') state.phase = 'title';
});

buildGrid();
for (const car of state.cars) car.lastSample = car.sample;
const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  stageShot(shot);
} else {
  showPanel('title');
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    // Fixed sub-steps keep contact and grip stable at any refresh rate.
    const steps = Math.max(1, Math.round(dt / (1 / 120)));
    for (let i = 0; i < steps; i++) step(dt / steps);
    drawRace(ctx, state);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
