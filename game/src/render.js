// Skylark Courier — the renderer: sky, valley, aircraft, instruments and
// screens, all drawn on one 2D canvas. The world is drawn in a chase view:
// the camera sits behind the plane, the ground falls away to a horizon that
// rises and falls with pitch, and the whole scene rolls with bank. The
// aircraft, the HUD and the instrument panel are drawn unrolled on top, so
// they always read clearly.

import { MISSIONS, RUNWAY, RIVER_POINTS, ROADS } from './config.js';
import { makeCamera, projectPoint, ribbonPoints, TAU } from './world.js';
import { currentObjective, objectiveBearing, objectiveDistance, objectiveLabel, readBestScore } from './missions.js';

const W = 1280;
const H = 720;
const MONO = "'ui-monospace', Menlo, Consolas, monospace";
const SANS = "system-ui, -apple-system, 'Segoe UI', sans-serif";

function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

function lerpColor(c1, c2, t) {
  const a = parseInt(c1.slice(1), 16);
  const b = parseInt(c2.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t);
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t);
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
  return `rgb(${r},${g},${bl})`;
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

// Project a flat quad (world corners at one altitude) and fill it. Skips
// quads with any corner behind the camera.
function groundQuad(ctx, corners, alt, cam, fill) {
  const pts = [];
  for (const [x, z] of corners) {
    const p = projectPoint(x, z, alt, cam);
    if (!p) return;
    pts.push(p);
  }
  poly(ctx, pts, fill);
}

function skyColors(dusk) {
  return dusk
    ? { top: '#2e2350', mid: '#7a4a6b', horizon: '#ff9a5c', sun: '#ffb347', haze: '#e8a37e' }
    : { top: '#4f9ede', mid: '#8ec6ee', horizon: '#d6ecf7', sun: '#fff3b0', haze: '#cfe4f2' };
}

