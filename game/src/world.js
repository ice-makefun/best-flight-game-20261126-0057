// Skylark Courier — the valley: its patchwork fields, river, roads, town,
// runway and sky, plus the projection that turns world metres into screen
// pixels. Everything here is seeded, so the same valley renders every time.
//
// The camera looks along the plane's heading. A world point becomes camera
// space by rotating it into forward/right, then a pinhole projection:
//   screenX = centreX + focal * right / forward
//   screenY = horizonY + focal * (cameraAlt - pointAlt) / forward
// so the ground falls away below the horizon and rings hang in the air.

import {
  FIELD_COLORS, FIELD_SIZE, WORLD_HALF, WORLD_SEED,
  TOWN, RIVER_POINTS, ROADS, RUNWAY, mulberry32,
} from './config.js';

export const TAU = Math.PI * 2;

// Heading 0 is north (-z), 90 deg is east (+x), measured clockwise.
export function forwardOf(heading) {
  return { x: Math.sin(heading), z: -Math.cos(heading) };
}
export function rightOf(heading) {
  return { x: Math.cos(heading), z: Math.sin(heading) };
}

// Project a world point into screen space. Returns null when the point is
// behind the camera or too close to draw.
export function projectPoint(wx, wz, wAlt, cam) {
  const dx = wx - cam.x;
  const dz = wz - cam.z;
  const fwd = cam.fwd;
  const rgt = cam.rgt;
  const forward = dx * fwd.x + dz * fwd.z;
  if (forward < 8) return null;
  const right = dx * rgt.x + dz * rgt.z;
  const up = wAlt - cam.alt;
  return {
    x: cam.cx + (cam.focal * right) / forward,
    y: cam.horizonY - (cam.focal * up) / forward,
    d: forward,
    right,
  };
}

// A camera for one frame: the plane's position, heading and pitch, plus the
// screen geometry the projection needs.
export function makeCamera(plane, canvasW, canvasH) {
  const focal = canvasH * 1.05;
  return {
    x: plane.x,
    z: plane.z,
    alt: plane.alt,
    heading: plane.heading,
    fwd: forwardOf(plane.heading),
    rgt: rightOf(plane.heading),
    focal,
    cx: canvasW / 2,
    horizonY: canvasH * 0.40 + plane.pitch * focal * 0.55,
  };
}

// A hash of a cell's coordinates, stable across runs, for its field colour.
function cellHash(cx, cz) {
  let h = (cx * 374761393 + cz * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class World {
  constructor() {
    const rng = mulberry32(WORLD_SEED);

    // Scattered trees and lone farmhouses, kept off the runway strip.
    this.trees = [];
    for (let i = 0; i < 170; i++) {
      const x = (rng() * 2 - 1) * WORLD_HALF;
      const z = (rng() * 2 - 1) * WORLD_HALF;
      if (Math.abs(x) < 90 && z > -450 && z < 450) continue;
      this.trees.push({ x, z, s: 5 + rng() * 7 });
    }
    this.farms = [];
    for (let i = 0; i < 14; i++) {
      const x = (rng() * 2 - 1) * 2400;
      const z = (rng() * 2 - 1) * 2400;
      if (Math.abs(x) < 120 && z > -500 && z < 500) continue;
      this.farms.push({ x, z, rot: rng() * TAU });
    }

    // Alderford: a cluster of small roofed buildings around the town centre.
    this.buildings = [];
    for (let i = 0; i < 46; i++) {
      const a = rng() * TAU;
      const r = Math.sqrt(rng()) * TOWN.radius;
      const w = 14 + rng() * 18;
      const d = 12 + rng() * 16;
      const roofs = ['#a34d3a', '#8a5a3b', '#6f6f74', '#b0763f', '#7d4a42'];
      this.buildings.push({
        x: TOWN.x + Math.cos(a) * r,
        z: TOWN.z + Math.sin(a) * r,
        w, d,
        rot: rng() * TAU,
        roof: roofs[Math.floor(rng() * roofs.length)],
        tall: rng() < 0.15,
      });
    }

    // Distant peaks ringing the valley, one per bearing slice.
    this.peaks = [];
    for (let i = 0; i < 16; i++) {
      this.peaks.push({
        bearing: (i / 16) * TAU + rng() * 0.18,
        width: 0.28 + rng() * 0.3,
        height: 60 + rng() * 110,
      });
    }

    // Slow clouds at fixed bearings and heights.
    this.clouds = [];
    for (let i = 0; i < 12; i++) {
      this.clouds.push({
        bearing: rng() * TAU,
        elev: 0.06 + rng() * 0.22,
        size: 60 + rng() * 130,
        speed: 0.004 + rng() * 0.008,
      });
    }
  }

  fieldColor(cx, cz) {
    const h = cellHash(cx, cz);
    return FIELD_COLORS[Math.floor(h * FIELD_COLORS.length)];
  }

  // The field cells worth drawing this frame: within range, ahead of the
  // camera, and inside the view cone. Yielded far to near.
  *cellsInView(cam, range) {
    const fwd = cam.fwd;
    const rgt = cam.rgt;
    const cells = Math.ceil(range / FIELD_SIZE);
    const ccx = Math.floor(cam.x / FIELD_SIZE);
    const ccz = Math.floor(cam.z / FIELD_SIZE);
    const list = [];
    for (let ix = -cells; ix <= cells; ix++) {
      for (let iz = -cells; iz <= cells; iz++) {
        const cx = ccx + ix;
        const cz = ccz + iz;
        const wx = (cx + 0.5) * FIELD_SIZE;
        const wz = (cz + 0.5) * FIELD_SIZE;
        const dx = wx - cam.x;
        const dz = wz - cam.z;
        const forward = dx * fwd.x + dz * fwd.z;
        if (forward < 10 || forward > range) continue;
        const right = dx * rgt.x + dz * rgt.z;
        if (Math.abs(right) > forward * 1.15 + FIELD_SIZE) continue;
        list.push({ cx, cz, forward });
      }
    }
    list.sort((a, b) => b.forward - a.forward);
    yield* list;
  }

  // The four corners of one field cell, in world metres.
  cellCorners(cx, cz) {
    const x0 = cx * FIELD_SIZE;
    const z0 = cz * FIELD_SIZE;
    return [
      [x0, z0], [x0 + FIELD_SIZE, z0],
      [x0 + FIELD_SIZE, z0 + FIELD_SIZE], [x0, z0 + FIELD_SIZE],
    ];
  }
}

// A polyline through world points, drawn as a flat ribbon of `width` metres.
export function ribbonPoints(points, width) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i];
    const [nx, nz] = points[Math.min(i + 1, points.length - 1)];
    const [px, pz] = points[Math.max(i - 1, 0)];
    let dx = nx - px;
    let dz = nz - pz;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const ox = -dz * (width / 2);
    const oz = dx * (width / 2);
    out.push([x + ox, z + oz]);
    out.unshift([x - ox, z - oz]);
  }
  return out;
}

export { RIVER_POINTS, ROADS, RUNWAY, TOWN };
