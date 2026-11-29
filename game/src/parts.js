// parts.js — the buildable parts of TUMBLEYARD.
// One clear job: turn a player's click-and-drag into particles and
// constraints the engine can simulate, and give each part its look.
// Every part is original geometry built from the engine's own primitives.

import {
  addParticle, addConstraint, registerPart, removePart, partCenter,
} from './physics.js';

export { removePart, partCenter };

export const PART_DEFS = [
  { id: 'beam-wood', name: 'Wood Beam', key: '1', mat: 'wood', cost: 10,
    hint: 'Drag to set length — cheap, snaps under heavy strain' },
  { id: 'beam-steel', name: 'Steel Beam', key: '2', mat: 'steel', cost: 25,
    hint: 'Drag to set length — heavy, holds far more strain' },
  { id: 'box', name: 'Crate', key: '3', mat: 'wood', cost: 15,
    hint: 'Click to drop a sturdy crate' },
  { id: 'ball', name: 'Ball', key: '4', mat: 'rubber', cost: 10,
    hint: 'Click to drop a bouncy ball' },
  { id: 'wheel', name: 'Wheel', key: '5', mat: 'rubber', cost: 20,
    hint: 'Click to drop a wheel — it rolls' },
  { id: 'rope', name: 'Rope', key: '6', mat: 'rope', cost: 5,
    hint: 'Drag from an anchor — hangs and swings' },
  { id: 'spring', name: 'Spring', key: '7', mat: 'steel', cost: 15,
    hint: 'Drag to set length — stretches and launches' },
  { id: 'balloon', name: 'Balloon', key: '8', mat: 'cloth', cost: 20,
    hint: 'Click near a part to lift it — floats up' },
  { id: 'wrecker', name: 'Wrecker Ball', key: '9', mat: 'steel', cost: 30,
    hint: 'Click to drop a heavy steel ball — smashes things' },
];

const WOOD_BREAK = 0.10; // strain that snaps wood
const STEEL_BREAK = 0.22; // steel holds more than twice the strain
const ROPE_BREAK = 0.30;

function dist(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

// A beam is three particles in a line: two ends and a middle so long beams
// still collide mid-span. Wood is light, steel is heavy and strong.
export function makeBeam(world, x1, y1, x2, y2, mat = 'wood') {
  const len = Math.max(30, Math.min(340, dist(x1, y1, x2, y2)));
  const ux = (x2 - x1) / (dist(x1, y1, x2, y2) || 1);
  const uy = (y2 - y1) / (dist(x1, y1, x2, y2) || 1);
  const ex = x1 + ux * len;
  const ey = y1 + uy * len;
  const mx = (x1 + ex) / 2;
  const my = (y1 + ey) / 2;
  const mass = mat === 'steel' ? 2.2 : 1;
  const r = mat === 'steel' ? 5 : 7;
  const a = addParticle(world, x1, y1, { mass, r });
  const m = addParticle(world, mx, my, { mass, r });
  const b = addParticle(world, ex, ey, { mass, r });
  const brk = mat === 'steel' ? STEEL_BREAK : WOOD_BREAK;
  const c1 = addConstraint(world, a, m, len / 2, { kind: 'rigid', breakAt: brk });
  const c2 = addConstraint(world, m, b, len / 2, { kind: 'rigid', breakAt: brk });
  const c3 = addConstraint(world, a, b, len, { kind: 'rigid', breakAt: brk });
  return registerPart(world, 'beam', mat, [a, m, b], [c1, c2, c3], {
    len, angle: Math.atan2(ey - y1, ex - x1), width: mat === 'steel' ? 10 : 14,
  });
}

// A crate is four corners held square by its edges and both diagonals,
// plus a centre particle so crates cannot sink into each other face-first.
export function makeBox(world, cx, cy, w = 46, h = 46, angle = 0, mat = 'wood') {
  const hw = w / 2;
  const hh = h / 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const corners = [
    [-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh],
  ].map(([lx, ly]) => ({
    x: cx + lx * cos - ly * sin,
    y: cy + lx * sin + ly * cos,
  }));
  const pts = corners.map((c) => addParticle(world, c.x, c.y, { mass: 1.4, r: 7 }));
  const centre = addParticle(world, cx, cy, { mass: 0.8, r: 18 });
  pts.push(centre);
  const cons = [];
  const brk = mat === 'steel' ? STEEL_BREAK : WOOD_BREAK;
  const edge = (i, j) => addConstraint(world, pts[i], pts[j],
    dist(corners[i].x, corners[i].y, corners[j].x, corners[j].y),
    { kind: 'rigid', breakAt: brk });
  cons.push(edge(0, 1), edge(1, 2), edge(2, 3), edge(3, 0), edge(0, 2), edge(1, 3));
  for (let i = 0; i < 4; i++) {
    cons.push(addConstraint(world, centre, pts[i],
      Math.hypot(corners[i].x - cx, corners[i].y - cy),
      { kind: 'rigid', breakAt: brk }));
  }
  return registerPart(world, 'box', mat, pts, cons, { w, h, angle });
}

// A ball is one heavy particle with a radius. Bouncy ones spring back more.
export function makeBall(world, x, y, r = 18, opts = {}) {
  const p = addParticle(world, x, y, {
    mass: opts.heavy ? 9 : (r / 18) * 1.2,
    r,
    restitution: opts.heavy ? 0.15 : 0.55,
    friction: 0.08,
  });
  return registerPart(world, 'ball', opts.heavy ? 'steel' : 'rubber', [p], [], {
    r, heavy: !!opts.heavy,
  });
}

// A wheel is a hub with eight rim particles: it rolls on its rim.
export function makeWheel(world, x, y, r = 30) {
  const hub = addParticle(world, x, y, { mass: 0.8, r: 5 });
  const rim = [];
  const cons = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    rim.push(addParticle(world, x + Math.cos(a) * r, y + Math.sin(a) * r,
      { mass: 0.5, r: 7, restitution: 0.3, friction: 0.25 }));
  }
  for (let i = 0; i < 8; i++) {
    cons.push(addConstraint(world, hub, rim[i], r, { kind: 'rigid', breakAt: STEEL_BREAK }));
    cons.push(addConstraint(world, rim[i], rim[(i + 1) % 8],
      2 * r * Math.sin(Math.PI / 8), { kind: 'rigid', breakAt: STEEL_BREAK }));
  }
  return registerPart(world, 'wheel', 'rubber', [hub, ...rim], cons, { r });
}

