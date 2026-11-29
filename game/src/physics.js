// physics.js — the verlet physics engine of TUMBLEYARD.
// One clear job: move particles, satisfy constraints, collide with the world,
// and snap constraints that are strained past their breaking point.
// Everything is plain numbers and arrays: no library, no network, no secrets.

export const GRAVITY = 1500; // px per second squared, at world scale

// A particle is one point of matter. invMass 0 means pinned in place.
export function makeParticle(x, y, opts = {}) {
  return {
    x, y, px: x, py: y,
    invMass: opts.pinned ? 0 : 1 / (opts.mass ?? 1),
    r: opts.r ?? 6,
    restitution: opts.restitution ?? 0.25,
    friction: opts.friction ?? 0.12,
    lift: opts.lift ?? 0, // negative gravity factor: balloons float
    part: opts.part ?? -1,
    dead: false,
  };
}

// A constraint ties two particles together.
// kind: 'rigid' (a beam, pulls both ways), 'rope' (only stops stretching),
// 'spring' (soft, bouncy). breakAt is the strain that snaps it, or null.
export function makeConstraint(a, b, rest, opts = {}) {
  return {
    a, b, rest,
    stiff: opts.stiff ?? 1,
    kind: opts.kind ?? 'rigid',
    breakAt: opts.breakAt ?? null,
    part: opts.part ?? -1,
    strain: 0,
    dead: false,
  };
}

export function createWorld() {
  return {
    particles: [],
    constraints: [],
    statics: [], // {x1, y1, x2, y2, oneWay}
    parts: [], // {id, kind, mat, pts, cons, data, alive, bornAt}
    effects: [], // dust, splinters, popups
    time: 0,
    gravity: GRAVITY,
    wind: 0,
    shake: 0,
    nextPartId: 1,
    brokenCount: 0,
    impacts: 0,
  };
}

export function addParticle(world, x, y, opts = {}) {
  const p = makeParticle(x, y, opts);
  world.particles.push(p);
  return world.particles.length - 1;
}

export function addConstraint(world, a, b, rest, opts = {}) {
  const c = makeConstraint(a, b, rest, opts);
  world.constraints.push(c);
  return world.constraints.length - 1;
}

export function addStatic(world, x1, y1, x2, y2, opts = {}) {
  world.statics.push({ x1, y1, x2, y2, oneWay: opts.oneWay ?? false });
  return world.statics.length - 1;
}

export function registerPart(world, kind, mat, pts, cons, data = {}) {
  const part = {
    id: world.nextPartId++,
    kind, mat,
    pts: pts.slice(),
    cons: cons.slice(),
    data,
    alive: true,
    bornAt: world.time,
  };
  world.parts.push(part);
  for (const i of pts) if (world.particles[i]) world.particles[i].part = part.id;
  for (const i of cons) if (world.constraints[i]) world.constraints[i].part = part.id;
  return part;
}

// Remove a part: its particles and constraints stop simulating and drawing.
export function removePart(world, partId) {
  const part = world.parts.find((p) => p.id === partId);
  if (!part || !part.alive) return false;
  part.alive = false;
  for (const i of part.pts) if (world.particles[i]) world.particles[i].dead = true;
  for (const i of part.cons) if (world.constraints[i]) world.constraints[i].dead = true;
  return true;
}

export function liveParts(world) {
  return world.parts.filter((p) => p.alive);
}

export function partCenter(world, part) {
  let x = 0, y = 0, n = 0;
  for (const i of part.pts) {
    const p = world.particles[i];
    if (!p || p.dead) continue;
    x += p.x; y += p.y; n++;
  }
  return n === 0 ? null : { x: x / n, y: y / n };
}

// ------------------------------------------------------------------ stepping

function integrate(world, dt) {
  const g = world.gravity;
  const damp = 0.999;
  for (const p of world.particles) {
    if (p.dead || p.invMass === 0) continue;
    const vx = (p.x - p.px) * damp;
    let vy = (p.y - p.py) * damp;
    // Balloons drag hard through the air: they rise gently instead of
    // rocketing off, and a balloon can still lift a small ball.
    if (p.lift > 0) vy *= 0.8;
    p.px = p.x; p.py = p.y;
    const gy = g * (1 - p.lift) * dt * dt;
    p.x += vx + world.wind * dt * dt;
    p.y += vy + gy;
  }
}

function satisfyConstraints(world) {
  for (const c of world.constraints) {
    if (c.dead) continue;
    const a = world.particles[c.a];
    const b = world.particles[c.b];
    if (!a || !b || a.dead || b.dead) continue;
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 0.0001;
    if (c.kind === 'rope' && d <= c.rest) { c.strain = 0; continue; }
    const diff = (d - c.rest) / d;
    const w = a.invMass + b.invMass;
    if (w === 0) continue;
    const k = c.stiff * (c.kind === 'spring' ? 0.25 : 1);
    const fa = (a.invMass / w) * k;
    const fb = (b.invMass / w) * k;
    dx *= diff; dy *= diff;
    a.x += dx * fa; a.y += dy * fa;
    b.x -= dx * fb; b.y -= dy * fb;
    c.strain = Math.abs(d - c.rest) / c.rest;
  }
}

