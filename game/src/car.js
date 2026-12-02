// car.js — one arcade car model shared by the player and the five rivals.
// Velocity is a vector, grip bleeds the sideways part away, and the
// handbrake turns that grip off: that single rule is what makes drifting,
// grass and contact all feel like the same physical world.

import {
  CENTRELINE, SAMPLE_COUNT, TRACK_HALF_WIDTH,
  nearestSample, pointAhead, lateralOffset,
} from './track.js';

export const ROSTER = [
  { name: 'You', colour: '#f39c12', accent: '#7a4d05', skill: 1 },
  { name: 'Mira Vale', colour: '#c0392b', accent: '#641e16', skill: 0.985 },
  { name: 'Tomas Rook', colour: '#2471a3', accent: '#123a56', skill: 0.97 },
  { name: 'Ivy Chen', colour: '#229954', accent: '#0e4d2a', skill: 0.958 },
  { name: 'Pavel Osk', colour: '#7d3c98', accent: '#3d1c4e', skill: 0.945 },
  { name: 'June Park', colour: '#e8e3d8', accent: '#8a7f63', skill: 0.93 },
];

const ENGINE = 430;        // px/s^2 along the nose
const BRAKE = 640;
const REVERSE_MAX = 150;
const TOP_SPEED = 625;     // px/s on asphalt, about 250 km/h on the dial
const GRASS_TOP = 235;
const DRAG = 0.32;
const GRASS_DRAG = 1.5;

// A car placed on the grid: staggered pairs behind the start line,
// pole position ahead-left, the player starting last for a race to run.
export function makeCar(rosterIndex, gridSlot) {
  const back = 16 + Math.floor(gridSlot / 2) * 10;
  const lane = gridSlot % 2 === 0 ? 42 : -42;
  const spot = pointAhead(0, -back, lane);
  const info = ROSTER[rosterIndex];
  return {
    ...info,
    isPlayer: rosterIndex === 0,
    x: spot.x, y: spot.y,
    vx: 0, vy: 0,
    heading: Math.atan2(spot.sample.ty, spot.sample.tx),
    sample: ((SAMPLE_COUNT - back) % SAMPLE_COUNT),
    progress: -back,          // unwrapped centreline samples from the line
    lap: 1, checkpoints: 0,   // checkpoints visited this lap, in order
    lapStart: 0, lastLap: null, bestLap: null,
    finishedAt: null,
    lane: lane * 0.7,
    wobble: rosterIndex * 1.7, // per-driver line variation phase
    offTrack: false, drifting: false, dust: 0,
  };
}

export function speedOf(car) { return Math.hypot(car.vx, car.vy); }
export function speedKmh(car) { return Math.round(speedOf(car) * 0.4); }

// Forward speed along the nose (negative in reverse).
function forwardSpeed(car) {
  return car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
}

