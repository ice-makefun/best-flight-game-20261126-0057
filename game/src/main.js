// Skylark Courier — the game loop and the screens. This file owns the
// state, the frame loop, the transitions between title, flying, pause,
// complete and crashed, and the small test hooks the play-test drives.
//
// Play it: open index.html from any static server and press 1, 2 or 3, or
// click a mission card. Arrows fly, W/S work the throttle, Space is flaps
// on the wing and brake on the ground, P pauses, M mutes, R restarts.

import { MISSIONS } from './config.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { World } from './world.js';
import { makePlane, stepFlight } from './flight.js';
import { makeMission, stepMission, readBestScore, writeBestScore } from './missions.js';
import { drawFrame, titleButtons } from './render.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const world = new World();
const input = new Input(canvas);
const sound = new Sound();
input.onFirstGesture = () => sound.ensure();

// One state object for the whole game, so the renderer and the tests read
// the same thing the loop writes.
const state = {
  screen: 'title',
  missionIndex: 0,
  mission: makeMission(0),
  plane: makePlane(),
  crashReason: '',
  time: 0,
};
state.plane.fuel = state.mission.def.fuel;

const query = new URLSearchParams(window.location.search);
// A ?shot= URL is a frozen moment for screenshots: the state is placed by
// shots.js and the physics never moves it, so the same URL draws the same
// picture every time.
const shotMode = query.has('shot');
if (shotMode) {
  applyShot(state, query);
}

function startMission(index) {
  state.missionIndex = index;
  state.mission = makeMission(index);
  state.plane = makePlane();
  state.plane.fuel = MISSIONS[index].fuel;
  state.screen = 'flying';
  state.crashReason = '';
  state.time = 0;
  sound.ensure();
}

function crash(reason) {
  state.screen = 'crashed';
  state.crashReason = reason;
  state.mission.crashed = true;
  sound.crashThud();
}

function finishMission() {
  state.screen = 'complete';
  writeBestScore(state.missionIndex, state.mission.score);
  sound.landingChime();
}

// One frame: read the input, step the physics and the mission, then draw.
function frame(now) {
  const dt = Math.min(0.05, (now - (frame.last ?? now)) / 1000 || 0.016);
  frame.last = now;
  state.time += dt;
  const plane = state.plane;
  const mission = state.mission;

  if (input.hit('m')) sound.setMuted(!sound.muted);

  if (state.screen === 'title') {
    if (input.hit('1')) startMission(0);
    else if (input.hit('2')) startMission(1);
    else if (input.hit('3')) startMission(2);
    else if (input.click) {
      for (const card of titleButtons()) {
        if (
          input.click.x >= card.x && input.click.x <= card.x + card.w
          && input.click.y >= card.y && input.click.y <= card.y + card.h
        ) {
          startMission(card.index);
          break;
        }
      }
    }
    // Idle on the runway: a whisper of throttle keeps the engine warm.
    plane.throttle = 0;
  } else if (state.screen === 'flying') {
    if (input.hit('p')) {
      state.screen = 'paused';
    } else if (!shotMode) {
      const event = stepFlight(plane, input, dt, mission.def.wind, mission.time);
      if (event === 'crash') {
        crash(plane.fuel <= 0
          ? 'Out of fuel — the Skylark came down short of the runway.'
          : 'The Skylark hit the ground too hard.');
      } else if (event === 'takeoff') {
        mission.message = 'Airborne — fly the course!';
        mission.messageTimer = 2.5;
        sound.blip(660, 0.15, 'sine', 0.1);
      }
      const missionEvent = stepMission(mission, plane, dt);
      if (missionEvent === 'ring') sound.ringChime();
      else if (missionEvent === 'drop') sound.dropThud();
      else if (missionEvent === 'landed') finishMission();
      if (plane.fuel <= 0 && !plane.onGround && !state.lowFuelWarned) {
        state.lowFuelWarned = true;
        mission.message = 'Out of fuel — glide her in!';
        mission.messageTimer = 3;
      }
      sound.update(plane.throttle, plane.speed, state.screen === 'flying' && !plane.onGround);
    }
  } else if (state.screen === 'paused') {
    if (input.hit('p') || input.hit('enter')) state.screen = 'flying';
    sound.update(0, 0, false);
  } else if (state.screen === 'complete') {
    if (input.hit('enter')) startMission((state.missionIndex + 1) % MISSIONS.length);
    else if (input.hit('r')) startMission(state.missionIndex);
  } else if (state.screen === 'crashed') {
    if (input.hit('r')) startMission(state.missionIndex);
  }

  drawFrame(ctx, state, world, state.time);
  input.endFrame();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// Test hooks for the scripted play-test: the driver sets inputs and reads
// the state back, so the game can be flown end to end without a human.
window.__skylark = {
  state,
  startMission,
  version: 'skylark-courier-1.0',
  keysDown(keys) {
    for (const k of keys) input.keys.add(k);
  },
  keysUp(keys) {
    for (const k of keys) input.keys.delete(k);
  },
  bestScore: readBestScore,
};