function collideParticleStatic(world, p) {
  for (const s of world.statics) {
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const len2 = dx * dx + dy * dy || 1;
    let t = ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = s.x1 + dx * t;
    const cy = s.y1 + dy * t;
    let nx = p.x - cx;
    let ny = p.y - cy;
    const d = Math.hypot(nx, ny);
    if (d >= p.r) continue;
    if (d < 0.0001) { nx = 0; ny = -1; } else { nx /= d; ny /= d; }
    // One-way platforms only stop things falling onto them from above.
    if (s.oneWay && ny < 0.5) continue;
    const push = p.r - d;
    p.x += nx * push;
    p.y += ny * push;
    // Bounce a little along the normal, scrub a little along the tangent.
    const vx = p.x - p.px;
    const vy = p.y - p.py;
    const vn = vx * nx + vy * ny;
    if (vn < 0) {
      const rest = p.restitution;
      p.px = p.x - (vx - (1 + rest) * vn * nx) * (1 - p.friction);
      p.py = p.y - (vy - (1 + rest) * vn * ny) * (1 - p.friction);
      if (vn < -160) {
        world.impacts++;
        if (world.effects.length < 240) {
          world.effects.push({
            kind: 'dust', x: p.x, y: p.y, vx: -nx * 30, vy: -ny * 20,
            life: 0.5, maxLife: 0.5, size: 5 + Math.min(10, -vn / 60),
          });
        }
      }
    }
  }
}

function collideParticles(world) {
  const ps = world.particles;
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i];
    if (a.dead || a.invMass === 0 && a.r <= 0) continue;
    for (let j = i + 1; j < ps.length; j++) {
      const b = ps[j];
      if (b.dead) continue;
      // Particles of the same rigid part never collide with each other.
      if (a.part !== -1 && a.part === b.part) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const min = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min || d2 < 0.000001) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const w = a.invMass + b.invMass;
      if (w === 0) continue;
      const push = (min - d) / w;
      // Move each particle's previous position with it: a positional
      // correction that leaves velocity alone, so resting stacks stay calm
      // instead of gaining phantom energy and jittering apart.
      const ax = nx * push * a.invMass;
      const ay = ny * push * a.invMass;
      const bx = nx * push * b.invMass;
      const by = ny * push * b.invMass;
      a.x -= ax; a.y -= ay; a.px -= ax; a.py -= ay;
      b.x += bx; b.y += by; b.px += bx; b.py += by;
      // Scrub a little of the relative sliding: stacked things grip.
      // (Sign matters: the previous positions move so the relative
      // tangential velocity shrinks by mu, not grows.)
      const tx = -ny;
      const ty = nx;
      const relVx = (b.x - b.px) - (a.x - a.px);
      const relVy = (b.y - b.py) - (a.y - a.py);
      const vt = relVx * tx + relVy * ty;
      const mu = 0.12;
      const fx = tx * vt * mu;
      const fy = ty * vt * mu;
      a.px -= fx * (a.invMass / w); a.py -= fy * (a.invMass / w);
      b.px += fx * (b.invMass / w); b.py += fy * (b.invMass / w);
    }
  }
}

// Snap over-strained constraints and throw splinters.
function breakStrained(world) {
  for (const c of world.constraints) {
    if (c.dead || c.breakAt === null) continue;
    if (c.strain <= c.breakAt) continue;
    c.dead = true;
    world.brokenCount++;
    const a = world.particles[c.a];
    const b = world.particles[c.b];
    const mx = a && b ? (a.x + b.x) / 2 : 0;
    const my = a && b ? (a.y + b.y) / 2 : 0;
    world.shake = Math.min(14, world.shake + 5);
    for (let i = 0; i < 7 && world.effects.length < 300; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 160;
      world.effects.push({
        kind: 'splinter', x: mx, y: my,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 60,
        life: 0.7, maxLife: 0.7, size: 2 + Math.random() * 3,
        rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 12,
        color: c.part >= 0 ? undefined : undefined,
      });
    }
  }
}

function updateEffects(world, dt) {
  for (const e of world.effects) {
    e.life -= dt;
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    if (e.kind === 'splinter') {
      e.vy += 900 * dt;
      e.rot += e.vr * dt;
    } else {
      e.vx *= 0.98; e.vy *= 0.98;
      e.size += 14 * dt;
    }
  }
  world.effects = world.effects.filter((e) => e.life > 0);
  world.shake = Math.max(0, world.shake - 30 * dt);
}

// One fixed step of the world. Call it twice per frame at dt = 1/120.
export function stepWorld(world, dt) {
  world.time += dt;
  integrate(world, dt);
  for (let i = 0; i < 6; i++) satisfyConstraints(world);
  for (const p of world.particles) {
    if (!p.dead && p.invMass > 0) collideParticleStatic(world, p);
  }
  collideParticles(world);
  for (let i = 0; i < 3; i++) satisfyConstraints(world);
  breakStrained(world);
  updateEffects(world, dt);
}

// Nearest live particle within maxDist of a point, or null.
export function particleAt(world, x, y, maxDist = 26) {
  let best = null;
  let bestD = maxDist;
  for (let i = 0; i < world.particles.length; i++) {
    const p = world.particles[i];
    if (!p || p.dead) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

// The live part whose particles come nearest a point, or null.
export function partAt(world, x, y, maxDist = 30) {
  const idx = particleAt(world, x, y, maxDist);
  if (idx === null) return null;
  const pid = world.particles[idx].part;
  if (pid < 0) return null;
  return world.parts.find((p) => p.id === pid && p.alive) ?? null;
}
