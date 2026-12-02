// render.js — everything the player sees: the circuit from a following
// camera, the cars, and a heads-up display that stays off the road.
// All art is drawn with canvas shapes; there are no image assets.

import {
  CENTRELINE, SAMPLE_COUNT, TRACK_HALF_WIDTH, WORLD,
  SCENERY, SET_PIECES, CORNERS, pointAhead,
} from './track.js';
import { speedKmh, speedOf } from './car.js';

export const VIEW = { width: 1280, height: 800 };

export function formatTime(seconds) {
  if (seconds == null || !isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

// Camera centred a little ahead of the player, clamped to the world so
// the frame never shows the void beyond the fields.
export function cameraFor(player) {
  const look = 0.32;
  const cx = player.x + player.vx * look;
  const cy = player.y + player.vy * look;
  return {
    x: Math.max(VIEW.width / 2, Math.min(WORLD.width - VIEW.width / 2, cx)),
    y: Math.max(VIEW.height / 2, Math.min(WORLD.height - VIEW.height / 2, cy)),
  };
}

function traceCentreline(ctx, cam, width, style, dash = null, offset = 0) {
  ctx.beginPath();
  for (let i = 0; i <= SAMPLE_COUNT; i += 2) {
    const p = CENTRELINE[i % SAMPLE_COUNT];
    const x = p.x + p.nx * offset - cam.x + VIEW.width / 2;
    const y = p.y + p.ny * offset - cam.y + VIEW.height / 2;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineJoin = 'round';
  ctx.setLineDash(dash ?? []);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawFields(ctx, cam) {
  // Mown stripes and saffron beds under everything.
  ctx.fillStyle = '#477f31';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const stripe = 160;
  const startX = Math.floor((cam.x - VIEW.width / 2) / stripe) * stripe;
  for (let wx = startX; wx < cam.x + VIEW.width / 2 + stripe; wx += stripe) {
    if (((wx / stripe) % 2 + 2) % 2 === 0) continue;
    ctx.fillStyle = 'rgba(255,255,240,0.055)';
    ctx.fillRect(wx - cam.x + VIEW.width / 2, 0, stripe, VIEW.height);
  }
  for (const item of SCENERY) {
    const x = item.x - cam.x + VIEW.width / 2;
    const y = item.y - cam.y + VIEW.height / 2;
    if (x < -70 || y < -70 || x > VIEW.width + 70 || y > VIEW.height + 70) continue;
    if (item.kind === 'bed') {
      ctx.fillStyle = item.shade > 0.5 ? 'rgba(150,90,200,0.5)' : 'rgba(242,168,29,0.45)';
      ctx.beginPath();
      ctx.ellipse(x, y, item.size * 1.5, item.size * 0.8, item.shade * 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === 'rock') {
      ctx.fillStyle = '#8d8d84';
      ctx.beginPath();
      ctx.ellipse(x, y, item.size * 0.5, item.size * 0.36, item.shade * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawSetPieces(ctx, cam) {
  for (const piece of SET_PIECES) {
    const x = piece.x - cam.x + VIEW.width / 2;
    const y = piece.y - cam.y + VIEW.height / 2;
    if (piece.kind === 'pond') {
      ctx.fillStyle = '#2e6da4';
      ctx.beginPath(); ctx.ellipse(x, y, piece.rx, piece.ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.ellipse(x - piece.rx * 0.3, y - piece.ry * 0.35, piece.rx * 0.45, piece.ry * 0.3, -0.4, 0, Math.PI * 2); ctx.fill();
    } else if (piece.kind === 'grandstand') {
      ctx.fillStyle = '#5d4037';
      ctx.fillRect(x - piece.w / 2, y - piece.h / 2, piece.w, piece.h);
      const crowd = ['#e74c3c', '#f1c40f', '#3498db', '#ecf0f1', '#e67e22'];
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 44; c++) {
          ctx.fillStyle = crowd[(r * 7 + c * 3) % crowd.length];
          ctx.fillRect(x - piece.w / 2 + 8 + c * 10, y - piece.h / 2 + 8 + r * 15, 6, 8);
        }
      }
      ctx.fillStyle = '#263238';
      ctx.fillRect(x - piece.w / 2 - 6, y - piece.h / 2 - 14, piece.w + 12, 12);
    } else if (piece.kind === 'tent') {
      ctx.fillStyle = piece.colour;
      ctx.beginPath();
      ctx.moveTo(x - 34, y + 22); ctx.lineTo(x, y - 30); ctx.lineTo(x + 34, y + 22);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.moveTo(x - 12, y + 22); ctx.lineTo(x, y - 30); ctx.lineTo(x + 12, y + 22);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawTrack(ctx, cam) {
  // Run-off apron, red-white kerbs, asphalt, edge lines, centre dashes.
  traceCentreline(ctx, cam, TRACK_HALF_WIDTH * 2 + 44, '#9a8f7a');
  traceCentreline(ctx, cam, TRACK_HALF_WIDTH * 2 + 16, '#c0392b');
  traceCentreline(ctx, cam, TRACK_HALF_WIDTH * 2 + 16, '#f5f0e6', [46, 46]);
  traceCentreline(ctx, cam, TRACK_HALF_WIDTH * 2, '#3c4043');
  traceCentreline(ctx, cam, TRACK_HALF_WIDTH * 2 - 26, '#43484c');
  traceCentreline(ctx, cam, 5, 'rgba(255,255,255,0.85)', null, TRACK_HALF_WIDTH - 7);
  traceCentreline(ctx, cam, 5, 'rgba(255,255,255,0.85)', null, -TRACK_HALF_WIDTH + 7);
  traceCentreline(ctx, cam, 5, 'rgba(255,217,104,0.55)', [34, 40]);

  // Grid slots behind the line.
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (let slot = 0; slot < 6; slot++) {
    const back = 16 + Math.floor(slot / 2) * 10;
    const lane = slot % 2 === 0 ? 42 : -42;
    const spot = pointAhead(0, -back, lane);
    const x = spot.x - cam.x + VIEW.width / 2;
    const y = spot.y - cam.y + VIEW.height / 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(spot.sample.ty, spot.sample.tx));
    ctx.fillRect(-26, -16, 4, 32);
    ctx.fillRect(22, -16, 4, 32);
    ctx.restore();
  }

  // The start/finish line: a chequered band across the full width of the
  // road, with a gantry banner over it. This is the line that counts.
  const line = CENTRELINE[0];
  const lx = line.x - cam.x + VIEW.width / 2;
  const ly = line.y - cam.y + VIEW.height / 2;
  ctx.save();
  ctx.translate(lx, ly);
  ctx.rotate(Math.atan2(line.ty, line.tx));
  const rows = 8, cell = (TRACK_HALF_WIDTH * 2) / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < 2; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
      ctx.fillRect(-cell / 1.4 + c * (cell / 1.4), -TRACK_HALF_WIDTH + r * cell, cell / 1.4, cell);
    }
  }
  ctx.restore();
  // Gantry posts + banner.
  const gx1 = line.x + line.nx * (TRACK_HALF_WIDTH + 26) - cam.x + VIEW.width / 2;
  const gy1 = line.y + line.ny * (TRACK_HALF_WIDTH + 26) - cam.y + VIEW.height / 2;
  const gx2 = line.x - line.nx * (TRACK_HALF_WIDTH + 26) - cam.x + VIEW.width / 2;
  const gy2 = line.y - line.ny * (TRACK_HALF_WIDTH + 26) - cam.y + VIEW.height / 2;
  ctx.strokeStyle = '#263238'; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(gx1, gy1); ctx.lineTo(gx2, gy2); ctx.stroke();
  ctx.save();
  ctx.translate((gx1 + gx2) / 2 + line.tx * 64, (gy1 + gy2) / 2 + line.ty * 64);
  ctx.rotate(Math.atan2(gy2 - gy1, gx2 - gx1));
  ctx.fillStyle = '#f2a81d';
  ctx.fillRect(-118, -17, 236, 34);
  ctx.fillStyle = '#241a05';
  ctx.font = '800 19px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('SAFFRON CIRCUIT', 0, 1);
  ctx.restore();

  // Corner name boards, small and off the racing surface.
  ctx.font = '700 15px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  for (const corner of CORNERS) {
    const x = corner.x - cam.x + VIEW.width / 2;
    const y = corner.y - cam.y + VIEW.height / 2 - TRACK_HALF_WIDTH - 34;
    if (x < -80 || y < -30 || x > VIEW.width + 80 || y > VIEW.height + 30) continue;
    const w = ctx.measureText(corner.name).width + 18;
    ctx.fillStyle = 'rgba(24,18,6,0.72)';
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - 13, w, 26, 7); ctx.fill();
    ctx.fillStyle = '#ffd968';
    ctx.fillText(corner.name, x, y + 1);
  }
}

function drawTrees(ctx, cam) {
  for (const item of SCENERY) {
    if (item.kind !== 'tree') continue;
    const x = item.x - cam.x + VIEW.width / 2;
    const y = item.y - cam.y + VIEW.height / 2;
    if (x < -60 || y < -60 || x > VIEW.width + 60 || y > VIEW.height + 60) continue;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(x + 7, y + 9, item.size, item.size * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = item.shade > 0.5 ? '#2d5a27' : '#356b2c';
    ctx.beginPath(); ctx.arc(x, y, item.size, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = item.shade > 0.5 ? '#3c7434' : '#47853a';
    ctx.beginPath(); ctx.arc(x - item.size * 0.3, y - item.size * 0.3, item.size * 0.62, 0, Math.PI * 2); ctx.fill();
  }
}

// One car, nose toward +x in local space: body, canopy, wing, wheels,
// racing stripe and number roundel, so rivals read apart at a glance.
export function drawCar(ctx, car, cam, time) {
  const x = car.x - cam.x + VIEW.width / 2;
  const y = car.y - cam.y + VIEW.height / 2;
  if (car.dust > 0.05) {
    ctx.fillStyle = `rgba(190,160,110,${0.35 * car.dust})`;
    for (let i = 0; i < 5; i++) {
      const back = 26 + i * 13;
      ctx.beginPath();
      ctx.arc(x - Math.cos(car.heading) * back + Math.sin(time * 9 + i) * 6,
              y - Math.sin(car.heading) * back + Math.cos(time * 8 + i) * 6,
              9 + i * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(car.heading);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(3, 6, 30, 15, 0, 0, Math.PI * 2); ctx.fill();
  // Wheels.
  ctx.fillStyle = '#16181a';
  for (const [wx, wy] of [[17, -14], [17, 14], [-17, -14], [-17, 14]]) {
    ctx.beginPath(); ctx.roundRect(wx - 8, wy - 5, 16, 10, 3); ctx.fill();
  }
  // Body with a tapered nose.
  ctx.fillStyle = car.colour;
  ctx.beginPath();
  ctx.moveTo(30, 0); ctx.lineTo(16, -11); ctx.lineTo(-8, -13);
  ctx.lineTo(-26, -11); ctx.lineTo(-28, 0); ctx.lineTo(-26, 11);
  ctx.lineTo(-8, 13); ctx.lineTo(16, 11);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2; ctx.stroke();
  // Stripe, canopy, wing.
  ctx.fillStyle = car.accent;
  ctx.fillRect(-26, -3.5, 52, 7);
  ctx.fillStyle = '#1b2a38';
  ctx.beginPath(); ctx.ellipse(0, 0, 13, 8.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.ellipse(4, -3, 6, 3.4, -0.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = car.accent;
  ctx.fillRect(-31, -16, 7, 32);
  // Number roundel.
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(17, 0, 6.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#222';
  ctx.font = '800 9px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), 17, 0.5);
  ctx.restore();

  if (car.isPlayer) {
    // A small bobbing marker so the player never loses their own car.
    const bob = Math.sin(time * 5) * 3;
    ctx.fillStyle = '#ffd968';
    ctx.strokeStyle = '#7a4d05'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y - 34 + bob);
    ctx.lineTo(x - 9, y - 48 + bob);
    ctx.lineTo(x + 9, y - 48 + bob);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
}

function hudBox(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(18,14,4,0.78)';
  ctx.strokeStyle = 'rgba(242,168,29,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
}

function drawMinimap(ctx, state) {
  const w = 252, h = 162, x = 16, y = VIEW.height - h - 16;
  hudBox(ctx, x, y, w, h);
  const sx = (wx) => x + 10 + (wx / WORLD.width) * (w - 20);
  const sy = (wy) => y + 10 + (wy / WORLD.height) * (h - 20);
  ctx.beginPath();
  for (let i = 0; i <= SAMPLE_COUNT; i += 4) {
    const p = CENTRELINE[i % SAMPLE_COUNT];
    if (i === 0) ctx.moveTo(sx(p.x), sy(p.y)); else ctx.lineTo(sx(p.x), sy(p.y));
  }
  ctx.closePath();
  ctx.strokeStyle = '#e8e3d8'; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.stroke();
  // Start line tick on the map.
  const s0 = CENTRELINE[0];
  ctx.strokeStyle = '#f2a81d'; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(sx(s0.x + s0.nx * 90), sy(s0.y + s0.ny * 90));
  ctx.lineTo(sx(s0.x - s0.nx * 90), sy(s0.y - s0.ny * 90));
  ctx.stroke();
  for (const car of state.cars) {
    ctx.fillStyle = car.colour;
    ctx.strokeStyle = car.isPlayer ? '#fff' : 'rgba(0,0,0,0.6)';
    ctx.lineWidth = car.isPlayer ? 2.5 : 1.2;
    ctx.beginPath();
    ctx.arc(sx(car.x), sy(car.y), car.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  ctx.fillStyle = '#ffd968';
  ctx.font = '800 12px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText('SAFFRON CIRCUIT', x + 12, y + 20);
}

// The full frame: world, then HUD. `state` is the race object from main.js.
export function drawRace(ctx, state) {
  const cam = cameraFor(state.player);
  drawFields(ctx, cam);
  drawSetPieces(ctx, cam);
  drawTrack(ctx, cam);
  const sorted = [...state.cars].sort((a, b) => a.y - b.y);
  for (const car of sorted) drawCar(ctx, car, cam, state.time);
  drawTrees(ctx, cam);

  // Speed streaks at the frame edges when the car is truly moving.
  const kmh = speedKmh(state.player);
  if (kmh > 165 && state.phase === 'racing') {
    ctx.strokeStyle = `rgba(255,255,255,${Math.min(0.4, (kmh - 165) / 260)})`;
    ctx.lineWidth = 3;
    for (let i = 0; i < 10; i++) {
      const yy = ((i * 173 + state.time * 900) % VIEW.height);
      ctx.beginPath();
      ctx.moveTo(i % 2 ? 0 : VIEW.width, yy);
      ctx.lineTo(i % 2 ? 70 : VIEW.width - 70, yy + 26);
      ctx.stroke();
    }
  }

  // Top-left: lap, race clock, last and best lap.
  hudBox(ctx, 16, 16, 300, 118);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffd968';
  ctx.font = '800 34px "Trebuchet MS", sans-serif';
  ctx.fillText(`LAP ${Math.min(state.player.lap, state.totalLaps)}/${state.totalLaps}`, 32, 56);
  ctx.fillStyle = '#fdf6e3';
  ctx.font = '700 20px "Trebuchet MS", sans-serif';
  ctx.fillText(`Time  ${formatTime(state.raceTime)}`, 32, 86);
  ctx.font = '600 16px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#e8dcc0';
  ctx.fillText(`Last ${formatTime(state.player.lastLap)}   Best ${formatTime(state.player.bestLap)}`, 32, 112);

  // Top-centre: position and the live gap to the car ahead.
  hudBox(ctx, VIEW.width / 2 - 130, 16, 260, 74);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd968';
  ctx.font = '800 36px "Trebuchet MS", sans-serif';
  ctx.fillText(`P${state.position} / ${state.cars.length}`, VIEW.width / 2, 58);
  ctx.fillStyle = '#fdf6e3';
  ctx.font = '600 15px "Trebuchet MS", sans-serif';
  ctx.fillText(state.gapText, VIEW.width / 2, 80);

  // Bottom-right: the speed readout, big enough to read at a glance.
  hudBox(ctx, VIEW.width - 276, VIEW.height - 150, 260, 134);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fdf6e3';
  ctx.font = '800 64px "Trebuchet MS", sans-serif';
  ctx.fillText(String(kmh), VIEW.width - 104, VIEW.height - 62);
  ctx.fillStyle = '#ffd968';
  ctx.font = '800 22px "Trebuchet MS", sans-serif';
  ctx.fillText('km/h', VIEW.width - 36, VIEW.height - 62);
  // Rev bar.
  const rev = Math.min(1, speedOf(state.player) / 625);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.roundRect(VIEW.width - 252, VIEW.height - 46, 212, 13, 7); ctx.fill();
  ctx.fillStyle = rev > 0.88 ? '#e74c3c' : '#f2a81d';
  ctx.beginPath(); ctx.roundRect(VIEW.width - 252, VIEW.height - 46, 212 * rev, 13, 7); ctx.fill();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e8dcc0';
  ctx.font = '600 14px "Trebuchet MS", sans-serif';
  const status = state.player.drifting ? 'DRIFTING!' : state.player.offTrack ? 'ON THE GRASS — SLOW' : 'W/↑ drive · Space drift';
  ctx.fillText(status, VIEW.width - 252, VIEW.height - 130);

  drawMinimap(ctx, state);

  // Centre message: countdown numbers, GO, checkpoint and lap calls.
  if (state.message && state.time < state.messageUntil) {
    ctx.textAlign = 'center';
    ctx.font = '900 92px "Trebuchet MS", sans-serif';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(24,18,6,0.85)';
    ctx.strokeText(state.message, VIEW.width / 2, 300);
    ctx.fillStyle = state.message === 'GO!' ? '#7ee787' : '#ffd968';
    ctx.fillText(state.message, VIEW.width / 2, 300);
  }
  if (state.toast && state.time < state.toastUntil) {
    ctx.textAlign = 'center';
    ctx.font = '800 26px "Trebuchet MS", sans-serif';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(24,18,6,0.85)';
    ctx.strokeText(state.toast, VIEW.width / 2, 150);
    ctx.fillStyle = '#fdf6e3';
    ctx.fillText(state.toast, VIEW.width / 2, 150);
  }
}
