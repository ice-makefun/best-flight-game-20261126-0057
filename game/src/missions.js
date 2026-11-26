// Skylark Courier — the missions: their objectives, progress and score.
// A mission is a list of objectives in order — fly through a ring, drop a
// parcel low over a marker, then land on the home runway — and the score
// grows with each one and with how well the landing goes.

import { MISSIONS, SCORE } from './config.js';
import { overRunway } from './flight.js';

export function makeMission(index) {
  const def = MISSIONS[index];
  return {
    index,
    def,
    objectiveIndex: 0,
    time: 0,
    score: 0,
    rings: 0,
    drops: 0,
    landed: false,
    crashed: false,
    done: false,
    message: '',
    messageTimer: 0,
    landingQuality: 0,
    ringFlash: 0,
  };
}

export function currentObjective(mission) {
  return mission.def.objectives[mission.objectiveIndex] ?? null;
}

// Distance from the plane to the current objective, in metres (3D for a
// ring, flat for a drop zone).
export function objectiveDistance(mission, plane) {
  const obj = currentObjective(mission);
  if (!obj) return 0;
  const dx = obj.x - plane.x;
  const dz = obj.z - plane.z;
  if (obj.type === 'ring') {
    const dy = obj.alt - plane.alt;
    return Math.hypot(dx, dz, dy);
  }
  return Math.hypot(dx, dz);
}

// Advance the mission one frame. Returns an event string — 'ring', 'drop',
// 'landed', 'crash', 'outoffuel' or '' — for sounds and messages.
export function stepMission(mission, plane, dt) {
  mission.time += dt;
  if (mission.messageTimer > 0) mission.messageTimer -= dt;
  if (mission.ringFlash > 0) mission.ringFlash -= dt;
  if (mission.done) return '';

  const obj = currentObjective(mission);
  if (!obj) return '';

  if (obj.type === 'ring') {
    const d = objectiveDistance(mission, plane);
    if (d < obj.radius) {
      mission.score += SCORE.ring;
      mission.rings += 1;
      mission.ringFlash = 1.2;
      mission.objectiveIndex += 1;
      setMessage(mission, `Ring ${mission.rings} — +${SCORE.ring} pts`);
      return 'ring';
    }
    // Flying past a ring without going through it is not a failure: the
    // pilot can turn around and try again.
    return '';
  }

  if (obj.type === 'drop') {
    const flat = Math.hypot(obj.x - plane.x, obj.z - plane.z);
    if (flat < obj.radius && plane.alt < obj.alt + 25 && !plane.onGround) {
      mission.score += SCORE.drop;
      mission.drops += 1;
      mission.objectiveIndex += 1;
      setMessage(mission, `Parcel delivered — +${SCORE.drop} pts`);
      return 'drop';
    }
    return '';
  }

  if (obj.type === 'land') {
    if (plane.landed && overRunway(plane.x, plane.z)) {
      mission.landed = true;
      mission.done = true;
      const quality = Math.max(0, 1 - Math.abs(plane.x) / 18);
      mission.landingQuality = quality;
      const landingBonus = Math.round(SCORE.landingBase * (0.4 + 0.6 * quality));
      const fuelBonus = Math.round(plane.fuel * SCORE.fuelPerPercent);
      const timeBonus = Math.max(0, Math.round((mission.def.parTime - mission.time) * SCORE.timeBonusPerSecond));
      mission.score += landingBonus + fuelBonus + timeBonus;
      mission.lastBonuses = { landingBonus, fuelBonus, timeBonus };
      setMessage(mission, 'Landed — mission complete!');
      return 'landed';
    }
    return '';
  }
  return '';
}

export function setMessage(mission, text, seconds = 3) {
  mission.message = text;
  mission.messageTimer = seconds;
}

// The next objective's bearing from the plane, for the HUD arrow.
export function objectiveBearing(mission, plane) {
  const obj = currentObjective(mission);
  if (!obj) return 0;
  const dx = obj.x - plane.x;
  const dz = obj.z - plane.z;
  let bearing = Math.atan2(dx, -dz);
  let rel = bearing - plane.heading;
  while (rel > Math.PI) rel -= 2 * Math.PI;
  while (rel < -Math.PI) rel += 2 * Math.PI;
  return rel;
}

export function objectiveLabel(obj) {
  if (!obj) return 'Mission complete';
  if (obj.type === 'ring') return 'Fly through the gold ring';
  if (obj.type === 'drop') return 'Drop the parcel low over the marker';
  return 'Land on the runway — gently, on the centreline';
}

// Best score for a mission, kept in localStorage; guarded, the game runs
// fine without storage (hosted pages cannot write cookies or storage).
export function bestScoreKey(index) {
  return `skylark-best-${index}`;
}
export function readBestScore(index) {
  try {
    return Number(window.localStorage.getItem(bestScoreKey(index))) || 0;
  } catch {
    return 0;
  }
}
export function writeBestScore(index, score) {
  try {
    const best = readBestScore(index);
    if (score > best) window.localStorage.setItem(bestScoreKey(index), String(score));
    return Math.max(best, score);
  } catch {
    return score;
  }
}
