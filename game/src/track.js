// track.js — the Saffron Circuit itself: one closed centreline through the
// fields, sampled from hand-placed control points. Everything else (lap
// counting, AI speed, off-track checks, the minimap) reads this geometry,
// so the shape a player sees is exactly the shape the rules use.

// Control points of the lap, in world pixels, driven counter-clockwise
// from the home straight at the bottom. The corners have names because a
// track you can talk about is a track you can learn.
export const CORNERS = [
  { name: 'Home Straight', x: 1050, y: 1290 },
  { name: 'Turn 1 · Lantern', x: 1960, y: 1180 },
  { name: 'East Rise', x: 2140, y: 760 },
  { name: 'The Hairpin', x: 1830, y: 470 },
  { name: 'Dipper Esses', x: 1400, y: 640 },
  { name: 'North Sweep', x: 960, y: 330 },
  { name: 'West Dip', x: 420, y: 430 },
  { name: 'Final Bend', x: 330, y: 950 },
];

export const TRACK_HALF_WIDTH = 96; // asphalt half-width in world pixels
export const WORLD = { width: 2520, height: 1620 };

// Catmull-Rom through the control points, closed loop, `per` samples each.
function sampleCentreline(per = 90) {
  const pts = CORNERS;
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[(i + pts.length - 1) % pts.length];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const p3 = pts[(i + 2) % pts.length];
    for (let j = 0; j < per; j++) {
      const t = j / per, t2 = t * t, t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  return out;
}

// The sampled centreline with tangent, normal, arc length and a target
// speed per sample (from curvature) that the AI brakes to.
export const CENTRELINE = (() => {
  const raw = sampleCentreline();
  const n = raw.length;
  let length = 0;
  const pts = raw.map((p, i) => {
    const prev = raw[(i + n - 1) % n];
    const next = raw[(i + 1) % n];
    const dx = next.x - prev.x, dy = next.y - prev.y;
    const m = Math.hypot(dx, dy) || 1;
    length += Math.hypot(p.x - prev.x, p.y - prev.y);
    return {
      x: p.x, y: p.y,
      tx: dx / m, ty: dy / m,          // unit tangent, direction of travel
      nx: -dy / m, ny: dx / m,         // unit normal, pointing left of travel
      s: length,                       // arc length from sample 0
      curve: 0, targetSpeed: 0,
    };
  });
  // Curvature from the heading change across a short window.
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 6) % n], b = pts[(i + 6) % n];
    const cross = a.tx * b.ty - a.ty * b.tx;
    const dot = a.tx * b.tx + a.ty * b.ty;
    pts[i].curve = Math.atan2(cross, dot); // signed, radians over the window
  }
  // Target speed: slow where the road bends, fast where it does not, then
  // smoothed backwards so braking starts before the corner, not in it.
  for (const p of pts) {
    const bend = Math.abs(p.curve);
    p.targetSpeed = Math.max(210, Math.min(600, 640 - bend * 1150));
  }
  for (let pass = 0; pass < 3; pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const here = pts[i], ahead = pts[(i + 14) % n];
      here.targetSpeed = Math.min(here.targetSpeed, ahead.targetSpeed + 55);
    }
  }
  return pts;
})();

export const LAP_LENGTH = CENTRELINE[CENTRELINE.length - 1].s;
export const SAMPLE_COUNT = CENTRELINE.length;

// The start/finish line sits at sample 0 on the home straight; checkpoints
// at a quarter, a half and three quarters of the lap must be visited in
// order before a crossing counts, so cutting across the infield never
// manufactures a lap.
export const CHECKPOINT_FRACTIONS = [0.25, 0.5, 0.75];

// Nearest centreline sample to a world point. A windowed search around the
// car's last sample keeps it cheap and stops a car near two parallel
// straights from snapping to the wrong one.
export function nearestSample(x, y, hint = -1) {
  const n = SAMPLE_COUNT;
  let best = 0, bestD = Infinity;
  const scan = (i) => {
    const p = CENTRELINE[((i % n) + n) % n];
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bestD) { bestD = d; best = ((i % n) + n) % n; }
  };
  if (hint >= 0) {
    for (let k = -70; k <= 70; k++) scan(hint + k);
  } else {
    for (let i = 0; i < n; i += 4) scan(i);
    for (let k = -4; k <= 4; k++) scan(best + k);
  }
  return { index: best, distance: Math.sqrt(bestD) };
}

// A point on the centreline `ahead` samples past `index`, shifted sideways
// by `lane` pixels (positive = left of travel). AI steering aims here.
export function pointAhead(index, ahead, lane = 0) {
  const p = CENTRELINE[(((index + ahead) % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT];
  return { x: p.x + p.nx * lane, y: p.y + p.ny * lane, sample: p };
}

// Signed sideways offset of a point from the centreline sample nearest it:
// positive on the left of travel. |offset| > TRACK_HALF_WIDTH means grass.
export function lateralOffset(x, y, index) {
  const p = CENTRELINE[index];
  return (x - p.x) * p.nx + (y - p.y) * p.ny;
}

// Deterministic scenery: trees, saffron beds, tents and the grandstand,
// placed once from a seeded generator and kept off the asphalt.
export const SCENERY = (() => {
  let seed = 20261203;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const items = [];
  for (let i = 0; i < 900 && items.length < 240; i++) {
    const x = 60 + rand() * (WORLD.width - 120);
    const y = 60 + rand() * (WORLD.height - 120);
    if (nearestSample(x, y).distance < TRACK_HALF_WIDTH + 46) continue;
    if (((x - 1180) / 235) ** 2 + ((y - 930) / 135) ** 2 < 1) continue; // infield pond
    if (((x - 760) / 155) ** 2 + ((y - 700) / 99) ** 2 < 1) continue;
    const r = rand();
    items.push({
      kind: r < 0.62 ? 'tree' : r < 0.86 ? 'bed' : 'rock',
      x, y, size: 11 + rand() * 21, shade: rand(),
    });
  }
  return items;
})();

// Fixed set pieces near the start: grandstand, pit tents, timing gantry
// posts and the infield pond, positioned by hand so the home straight
// reads as a start/finish area from any screenshot.
export const SET_PIECES = [
  { kind: 'grandstand', x: 1050, y: 1452, w: 460, h: 74 },
  { kind: 'tent', x: 620, y: 1440, colour: '#c0392b' },
  { kind: 'tent', x: 720, y: 1452, colour: '#2471a3' },
  { kind: 'tent', x: 1480, y: 1440, colour: '#7d3c98' },
  { kind: 'pond', x: 1180, y: 930, rx: 210, ry: 110 },
  { kind: 'pond', x: 760, y: 700, rx: 130, ry: 74 },
];