function drawSky(ctx, cam, world, dusk, time) {
  const c = skyColors(dusk);
  const horizonY = cam.horizonY;
  const grad = ctx.createLinearGradient(0, 0, 0, Math.max(horizonY, 1));
  grad.addColorStop(0, c.top);
  grad.addColorStop(0.6, c.mid);
  grad.addColorStop(1, c.horizon);
  ctx.fillStyle = grad;
  ctx.fillRect(-W, -H, 3 * W, Math.max(horizonY, 1) + H);

  // Sun, at a fixed bearing so it stays put as the plane turns.
  const sunBearing = dusk ? 2.5 : 0.9;
  const sunElev = dusk ? 0.05 : 0.42;
  const rel = wrapAngle(sunBearing - cam.heading);
  if (Math.abs(rel) < 1.4) {
    const sx = cam.cx + Math.tan(rel) * cam.focal;
    const sy = horizonY - Math.tan(sunElev) * cam.focal;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 120);
    glow.addColorStop(0, c.sun);
    glow.addColorStop(0.25, dusk ? 'rgba(255,140,80,0.55)' : 'rgba(255,240,170,0.6)');
    glow.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 130, sy - 130, 260, 260);
    ctx.fillStyle = c.sun;
    ctx.beginPath();
    ctx.arc(sx, sy, dusk ? 26 : 20, 0, TAU);
    ctx.fill();
  }

  // Clouds drift slowly with the wind.
  ctx.fillStyle = dusk ? 'rgba(255,190,160,0.75)' : 'rgba(255,255,255,0.85)';
  for (const cloud of world.clouds) {
    const bearing = cloud.bearing + time * cloud.speed * 0.05;
    const r = wrapAngle(bearing - cam.heading);
    if (Math.abs(r) > 1.3) continue;
    const cx = cam.cx + Math.tan(r) * cam.focal;
    const cy = horizonY - Math.tan(cloud.elev) * cam.focal;
    const s = cloud.size;
    ctx.beginPath();
    ctx.ellipse(cx, cy, s, s * 0.32, 0, 0, TAU);
    ctx.ellipse(cx - s * 0.5, cy + s * 0.08, s * 0.6, s * 0.24, 0, 0, TAU);
    ctx.ellipse(cx + s * 0.5, cy + s * 0.06, s * 0.55, s * 0.22, 0, 0, TAU);
    ctx.fill();
  }

  // Distant peaks on the horizon, hazed with distance.
  for (const peak of world.peaks) {
    const r = wrapAngle(peak.bearing - cam.heading);
    if (Math.abs(r) > 1.25) continue;
    const px = cam.cx + Math.tan(r) * cam.focal;
    const halfW = (peak.width / 2) * cam.focal;
    const h = (peak.height / 4200) * cam.focal;
    ctx.fillStyle = dusk ? '#5a3d63' : '#8fa8c4';
    ctx.beginPath();
    ctx.moveTo(px - halfW, horizonY + 4);
    ctx.lineTo(px, horizonY - h);
    ctx.lineTo(px + halfW, horizonY + 4);
    ctx.closePath();
    ctx.fill();
    // Snow cap on the taller peaks.
    if (peak.height > 130) {
      ctx.fillStyle = dusk ? '#c9a0b8' : '#eef4f8';
      ctx.beginPath();
      ctx.moveTo(px - halfW * 0.28, horizonY - h * 0.72);
      ctx.lineTo(px, horizonY - h);
      ctx.lineTo(px + halfW * 0.28, horizonY - h * 0.72);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawGround(ctx, cam, world, mission, plane, dusk) {
  const c = skyColors(dusk);
  // The ground itself: fill everything below the horizon with the far
  // field colour so there is never a gap at the edge of the cells.
  ctx.fillStyle = dusk ? '#6d5a4a' : '#7da95c';
  ctx.fillRect(-W, cam.horizonY, 3 * W, 2 * H);

  // Field patchwork, far to near.
  const range = 2800;
  for (const cell of world.cellsInView(cam, range)) {
    const corners = world.cellCorners(cell.cx, cell.cz);
    const haze = Math.min(0.75, cell.forward / range);
    const fill = lerpColor(world.fieldColor(cell.cx, cell.cz), c.haze, haze * 0.7);
    groundQuad(ctx, corners, 0, cam, fill);
  }

  // River: a blue ribbon along its path.
  groundQuad(ctx, ribbonPoints(RIVER_POINTS, 34), 0.5, cam, dusk ? '#4a6a9e' : '#5b9bd5');
  groundQuad(ctx, ribbonPoints(RIVER_POINTS, 22), 0.6, cam, dusk ? '#5a7ab0' : '#7fb8e8');

  // Roads: grey ribbons.
  for (const road of ROADS) {
    groundQuad(ctx, ribbonPoints(road, 10), 0.8, cam, '#5c5c58');
    groundQuad(ctx, ribbonPoints(road, 7), 0.9, cam, '#8a8a84');
  }

  // Farmhouses: a roof quad and a wall quad, so they read as buildings.
  for (const farm of world.farms) {
    const cos = Math.cos(farm.rot);
    const sin = Math.sin(farm.rot);
    const hw = 11;
    const hd = 9;
    const corners = [
      [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd],
    ].map(([a, b]) => [farm.x + a * cos - b * sin, farm.z + a * sin + b * cos]);
    groundQuad(ctx, corners, 7, cam, '#a34d3a');
    groundQuad(ctx, corners, 0, cam, '#e8ddc4');
  }

  // Alderford: roof quads with a wall face, taller ones casting a longer face.
  for (const b of world.buildings) {
    const cos = Math.cos(b.rot);
    const sin = Math.sin(b.rot);
    const hw = b.w / 2;
    const hd = b.d / 2;
    const h = b.tall ? 16 : 8;
    const corners = [
      [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd],
    ].map(([a, b2]) => [b.x + a * cos - b2 * sin, b.z + a * sin + b2 * cos]);
    // South wall, so the block has a side in the sun.
    const wall = [corners[2], corners[3]].map(([x, z]) => [x, z]);
    const wallPts = [];
    let ok = true;
    for (const [x, z] of wall) {
      const p0 = projectPoint(x, z, 0, cam);
      const p1 = projectPoint(x, z, h, cam);
      if (!p0 || !p1) { ok = false; break; }
      wallPts.push(p0, p1);
    }
    if (ok && wallPts.length === 4) {
      ctx.beginPath();
      ctx.moveTo(wallPts[0].x, wallPts[0].y);
      ctx.lineTo(wallPts[1].x, wallPts[1].y);
      ctx.lineTo(wallPts[3].x, wallPts[3].y);
      ctx.lineTo(wallPts[2].x, wallPts[2].y);
      ctx.closePath();
      ctx.fillStyle = '#d8cfb8';
      ctx.fill();
    }
    groundQuad(ctx, corners, h, cam, b.roof);
  }

  // Trees: small dark canopies.
  for (const tree of world.trees) {
    const p = projectPoint(tree.x, tree.z, 0, cam);
    if (!p || p.d > 2400) continue;
    const r = Math.max(1, Math.min(13, (tree.s * cam.focal) / p.d / 6));
    ctx.fillStyle = dusk ? '#2f4a2a' : '#3d6b2f';
    ctx.beginPath();
    ctx.arc(p.x, p.y - r * 0.7, r, 0, TAU);
    ctx.fill();
  }

  drawRunway(ctx, cam, dusk);
  drawObjectives(ctx, cam, mission, plane);
}

function drawRunway(ctx, cam, dusk) {
  const hw = RUNWAY.width / 2;
  // Asphalt.
  groundQuad(ctx, [
    [-hw, RUNWAY.zStart], [hw, RUNWAY.zStart],
    [hw, RUNWAY.zEnd], [-hw, RUNWAY.zEnd],
  ], 1, cam, dusk ? '#3a3a40' : '#4a4a50');
  // Edge lines.
  groundQuad(ctx, [[-hw + 1, RUNWAY.zStart], [-hw + 3, RUNWAY.zStart], [-hw + 3, RUNWAY.zEnd], [-hw + 1, RUNWAY.zEnd]], 1.2, cam, '#e8e8e8');
  groundQuad(ctx, [[hw - 3, RUNWAY.zStart], [hw - 1, RUNWAY.zStart], [hw - 1, RUNWAY.zEnd], [hw - 3, RUNWAY.zEnd]], 1.2, cam, '#e8e8e8');
  // Centreline dashes.
  for (let z = RUNWAY.zStart + 20; z < RUNWAY.zEnd - 10; z += 50) {
    groundQuad(ctx, [[-1.2, z], [1.2, z], [1.2, z + 22], [-1.2, z + 22]], 1.2, cam, '#f5f5f5');
  }
  // Threshold bars at both ends.
  for (const zt of [RUNWAY.zStart + 8, RUNWAY.zEnd - 30]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      groundQuad(ctx, [[i * 4 - 1.4, zt], [i * 4 + 1.4, zt], [i * 4 + 1.4, zt + 14], [i * 4 - 1.4, zt + 14]], 1.2, cam, '#ffffff');
    }
  }
  // Windsock beside the southern threshold.
  const base = projectPoint(52, RUNWAY.zEnd - 40, 0, cam);
  const top = projectPoint(52, RUNWAY.zEnd - 40, 9, cam);
  if (base && top) {
    ctx.strokeStyle = '#e8e8e8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    ctx.fillStyle = '#ff7a1a';
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(top.x + 16, top.y + 3);
    ctx.lineTo(top.x, top.y + 6);
    ctx.closePath();
    ctx.fill();
  }
  // Hangar beside the northern threshold.
  const hx = 70;
  const hz = RUNWAY.zStart + 60;
  groundQuad(ctx, [[hx - 4, hz - 18], [hx + 26, hz - 18], [hx + 26, hz + 18], [hx - 4, hz + 18]], 12, cam, '#7a4a3a');
  groundQuad(ctx, [[hx - 4, hz - 18], [hx + 26, hz - 18], [hx + 26, hz + 18], [hx - 4, hz + 18]], 0, cam, '#c9bda6');
}

// The rings, the drop marker and the runway beacon for the current mission.
function drawObjectives(ctx, cam, mission, plane) {
  const def = mission.def;
  // Course points, for ring orientation: each ring faces the leg that leads to it.
  const course = [{ x: RUNWAY.x, z: 120 }];
  for (const o of def.objectives) {
    if (o.type !== 'land') course.push(o);
  }
  let ringSeen = 0;
  for (let i = 0; i < def.objectives.length; i++) {
    const obj = def.objectives[i];
    if (obj.type === 'ring') {
      const prev = course[Math.min(ringSeen, course.length - 1)];
      const dx = obj.x - prev.x;
      const dz = obj.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      const isNext = i === mission.objectiveIndex;
      const isDone = i < mission.objectiveIndex;
      if (!isDone) drawRing(ctx, cam, obj, dx / len, dz / len, isNext, mission.ringFlash, ringSeen + 1, mission.time);
      ringSeen++;
    } else if (obj.type === 'drop') {
      const isNext = i === mission.objectiveIndex;
      const isDone = i < mission.objectiveIndex;
      if (!isDone) drawDropMarker(ctx, cam, obj, isNext, mission.time);
    }
  }
  // A soft beacon column over the runway while landing is the objective.
  const landObj = def.objectives[def.objectives.length - 1];
  if (landObj && landObj.type === 'land' && mission.objectiveIndex === def.objectives.length - 1) {
    const p = projectPoint(RUNWAY.x, 0, 120, cam);
    if (p && p.d < 4000) {
      ctx.fillStyle = 'rgba(120,220,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 26, 10, 0, 0, TAU);
      ctx.fill();
    }
  }
}

function drawRing(ctx, cam, ring, dirX, dirZ, isNext, flash, number, time) {
  // The ring stands in a vertical plane facing the leg that leads to it.
  const rightX = -dirZ;
  const rightZ = dirX;
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * TAU;
    const wx = ring.x + rightX * Math.cos(a) * ring.radius;
    const wz = ring.z + rightZ * Math.cos(a) * ring.radius;
    const alt = ring.alt + Math.sin(a) * ring.radius;
    const p = projectPoint(wx, wz, alt, cam);
    if (!p) return;
    pts.push(p);
  }
  const pulse = isNext ? 0.75 + 0.25 * Math.sin(time * 5) : 0.55;
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.strokeStyle = isNext ? '#ffd23f' : '#ffb347';
  ctx.lineWidth = isNext ? 7 : 5;
  ctx.shadowColor = '#ffcf3f';
  ctx.shadowBlur = isNext ? 18 : 8;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
  // The ring's number, at its top.
  const top = projectPoint(ring.x, ring.z, ring.alt + ring.radius + 6, cam);
  if (top && top.d < 3000) {
    ctx.fillStyle = isNext ? '#ffd23f' : '#ffffff';
    ctx.font = `bold ${Math.max(12, Math.min(26, 9000 / top.d))}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(`R${number}`, top.x, top.y);
  }
}

function drawDropMarker(ctx, cam, obj, isNext, time) {
  const p = projectPoint(obj.x, obj.z, 0, cam);
  if (!p || p.d > 3500) return;
  const r = Math.max(6, (obj.radius * cam.focal) / p.d);
  const pulse = 0.6 + 0.4 * Math.sin(time * 4);
  ctx.save();
  ctx.globalAlpha = isNext ? 0.9 : 0.5;
  ctx.strokeStyle = isNext ? '#ff5a5a' : '#ff8a8a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r, r * 0.32, 0, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r * 0.45, r * 0.15, 0, 0, TAU);
  ctx.stroke();
  ctx.globalAlpha = pulse * 0.35;
  ctx.fillStyle = '#ff5a5a';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r, r * 0.32, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.max(13, Math.min(24, 8000 / p.d))}px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText('DROP', p.x, p.y - r * 0.32 - 10);
}

// ---------------------------------------------------------------- aircraft

// The Skylark herself, from behind and slightly above: nose away from the
// camera, tail close, wings spread. She rolls with the bank and bobs gently
// with the air.
function drawPlane(ctx, plane, time, cam) {
  const cx = W / 2;
  const cy = H * 0.60;
  const bob = Math.sin(time * 2.1) * 1.5;
  const scale = 1 + Math.min(0.15, plane.speed / 500);

  // Her shadow on the ground below, shrinking as she climbs.
  const shadow = projectPoint(plane.x, plane.z, 0, cam);
  if (shadow && plane.alt > 2) {
    const r = Math.max(4, 2600 / (plane.alt + 40));
    ctx.fillStyle = `rgba(20,30,20,${Math.max(0.08, 0.35 - plane.alt / 900)})`;
    ctx.beginPath();
    ctx.ellipse(shadow.x, shadow.y, r, r * 0.3, 0, 0, TAU);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.rotate(plane.bank * 0.85);
  ctx.scale(scale, scale);

  // Main wings, cream with red tips.
  ctx.fillStyle = '#f2e6c9';
  ctx.beginPath();
  ctx.moveTo(-118, -6);
  ctx.lineTo(-14, -16);
  ctx.lineTo(-14, 10);
  ctx.lineTo(-118, 16);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(118, -6);
  ctx.lineTo(14, -16);
  ctx.lineTo(14, 10);
  ctx.lineTo(118, 16);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c0392b';
  ctx.fillRect(-118, -6, 14, 22);
  ctx.fillRect(104, -6, 14, 22);

  // Fuselage: narrow at the nose (far), wide at the tail (near).
  const fus = ctx.createLinearGradient(0, -78, 0, 52);
  fus.addColorStop(0, '#e8d9b0');
  fus.addColorStop(1, '#f7efdb');
  ctx.fillStyle = fus;
  ctx.beginPath();
  ctx.moveTo(-7, -78);
  ctx.quadraticCurveTo(-13, -30, -15, 18);
  ctx.quadraticCurveTo(-15, 44, -10, 50);
  ctx.lineTo(10, 50);
  ctx.quadraticCurveTo(15, 44, 15, 18);
  ctx.quadraticCurveTo(13, -30, 7, -78);
  ctx.quadraticCurveTo(0, -84, -7, -78);
  ctx.closePath();
  ctx.fill();
  // Red cheatline down the fuselage.
  ctx.fillStyle = '#c0392b';
  ctx.fillRect(-15, 6, 30, 7);

  // Propeller disc at the nose, a faint spinning blur.
  ctx.fillStyle = 'rgba(90,90,90,0.16)';
  ctx.beginPath();
  ctx.ellipse(0, -76, 20, 4, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#3a3a3a';
  ctx.beginPath();
  ctx.ellipse(0, -76, 4, 3, 0, 0, TAU);
  ctx.fill();

  // Tailplane and fin, closest to the camera.
  ctx.fillStyle = '#e8d9b0';
  ctx.beginPath();
  ctx.moveTo(-46, 34);
  ctx.lineTo(-12, 30);
  ctx.lineTo(-12, 48);
  ctx.lineTo(-46, 52);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(46, 34);
  ctx.lineTo(12, 30);
  ctx.lineTo(12, 48);
  ctx.lineTo(46, 52);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c0392b';
  ctx.beginPath();
  ctx.moveTo(-9, 50);
  ctx.lineTo(-8, 8);
  ctx.lineTo(8, 8);
  ctx.lineTo(9, 50);
  ctx.closePath();
  ctx.fill();
  // Registration on the fin.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px ' + SANS;
  ctx.textAlign = 'center';
  ctx.fillText('SK', 0, 34);

  // Navigation lights: red port, green starboard, white tail blinking.
  ctx.fillStyle = '#ff2a2a';
  ctx.beginPath();
  ctx.arc(-116, 5, 4, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#2aff5a';
  ctx.beginPath();
  ctx.arc(116, 5, 4, 0, TAU);
  ctx.fill();
  if (Math.floor(time * 1.4) % 2 === 0) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 52, 3, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- instruments

function dial(ctx, x, y, r, label, valueText) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#10161d';
  ctx.strokeStyle = '#3a4a5a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#9fb4c8';
  ctx.font = `bold 11px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText(label, 0, -r + 15);
  ctx.fillStyle = '#e8f2fa';
  ctx.font = `bold 17px ${MONO}`;
  ctx.fillText(valueText, 0, r - 12);
  ctx.restore();
}

function needle(ctx, x, y, r, angle, color = '#ffd23f') {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.lineTo(0, -r + 8);
  ctx.stroke();
  ctx.restore();
}

function drawInstruments(ctx, plane, mission) {
  const panelY = H - 150;
  // Panel.
  ctx.fillStyle = '#1b2632';
  ctx.fillRect(0, panelY, W, 150);
  ctx.fillStyle = '#2c3e50';
  ctx.fillRect(0, panelY, W, 4);
  ctx.fillStyle = '#31465c';
  ctx.fillRect(0, panelY + 4, W, 2);

  // Attitude indicator: sky and ground halves rolling with bank.
  const ax = 96;
  const ay = panelY + 75;
  const ar = 56;
  ctx.save();
  ctx.beginPath();
  ctx.arc(ax, ay, ar, 0, TAU);
  ctx.clip();
  ctx.translate(ax, ay);
  ctx.rotate(-plane.bank);
  const pitchPx = plane.pitch * 90;
  ctx.fillStyle = '#5aa9e6';
  ctx.fillRect(-ar - 4, -ar - 4, ar * 2 + 8, ar + 4 + pitchPx);
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(-ar - 4, pitchPx, ar * 2 + 8, ar + 4 - pitchPx);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-ar, pitchPx);
  ctx.lineTo(ar, pitchPx);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#3a4a5a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(ax, ay, ar, 0, TAU);
  ctx.stroke();
  // Fixed wings marker on the attitude indicator.
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ax - 34, ay);
  ctx.lineTo(ax - 12, ay);
  ctx.moveTo(ax + 12, ay);
  ctx.lineTo(ax + 34, ay);
  ctx.stroke();
  ctx.fillStyle = '#9fb4c8';
  ctx.font = `bold 11px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', ax, ay + ar + 14);

  // Altimeter and airspeed dials.
  const altAngle = -Math.PI * 0.75 + ((plane.alt % 1000) / 1000) * Math.PI * 1.5;
  dial(ctx, 235, ay, 48, 'ALT m', String(Math.round(plane.alt)).padStart(4, '0'));
  needle(ctx, 235, ay, 48, altAngle);
  const spdKt = plane.speed * 1.944;
  const spdAngle = -Math.PI * 0.75 + (Math.min(spdKt, 180) / 180) * Math.PI * 1.5;
  dial(ctx, 352, ay, 48, 'SPD kt', String(Math.round(spdKt)).padStart(3, '0'));
  needle(ctx, 352, ay, 48, spdAngle);

  // Compass tape across the middle.
  const tapeX = 640;
  const tapeY = panelY + 34;
  const tapeW = 400;
  ctx.fillStyle = '#10161d';
  ctx.fillRect(tapeX - tapeW / 2, tapeY - 16, tapeW, 32);
  ctx.strokeStyle = '#3a4a5a';
  ctx.lineWidth = 2;
  ctx.strokeRect(tapeX - tapeW / 2, tapeY - 16, tapeW, 32);
  ctx.save();
  ctx.beginPath();
  ctx.rect(tapeX - tapeW / 2, tapeY - 16, tapeW, 32);
  ctx.clip();
  const hdgDeg = ((plane.heading * 180) / Math.PI + 360) % 360;
  const pxPerDeg = tapeW / 120;
  for (let d = -60; d <= 60; d += 5) {
    const deg = Math.round((hdgDeg + d) / 5) * 5;
    const norm = ((deg % 360) + 360) % 360;
    const x = tapeX + (deg - hdgDeg) * pxPerDeg;
    const major = norm % 30 === 0;
    ctx.strokeStyle = major ? '#e8f2fa' : '#5a7086';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, tapeY + (major ? 6 : 10));
    ctx.lineTo(x, tapeY + 16);
    ctx.stroke();
    if (major) {
      const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
      ctx.fillStyle = '#e8f2fa';
      ctx.font = `bold 13px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(names[norm] ?? String(norm).padStart(3, '0'), x, tapeY - 2);
    }
  }
  ctx.restore();
  // Centre lubber line.
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.moveTo(tapeX - 7, tapeY - 18);
  ctx.lineTo(tapeX + 7, tapeY - 18);
  ctx.lineTo(tapeX, tapeY - 8);
  ctx.closePath();
  ctx.fill();

  // Objective line under the compass.
  const obj = currentObjective(mission);
  ctx.fillStyle = '#ffd23f';
  ctx.font = `bold 16px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText(obj ? objectiveLabel(obj) : 'Mission complete', tapeX, panelY + 88);
  if (obj && obj.type !== 'land') {
    const dist = objectiveDistance(mission, plane);
    ctx.fillStyle = '#9fb4c8';
    ctx.font = `14px ${MONO}`;
    ctx.fillText(`${Math.round(dist)} m ahead`, tapeX, panelY + 110);
  }
  if (mission.message && mission.messageTimer > 0) {
    ctx.fillStyle = '#7dff9a';
    ctx.font = `bold 15px ${SANS}`;
    ctx.fillText(mission.message, tapeX, panelY + 132);
  }

  // Fuel and throttle bars on the right.
  const bar = (x, label, frac, color, text) => {
    ctx.fillStyle = '#10161d';
    ctx.fillRect(x, panelY + 22, 26, 106);
    ctx.strokeStyle = '#3a4a5a';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, panelY + 22, 26, 106);
    const h = 106 * Math.max(0, Math.min(1, frac));
    ctx.fillStyle = color;
    ctx.fillRect(x + 3, panelY + 125 - h, 20, h);
    ctx.fillStyle = '#9fb4c8';
    ctx.font = `bold 10px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(label, x + 13, panelY + 16);
    ctx.fillStyle = '#e8f2fa';
    ctx.font = `bold 11px ${MONO}`;
    ctx.fillText(text, x + 13, panelY + 143);
  };
  bar(1010, 'FUEL', plane.fuel / 100, plane.fuel < 25 ? '#ff5a5a' : '#5ac878', `${Math.round(plane.fuel)}%`);
  bar(1060, 'THR', plane.throttle, '#e8a33d', `${Math.round(plane.throttle * 100)}%`);

  // Vertical speed dial.
  const vs = plane.vspeed;
  const vsAngle = -Math.PI * 0.75 + ((Math.max(-10, Math.min(10, vs)) + 10) / 20) * Math.PI * 1.5;
  dial(ctx, 1170, ay, 42, 'V/S m/s', (vs >= 0 ? '+' : '') + vs.toFixed(1));
  needle(ctx, 1170, ay, 42, vsAngle, '#5ac878');
  // Flaps light.
  ctx.fillStyle = plane.flaps ? '#ffd23f' : '#3a4a5a';
  ctx.beginPath();
  ctx.arc(1170, panelY + 132, 6, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#9fb4c8';
  ctx.font = `bold 10px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText('FLAPS', 1182, panelY + 136);
}

// ---------------------------------------------------------------- HUD

function drawHUD(ctx, plane, mission) {
  ctx.textAlign = 'left';
  const hdgDeg = Math.round(((plane.heading * 180) / Math.PI + 360) % 360);
  const spdKt = Math.round(plane.speed * 1.944);
  const items = [
    ['ALT', `${String(Math.round(plane.alt)).padStart(4, '0')} m`],
    ['SPD', `${String(spdKt).padStart(3, '0')} kt`],
    ['HDG', `${String(hdgDeg).padStart(3, '0')}°`],
  ];
  items.forEach(([label, value], i) => {
    const x = 24 + i * 150;
    ctx.fillStyle = 'rgba(10,18,26,0.55)';
    ctx.fillRect(x - 8, 12, 138, 52);
    ctx.fillStyle = '#9fb4c8';
    ctx.font = `bold 12px ${SANS}`;
    ctx.fillText(label, x, 28);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 26px ${MONO}`;
    ctx.fillText(value, x, 56);
  });

  // Mission, score and time, top right.
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(10,18,26,0.55)';
  ctx.fillRect(W - 268, 12, 244, 52);
  ctx.fillStyle = '#ffd23f';
  ctx.font = `bold 15px ${SANS}`;
  ctx.fillText(mission.def.name.toUpperCase(), W - 24, 32);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 20px ${MONO}`;
  const mm = Math.floor(mission.time / 60);
  const ss = Math.floor(mission.time % 60);
  ctx.fillText(`${mission.score} pts   ${mm}:${String(ss).padStart(2, '0')}`, W - 24, 56);

  // Objective arrow: points toward the next objective.
  const obj = currentObjective(mission);
  if (obj) {
    const rel = objectiveBearing(mission, plane);
    const ax = W / 2;
    const ay = 92;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(rel);
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(11, 10);
    ctx.lineTo(0, 4);
    ctx.lineTo(-11, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(10,18,26,0.55)';
    const label = obj.type === 'ring' ? 'RING' : obj.type === 'drop' ? 'DROP' : 'RUNWAY';
    ctx.font = `bold 13px ${SANS}`;
    ctx.textAlign = 'center';
    const tw = ctx.measureText(label).width + 18;
    ctx.fillRect(ax - tw / 2, ay + 20, tw, 22);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, ax, ay + 36);
  }

  // Fuel warning.
  if (plane.fuel < 25 && !mission.done) {
    ctx.fillStyle = Math.floor(mission.time * 2.5) % 2 === 0 ? '#ff5a5a' : '#ffffff';
    ctx.font = `bold 18px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(`LOW FUEL — ${Math.round(plane.fuel)}%`, W / 2, 150);
  }
}

