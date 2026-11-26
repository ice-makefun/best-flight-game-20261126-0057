// Skylark Courier — deterministic screenshot states. Each ?shot= URL puts
// the game into one frozen, seeded moment, so the screenshots are real
// renders of the game's own code and repeat exactly: the same URL always
// draws the same picture.
//
//   ?shot=start     title screen, the Skylark parked on the runway
//   ?shot=play      mid-flight, rings ahead over the valley
//   ?shot=approach  on final approach, runway ahead, flaps down
//   ?shot=complete  mission complete, score breakdown on screen

import { MISSIONS } from './config.js';
import { makeMission, stepMission } from './missions.js';
import { makePlane } from './flight.js';
import { mulberry32 } from './config.js';

export function applyShot(state, query) {
  const shot = query.get('shot') ?? 'play';
  const seed = Number(query.get('seed') ?? '1') || 1;
  const rng = mulberry32(seed * 7919 + 13);
  const missionIndex = Number(query.get('mission') ?? '0') || 0;

  state.missionIndex = missionIndex;
  state.mission = makeMission(missionIndex);
  state.plane = makePlane();
  state.plane.fuel = state.mission.def.fuel;
  state.screen = 'flying';
  state.crashReason = '';
  state.time = 0;

  if (shot === 'start') {
    state.screen = 'title';
    state.plane.throttle = 0;
    state.plane.heading = 0;
    return;
  }

  if (shot === 'play') {
    // Airborne over the valley, first ring already flown, the second ahead.
    const p = state.plane;
    p.x = 330 + rng() * 20;
    p.z = -1080;
    p.alt = 150;
    p.heading = 0.42;
    p.pitch = 0.02;
    p.bank = -0.05;
    p.speed = 56;
    p.throttle = 0.66;
    p.onGround = false;
    p.airborne = true;
    state.mission.objectiveIndex = 1;
    state.mission.rings = 1;
    state.mission.score = 250;
    state.mission.time = 24.5;
    state.mission.message = 'Ring 1 — +250 pts';
    state.mission.messageTimer = 2.5;
    return;
  }

  if (shot === 'approach') {
    // On final: low, slow, flaps down, the runway filling the windscreen.
    const p = state.plane;
    p.x = 6;
    p.z = -1050;
    p.alt = 62;
    p.heading = Math.PI;
    p.pitch = -0.06;
    p.bank = 0.02;
    p.speed = 38;
    p.throttle = 0.34;
    p.flaps = true;
    p.onGround = false;
    p.airborne = true;
    p.vspeed = -2.4;
    state.mission.objectiveIndex = state.mission.def.objectives.length - 1;
    state.mission.rings = MISSIONS[missionIndex].objectives.filter((o) => o.type === 'ring').length;
    state.mission.score = state.mission.rings * 250;
    state.mission.time = 96.0;
    state.mission.message = 'Final approach — keep her on the centreline';
    state.mission.messageTimer = 3;
    return;
  }

  if (shot === 'complete') {
    // Parked after a finished Ring Run, score breakdown on screen.
    const p = state.plane;
    p.x = 2;
    p.z = 180;
    p.alt = 0;
    p.heading = 0;
    p.speed = 0;
    p.throttle = 0;
    p.onGround = true;
    p.landed = true;
    p.fuel = 61;
    const m = state.mission;
    m.objectiveIndex = m.def.objectives.length;
    m.rings = 5;
    m.drops = 0;
    m.landed = true;
    m.done = true;
    m.time = 132.4;
    m.lastBonuses = { landingBonus: 470, fuelBonus: 305, timeBonus: 35 };
    m.score = 5 * 250 + 470 + 305 + 35;
    state.screen = 'complete';
    return;
  }
}
