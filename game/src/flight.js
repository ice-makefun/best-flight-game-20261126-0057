// Skylark Courier — the flight model. An arcade model with real trade-offs:
// speed comes from throttle, turns come from bank, lift comes from speed,
// and a slow wing sinks. Flaps buy lift at the cost of drag, fuel is finite,
// and a landing is judged by where and how gently the wheels touch.
//
// All angles are radians, speeds metres per second, altitudes metres.
// Heading 0 is north, 90 deg is east, clockwise.

import { FLIGHT, RUNWAY } from './config.js';

export function makePlane() {
  return {
    x: RUNWAY.x,
    z: 120,
    alt: 0,
    heading: 0,
    pitch: 0,
    bank: 0,
    speed: 0,
    throttle: 0,
    flaps: false,
    fuel: 100,
    damage: 0,
    vspeed: 0,
    onGround: true,
    crashed: false,
    landed: false,
    airborne: false,
  };
}

// Is the plane over the runway strip (with a little margin)?
export function overRunway(x, z) {
  return Math.abs(x - RUNWAY.x) < RUNWAY.width / 2 + 8
    && z > RUNWAY.zStart - 10 && z < RUNWAY.zEnd + 10;
}

// One physics step. `input` is the Input snapshot, `wind` the mission's
// wind strength, `time` the mission clock. Returns an event string —
// 'takeoff', 'touchdown', 'crash' or '' — for the caller to react to.
export function stepFlight(plane, input, dt, wind, time) {
  if (plane.crashed) return '';

  // Throttle: W raises, S lowers; Shift/Ctrl are shortcuts for the same.
  plane.throttle += input.throttleAxis() * dt * 0.55;
  plane.throttle = Math.max(0, Math.min(1, plane.throttle));
  if (plane.fuel <= 0) plane.throttle = 0;

  // Flaps while Space is held: more lift, more drag, slower stall.
  plane.flaps = input.down(' ');

  // Bank and pitch ease toward the stick, so the controls feel weighted.
  const bankTarget = input.rollAxis() * FLIGHT.maxBank;
  plane.bank += (bankTarget - plane.bank) * Math.min(1, FLIGHT.bankRate * dt * 2.2);
  const pitchTarget = input.pitchAxis() * FLIGHT.maxPitch;
  plane.pitch += (pitchTarget - plane.pitch) * Math.min(1, FLIGHT.pitchRate * dt * 2.2);

  // A banked wing turns the nose: turn rate grows with bank, shrinks with speed.
  const speedForTurn = Math.max(plane.speed, 20);
  plane.heading += ((FLIGHT.turnFactor * Math.tan(plane.bank)) / speedForTurn) * dt;
  if (plane.heading > Math.PI) plane.heading -= 2 * Math.PI;
  if (plane.heading < -Math.PI) plane.heading += 2 * Math.PI;

  // Gusts push the plane sideways and rock it gently.
  if (wind > 0) {
    const gust = wind * (0.6 + 0.4 * Math.sin(time * 0.7) * Math.sin(time * 0.31));
    plane.x += Math.sin(time * 0.23) * gust * dt;
    plane.z += Math.cos(time * 0.19) * gust * dt * 0.6;
    plane.bank += Math.sin(time * 1.3) * 0.02 * wind * dt;
  }

  // Speed chases the throttle, drag holds it back, flaps cost speed.
  let targetSpeed = FLIGHT.minSpeed + plane.throttle * (FLIGHT.maxSpeed - FLIGHT.minSpeed);
  if (plane.flaps) targetSpeed -= FLIGHT.flapDrag;
  if (plane.onGround) targetSpeed = Math.max(targetSpeed, 0);
  const accel = plane.speed < targetSpeed ? FLIGHT.accel : FLIGHT.drag * 4;
  plane.speed += Math.max(-accel * dt, Math.min(accel * dt, targetSpeed - plane.speed));
  if (plane.onGround && input.down(' ')) plane.speed = Math.max(0, plane.speed - 14 * dt);

  // Lift: the wing flies on speed and pitch; below stall speed it sinks.
  const stall = plane.flaps ? FLIGHT.stallSpeedFlaps : FLIGHT.stallSpeed;
  const sink = plane.speed < stall ? (stall - plane.speed) * 0.9 : 0;
  plane.vspeed = plane.speed * Math.sin(plane.pitch) - sink;

  // Rotation: fast enough and nose up, the wheels leave the ground.
  if (plane.onGround) {
    if (plane.speed > 30 && plane.pitch > 0.04) {
      plane.onGround = false;
      plane.airborne = true;
      return 'takeoff';
    }
    plane.vspeed = 0;
  }

  plane.alt += plane.vspeed * dt;

  // Move along the heading.
  plane.x += Math.sin(plane.heading) * plane.speed * dt;
  plane.z += -Math.cos(plane.heading) * plane.speed * dt;

  // Fuel burns with throttle; an empty tank means a glide, not a crash.
  if (plane.airborne || plane.speed > 1) {
    plane.fuel -= (FLIGHT.fuelDrainBase + FLIGHT.fuelDrainThrottle * plane.throttle) * dt;
    plane.fuel = Math.max(0, plane.fuel);
  }

  // The ground. A gentle touchdown on the runway is a landing; anything
  // else is damage, and a hard one ends the flight.
  if (plane.alt <= 0) {
    plane.alt = 0;
    const impact = Math.abs(plane.vspeed);
    const gentle = impact < 5.5 && plane.speed < 55 && Math.abs(plane.bank) < 0.3;
    if (overRunway(plane.x, plane.z) && gentle && plane.airborne) {
      plane.onGround = true;
      plane.vspeed = 0;
      plane.pitch = 0;
      if (plane.speed < 8) {
        plane.landed = true;
        return 'landed';
      }
      return 'touchdown';
    }
    if (gentle && plane.airborne) {
      // A soft field landing: the plane survives, bruised, and can take off again.
      plane.damage += 20;
      plane.onGround = true;
      plane.vspeed = 0;
      plane.pitch = 0;
      if (plane.damage >= 100) {
        plane.crashed = true;
        return 'crash';
      }
      return 'touchdown';
    }
    if (plane.airborne) {
      plane.crashed = true;
      plane.damage = 100;
      return 'crash';
    }
    plane.onGround = true;
    plane.vspeed = 0;
  }
  return '';
}