// Advance one car by dt under a control input
// { throttle: -1..1, steer: -1..1, handbrake: bool }.
export function driveCar(car, input, dt) {
  const fx = Math.cos(car.heading), fy = Math.sin(car.heading);
  const fwd = forwardSpeed(car);

  // Steering authority grows with speed, then eases off at the top end so
  // the fast sweep stays a commitment rather than a twitch.
  const authority = Math.min(1, Math.abs(fwd) / 130) * (1 - Math.min(0.35, Math.abs(fwd) / 2600));
  const turnRate = 2.55 * authority * (input.handbrake ? 1.35 : 1);
  car.heading += input.steer * turnRate * dt * (fwd < -5 ? -1 : 1);

  const near = nearestSample(car.x, car.y, car.sample);
  car.sample = near.index;
  car.offTrack = Math.abs(lateralOffset(car.x, car.y, near.index)) > TRACK_HALF_WIDTH - 6;

  // Engine and brake along the (new) nose.
  const nfx = Math.cos(car.heading), nfy = Math.sin(car.heading);
  if (input.throttle > 0) {
    const headroom = Math.max(0, 1 - fwd / (car.offTrack ? GRASS_TOP : TOP_SPEED));
    car.vx += nfx * ENGINE * input.throttle * (0.35 + 0.65 * headroom) * dt;
    car.vy += nfy * ENGINE * input.throttle * (0.35 + 0.65 * headroom) * dt;
  } else if (input.throttle < 0) {
    if (fwd > 12) { // braking
      car.vx -= nfx * BRAKE * dt;
      car.vy -= nfy * BRAKE * dt;
    } else if (fwd > -REVERSE_MAX) { // reversing away from a mistake
      car.vx -= nfx * ENGINE * 0.55 * dt;
      car.vy -= nfy * ENGINE * 0.55 * dt;
    }
  }

  // Grip: split velocity into forward and sideways; sideways decays fast
  // on asphalt, slowly while the handbrake is held (a drift), and the
  // whole car drags hard on grass.
  const along = car.vx * nfx + car.vy * nfy;
  let sideX = car.vx - nfx * along;
  let sideY = car.vy - nfy * along;
  const grip = input.handbrake ? 1.6 : car.offTrack ? 4.5 : 9.5;
  const keep = Math.exp(-grip * dt);
  sideX *= keep; sideY *= keep;
  car.drifting = Math.hypot(sideX, sideY) > 85 && speedOf(car) > 180;
  const dragKeep = Math.exp(-(car.offTrack ? GRASS_DRAG : DRAG) * dt);
  car.vx = (nfx * along + sideX) * dragKeep;
  car.vy = (nfy * along + sideY) * dragKeep;
  if (input.handbrake && fwd > 0) { // handbrake also scrubs speed
    car.vx *= Math.exp(-0.9 * dt);
    car.vy *= Math.exp(-0.9 * dt);
  }

  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.dust = car.offTrack && speedOf(car) > 90 ? Math.min(1, car.dust + dt * 4) : Math.max(0, car.dust - dt * 3);
  void fx; void fy;
}

// Rival driving: aim at a point up the road in a personal lane, brake to
// the curvature target speed, and lift a little when a car is right ahead
// so the field races instead of stacking. Mild rubber-banding keeps the
// pack in sight without ever teleporting anyone.
export function rivalInput(car, rivals, playerProgress, time) {
  const look = 16 + Math.floor(speedOf(car) / 22);
  const sway = Math.sin(time * 0.35 + car.wobble) * 26;
  const aim = pointAhead(car.sample, look, car.lane + sway);
  const wanted = Math.atan2(aim.y - car.y, aim.x - car.x);
  let diff = wanted - car.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  let target = CENTRELINE[(car.sample + 26) % SAMPLE_COUNT].targetSpeed * car.skill;
  const gap = playerProgress - car.progress;
  if (gap > 120) target *= 1.06;        // falling behind: find a little pace
  else if (gap < -200) target *= 0.94;  // running away: ease off a touch

  for (const other of rivals) {
    if (other === car) continue;
    const dx = other.x - car.x, dy = other.y - car.y;
    const ahead = dx * Math.cos(car.heading) + dy * Math.sin(car.heading);
    const side = Math.abs(-dx * Math.sin(car.heading) + dy * Math.cos(car.heading));
    if (ahead > 0 && ahead < 78 && side < 30) target = Math.min(target, speedOf(other) + 26);
  }

  const fwd = forwardSpeed(car);
  return {
    steer: Math.max(-1, Math.min(1, diff * 2.4)),
    throttle: fwd < target ? 1 : fwd > target + 55 ? -1 : 0,
    handbrake: false,
  };
}

// Soft body contact: overlapping cars push apart and trade a little speed,
// so a nudge costs both drivers something and nobody passes through.
export function resolveContacts(cars) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = 40;
      if (d === 0 || d >= min) continue;
      const push = (min - d) / 2;
      const ux = dx / d, uy = dy / d;
      a.x -= ux * push; a.y -= uy * push;
      b.x += ux * push; b.y += uy * push;
      const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
      if (rel < 0) {
        const impulse = -rel * 0.42;
        a.vx -= ux * impulse; a.vy -= uy * impulse;
        b.vx += ux * impulse; b.vy += uy * impulse;
      }
    }
  }
}