// ---------------------------------------------------------------- screens

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10,18,26,0.82)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
}

export function titleButtons() {
  const cards = [];
  const w = 300;
  const gap = 24;
  const total = 3 * w + 2 * gap;
  const x0 = (W - total) / 2;
  for (let i = 0; i < 3; i++) {
    cards.push({ index: i, x: x0 + i * (w + gap), y: 300, w, h: 190 });
  }
  return cards;
}

export function drawTitle(ctx, time) {
  ctx.fillStyle = 'rgba(8,14,22,0.45)';
  ctx.fillRect(0, 0, W, H - 150);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = `bold 64px ${SANS}`;
  ctx.fillText('SKYLARK COURIER', W / 2, 108);
  ctx.fillStyle = '#ffffff';
  ctx.font = `22px ${SANS}`;
  ctx.fillText('A bush-plane courier over the valley — rings, parcels, and one runway home.', W / 2, 148);
  ctx.fillStyle = '#9fb4c8';
  ctx.font = `15px ${SANS}`;
  ctx.fillText('Arrows fly · W/S throttle · Space flaps & brake · P pause · M mute · click a mission below', W / 2, 178);

  for (const card of titleButtons()) {
    const m = MISSIONS[card.index];
    const best = readBestScore(card.index);
    panel(ctx, card.x, card.y, card.w, card.h);
    ctx.fillStyle = '#ffd23f';
    ctx.font = `bold 24px ${SANS}`;
    ctx.fillText(`${card.index + 1}. ${m.name}`, card.x + card.w / 2, card.y + 42);
    ctx.fillStyle = '#d8e4ee';
    ctx.font = `14px ${SANS}`;
    wrapText(ctx, m.blurb, card.x + card.w / 2, card.y + 76, card.w - 32, 19);
    ctx.fillStyle = '#9fb4c8';
    ctx.font = `13px ${MONO}`;
    ctx.fillText(`fuel ${m.fuel}% · par ${Math.floor(m.parTime / 60)}:${String(m.parTime % 60).padStart(2, '0')}`, card.x + card.w / 2, card.y + 148);
    ctx.fillStyle = best > 0 ? '#7dff9a' : '#5a7086';
    ctx.font = `bold 14px ${MONO}`;
    ctx.fillText(best > 0 ? `best ${best} pts` : 'not flown yet', card.x + card.w / 2, card.y + 172);
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 18px ${SANS}`;
  ctx.fillText('Press 1, 2 or 3 — or click a card — to take off', W / 2, 540);
}

function wrapText(ctx, text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, cx, yy);
      line = word;
      yy += lineHeight;
    } else {
      line = test;
    }
  }
  ctx.fillText(line, cx, yy);
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(8,14,22,0.6)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 48px ${SANS}`;
  ctx.fillText('PAUSED', W / 2, H / 2 - 10);
  ctx.font = `18px ${SANS}`;
  ctx.fillText('Press P to keep flying', W / 2, H / 2 + 30);
}

export function drawComplete(ctx, mission) {
  ctx.fillStyle = 'rgba(8,14,22,0.55)';
  ctx.fillRect(0, 0, W, H - 150);
  panel(ctx, W / 2 - 300, 130, 600, 380);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7dff9a';
  ctx.font = `bold 40px ${SANS}`;
  ctx.fillText('MISSION COMPLETE', W / 2, 190);
  ctx.fillStyle = '#ffffff';
  ctx.font = `18px ${SANS}`;
  ctx.fillText(`${mission.def.name} — ${mission.rings} rings · ${mission.drops} parcels`, W / 2, 226);
  const b = mission.lastBonuses ?? { landingBonus: 0, fuelBonus: 0, timeBonus: 0 };
  const rows = [
    ['Rings & parcels', mission.score - b.landingBonus - b.fuelBonus - b.timeBonus],
    ['Landing bonus', b.landingBonus],
    ['Fuel bonus', b.fuelBonus],
    ['Time bonus', b.timeBonus],
  ];
  let y = 272;
  for (const [label, value] of rows) {
    ctx.fillStyle = '#9fb4c8';
    ctx.font = `16px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(label, W / 2 - 240, y);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 16px ${MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText(`${value} pts`, W / 2 + 240, y);
    y += 30;
  }
  ctx.strokeStyle = '#3a4a5a';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 240, y - 8);
  ctx.lineTo(W / 2 + 240, y - 8);
  ctx.stroke();
  ctx.fillStyle = '#ffd23f';
  ctx.font = `bold 30px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(`TOTAL ${mission.score} pts`, W / 2, y + 28);
  const best = readBestScore(mission.index);
  ctx.fillStyle = '#7dff9a';
  ctx.font = `16px ${SANS}`;
  ctx.fillText(best >= mission.score ? `Best for this mission: ${best} pts` : 'New best score!', W / 2, y + 58);
  ctx.fillStyle = '#ffffff';
  ctx.font = `17px ${SANS}`;
  ctx.fillText('Enter — next mission · R — fly it again', W / 2, y + 92);
}

export function drawCrashed(ctx, reason) {
  ctx.fillStyle = 'rgba(40,8,8,0.55)';
  ctx.fillRect(0, 0, W, H - 150);
  panel(ctx, W / 2 - 300, 190, 600, 240);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff5a5a';
  ctx.font = `bold 44px ${SANS}`;
  ctx.fillText('CRASHED', W / 2, 260);
  ctx.fillStyle = '#ffffff';
  ctx.font = `18px ${SANS}`;
  ctx.fillText(reason, W / 2, 300);
  ctx.fillStyle = '#9fb4c8';
  ctx.font = `16px ${SANS}`;
  ctx.fillText('Press R to try again', W / 2, 340);
}

// ---------------------------------------------------------------- frame

// Draw one whole frame: sky, ground, aircraft, instruments, HUD, and any
// screen overlay. `state` carries the plane, the mission and the screen.
export function drawFrame(ctx, state, world, time) {
  const plane = state.plane;
  const dusk = state.mission.def.dusk;
  const cam = makeCamera(plane, W, H);

  ctx.save();
  // Roll the world with the bank; the aircraft and panels stay level.
  ctx.translate(W / 2, H * 0.40);
  ctx.rotate(-plane.bank);
  ctx.translate(-W / 2, -H * 0.40);
  drawSky(ctx, cam, world, dusk, time);
  drawGround(ctx, cam, world, state.mission, plane, dusk);
  ctx.restore();

  drawPlane(ctx, plane, time, cam);
  drawInstruments(ctx, plane, state.mission);
  drawHUD(ctx, plane, state.mission);

  if (state.screen === 'title') drawTitle(ctx, time);
  else if (state.screen === 'paused') drawPaused(ctx);
  else if (state.screen === 'complete') drawComplete(ctx, state.mission);
  else if (state.screen === 'crashed') drawCrashed(ctx, state.crashReason ?? 'The Skylark came down hard.');
}