// A rope is a chain of light particles that only resists stretching.
export function makeRope(world, x1, y1, x2, y2, anchorTo = null) {
  const len = Math.max(24, dist(x1, y1, x2, y2));
  const n = Math.max(2, Math.round(len / 18));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const pinned = i === 0 && anchorTo === null;
    pts.push(addParticle(world, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t,
      { mass: 0.25, r: 3, pinned }));
  }
  if (anchorTo !== null && world.particles[anchorTo]) {
    // Hang the rope's first link from an existing particle.
    pts[0] = anchorTo;
  }
  const cons = [];
  for (let i = 0; i < n; i++) {
    cons.push(addConstraint(world, pts[i], pts[i + 1], len / n,
      { kind: 'rope', breakAt: ROPE_BREAK }));
  }
  return registerPart(world, 'rope', 'rope', pts, cons, { len, anchorTo });
}

// A spring pulls and pushes softly: great for launchers and suspension.
export function makeSpring(world, x1, y1, x2, y2) {
  const len = Math.max(30, Math.min(260, dist(x1, y1, x2, y2)));
  const a = addParticle(world, x1, y1, { mass: 0.6, r: 5 });
  const b = addParticle(world, x2, y2, { mass: 0.6, r: 5 });
  const c = addConstraint(world, a, b, len, { kind: 'spring', breakAt: STEEL_BREAK });
  return registerPart(world, 'spring', 'steel', [a, b], [c], { len });
}

// A balloon floats up on its own lift. Click near a part and it ties on
// with a short rope and carries whatever it is tied to.
export function makeBalloon(world, x, y, attachTo = null) {
  const p = addParticle(world, x, y, {
    mass: 0.5, r: 20, lift: 4.0, restitution: 0.4,
  });
  const pts = [p];
  const cons = [];
  let attached = null;
  if (attachTo !== null && world.particles[attachTo]) {
    const q = world.particles[attachTo];
    const d = dist(x, y, q.x, q.y);
    cons.push(addConstraint(world, p, attachTo, Math.max(36, d),
      { kind: 'rope', breakAt: ROPE_BREAK }));
    attached = attachTo;
  }
  return registerPart(world, 'balloon', 'cloth', pts, cons, {
    r: 20, attached,
  });
}

// A cart is a crate body on two wheels, held together by rigid axles so
// the wheels stay under the body in flight instead of scattering.
export function makeCart(world, cx, groundY) {
  const body = makeBox(world, cx, groundY - 58, 64, 40, 0, 'wood');
  const w1 = makeWheel(world, cx - 34, groundY - 18, 18);
  const w2 = makeWheel(world, cx + 34, groundY - 18, 18);
  for (const w of [w1, w2]) {
    const a = addConstraint(world, body.pts[4], w.pts[0], 52, { kind: 'rigid' });
    world.constraints[a].part = body.id;
    body.cons.push(a);
  }
  return { body, wheels: [w1, w2] };
}

// Pin a particle in place: the bolt that holds a structure to the world.
export function pinParticle(world, idx) {
  const p = world.particles[idx];
  if (!p || p.dead) return false;
  p.invMass = 0;
  p.px = p.x; p.py = p.y;
  return true;
}

export function unpinParticle(world, idx) {
  const p = world.particles[idx];
  if (!p || p.dead) return false;
  p.invMass = 1;
  return true;
}
