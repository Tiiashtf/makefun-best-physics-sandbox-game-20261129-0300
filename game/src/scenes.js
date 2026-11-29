// scenes.js — the places and goals of TUMBLEYARD.
// One clear job: build the terrain, the challenge setups and the preset
// scenes, and judge whether the player has completed each challenge.
// The same builders serve free play, the challenges, and the demo scenes
// the screenshots are taken from — one code path, no special cases.

import { addStatic, addConstraint } from './physics.js';
import { makeBeam, makeBox, makeBall, makeWheel, makeRope, makeSpring, makeBalloon, makeCart, pinParticle, unpinParticle } from './parts.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const GROUND_Y = 648;

export const CHALLENGES = [
  {
    id: 'bridge', name: 'Bridge the Gap', stars: 3,
    goal: 'Build a bridge across the chasm and roll the cart to the far flag.',
    hint: 'Wood beams are cheap. Triangles hold. Pin the ends to the cliffs.',
  },
  {
    id: 'tower', name: 'Touch the Sky', stars: 3,
    goal: 'Build a tower that reaches the red line and holds for 2 seconds.',
    hint: 'Wide base, narrow top. Steel holds the strain where wood snaps.',
  },
  {
    id: 'smash', name: 'Smash the Castle', stars: 3,
    goal: 'Knock down 8 of the 12 castle blocks with the wrecker ball.',
    hint: 'Drag the wrecker back, let go, and aim for the base of the wall.',
  },
  {
    id: 'launch', name: 'Fly the Cart', stars: 3,
    goal: 'Launch the cart over the wall and land it past the far flag.',
    hint: 'A spring under the ramp is a launcher. Wheels roll, boxes slide.',
  },
  {
    id: 'free', name: 'Free Yard', stars: 0,
    goal: 'No goal — build whatever you like and break it however you like.',
    hint: 'Balloons lift, springs launch, wreckers smash. Have fun.',
  },
];

function ground(world, mode) {
  // The floor, in segments so the bridge challenge has a real chasm.
  if (mode === 'bridge') {
    addStatic(world, -40, GROUND_Y, 520, GROUND_Y);
    addStatic(world, 760, GROUND_Y, 1320, GROUND_Y);
  } else {
    addStatic(world, -40, GROUND_Y, 1320, GROUND_Y);
  }
  // Side walls keep everything in the yard.
  addStatic(world, -20, -40, -20, GROUND_Y);
  addStatic(world, 1300, -40, 1300, GROUND_Y);
}

// A little flag on a pole: the "you made it" marker.
export function addFlag(world, x, y, label) {
  addStatic(world, x, y, x, y - 64);
  return { x, y: y - 64, label };
}

export function buildScene(world, mode) {
  ground(world, mode);
  const flags = [];
  const state = {
    mode, flags, cart: null, castle: [], castleStart: new Map(),
    towerHold: 0, launched: false, launchTime: 0, done: false,
    stars: 0, progress: 0, progressLabel: '',
  };

  if (mode === 'bridge') {
    flags.push(addFlag(world, 1120, GROUND_Y, 'FAR SIDE'));
    // The cart: a crate on two wheels, waiting on the left cliff.
    state.cart = makeCart(world, 300, GROUND_Y);
    // A couple of starter planks so the player sees the idea.
    makeBeam(world, 470, GROUND_Y - 8, 540, GROUND_Y - 8, 'wood');
  }

  if (mode === 'tower') {
    flags.push(addFlag(world, 640, 220, 'SKY LINE'));
    state.skyLine = 220;
    // A starter platform to build on.
    addStatic(world, 520, GROUND_Y - 6, 760, GROUND_Y - 6);
    makeBox(world, 640, GROUND_Y - 40, 60, 60, 0, 'wood');
    makeBox(world, 610, GROUND_Y - 100, 56, 56, 0, 'wood');
  }

  if (mode === 'smash') {
    // The castle: a wall of crates and beams on a stone platform, right side.
    addStatic(world, 900, GROUND_Y - 6, 1240, GROUND_Y - 6);
    const blocks = [];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4; col++) {
        const bx = 960 + col * 62;
        const by = GROUND_Y - 30 - row * 58;
        blocks.push(makeBox(world, bx, by, 56, 54, 0, 'wood'));
      }
    }
    // A beam roof over the top row.
    blocks.push(makeBeam(world, 940, GROUND_Y - 200, 1210, GROUND_Y - 200, 'wood'));
    state.castle = blocks;
    for (const b of blocks) {
      const c = b.pts.map((i) => ({ x: world.particles[i].x, y: world.particles[i].y }));
      state.castleStart.set(b.id, c);
    }
    // The wrecker: a heavy ball on a rope from the crane's jib, pulled back
    // to 40 degrees and released — it swings down and plows the castle.
    // The tower stands clear of the swing arc (x < 558), so nothing blocks it.
    addStatic(world, 400, GROUND_Y, 400, 90); // crane tower
    addStatic(world, 400, 90, 860, 90); // crane jib
    const rope = makeRope(world, 860, 90, 558, 451);
    const ball = makeBall(world, 558, 480, 26, { heavy: true });
    // Tie the ball to the rope's last link.
    const ropeEnd = rope.pts[rope.pts.length - 1];
    const link = addConstraint(world, ropeEnd, ball.pts[0], 30, { kind: 'rigid' });
    world.constraints[link].part = ball.id;
    ball.cons.push(link);
    state.wrecker = { rope, ball };
    state.castleTotal = blocks.length;
  }

  if (mode === 'launch') {
    flags.push(addFlag(world, 1150, GROUND_Y, 'LAND HERE'));
    // The wall to fly over.
    addStatic(world, 980, GROUND_Y, 980, GROUND_Y - 150);
    addStatic(world, 980, GROUND_Y - 150, 1040, GROUND_Y - 150);
    addStatic(world, 1040, GROUND_Y - 150, 1040, GROUND_Y);
    // The ramp.
    addStatic(world, 120, GROUND_Y, 420, GROUND_Y - 130);
    // The launcher spring under the ramp's lip.
    const spring = makeSpring(world, 430, GROUND_Y - 130, 430, GROUND_Y - 210);
    state.launcher = spring;
    // The cart, parked at the ramp's foot.
    state.cart = makeCart(world, 210, GROUND_Y);
  }

  if (mode === 'free') {
    // A small starter yard: a seesaw pinned at its fulcrum, a crate
    // pyramid, loose balls and a wheel.
    const seesaw = makeBeam(world, 180, GROUND_Y - 60, 420, GROUND_Y - 60, 'wood');
    addStatic(world, 300, GROUND_Y, 300, GROUND_Y - 60);
    pinParticle(world, seesaw.pts[1]); // pivot on the post: it rocks, never falls off
    makeBox(world, 610, GROUND_Y - 30, 56, 56, 0, 'wood');
    makeBox(world, 672, GROUND_Y - 30, 56, 56, 0, 'wood');
    makeBox(world, 641, GROUND_Y - 88, 56, 56, 0, 'wood');
    makeBall(world, 900, GROUND_Y - 60, 24);
    makeBall(world, 980, GROUND_Y - 40, 16);
    makeWheel(world, 1100, GROUND_Y - 30, 30);
  }
  return state;
}

// ---------------------------------------------------------------- challenges

function cartCenter(world, state) {
  if (!state.cart) return null;
  const pts = [...state.cart.body.pts];
  let x = 0, y = 0, n = 0;
  for (const i of pts) {
    const p = world.particles[i];
    if (!p || p.dead) continue;
    x += p.x; y += p.y; n++;
  }
  return n ? { x: x / n, y: y / n } : null;
}

export function challengeProgress(world, state, dt) {
  if (state.done) return state;
  if (state.mode === 'bridge') {
    const c = cartCenter(world, state);
    if (c) {
      state.progress = Math.max(0, Math.min(1, (c.x - 300) / (1120 - 300)));
      state.progressLabel = `Cart ${Math.round(c.x)} / 1120 px to the flag`;
      if (c.x > 1080) {
        state.done = true;
        state.stars = 3;
      }
    }
  }
  if (state.mode === 'tower') {
    let top = Infinity;
    for (const part of world.parts) {
      if (!part.alive || part.data?.starter) continue;
      for (const i of part.pts) {
        const p = world.particles[i];
        if (p && !p.dead) top = Math.min(top, p.y);
      }
    }
    if (top < state.skyLine) {
      state.towerHold += dt;
      state.progress = Math.min(1, state.towerHold / 2);
      state.progressLabel = `Holding above the line… ${state.towerHold.toFixed(1)}s / 2s`;
      if (state.towerHold >= 2) { state.done = true; state.stars = 3; }
    } else {
      state.towerHold = 0;
      state.progress = 0;
      state.progressLabel = `Highest part: ${top === Infinity ? '—' : Math.round(top)} px (line: 220)`;
    }
  }
  if (state.mode === 'smash') {
    let down = 0;
    for (const b of state.castle) {
      if (!b.alive) { down++; continue; }
      const start = state.castleStart.get(b.id);
      let moved = false;
      for (let k = 0; k < b.pts.length; k++) {
        const p = world.particles[b.pts[k]];
        if (!p || p.dead) continue;
        const s = start[k];
        if (p.y > GROUND_Y - 10 || Math.hypot(p.x - s.x, p.y - s.y) > 170) { moved = true; break; }
      }
      if (moved) down++;
    }
    state.progress = down / state.castleTotal;
    state.progressLabel = `Castle blocks down: ${down} / ${state.castleTotal} (need 8)`;
    if (down >= 8) { state.done = true; state.stars = down >= 11 ? 3 : 2; }
  }
  if (state.mode === 'launch') {
    const c = cartCenter(world, state);
    if (c) {
      state.progress = Math.max(0, Math.min(1, (c.x - 210) / (1150 - 210)));
      state.progressLabel = `Cart ${Math.round(c.x)} / 1150 px — fly it over the wall`;
      if (c.x > 1100 && c.y > GROUND_Y - 20) {
        state.done = true;
        state.stars = 3;
      }
    }
  }
  return state;
}

// ------------------------------------------------------------ demo presets
// The demo scenes build themselves with the same part factories the player
// uses, then run a small scripted timeline so a screenshot can catch the
// game mid-action. Nothing here is a render trick: it is the game playing.

export function demoPreset(world, state, demo) {
  const t = { at: 0, actions: [] };
  if (demo === 'yard') {
    // A busy yard: an A-frame, a crate pyramid with a steel cap, balls and
    // a wheel at rest, a balloon lifting a ball, a rope swing.
    makeBeam(world, 150, GROUND_Y - 8, 330, GROUND_Y - 8, 'wood');
    const base = makeBeam(world, 200, GROUND_Y - 8, 400, GROUND_Y - 8, 'steel');
    const legL = makeBeam(world, 200, GROUND_Y - 8, 300, GROUND_Y - 140, 'wood');
    const legR = makeBeam(world, 300, GROUND_Y - 140, 400, GROUND_Y - 8, 'wood');
    // Weld the frame into one truss — apex and both feet — so it stands
    // instead of scissoring flat under its own weight.
    addConstraint(world, legL.pts[2], legR.pts[0], 0, { kind: 'rigid' });
    addConstraint(world, legL.pts[0], base.pts[0], 0, { kind: 'rigid' });
    addConstraint(world, legR.pts[2], base.pts[2], 0, { kind: 'rigid' });
    makeBox(world, 640, GROUND_Y - 30, 56, 56, 0, 'wood');
    makeBox(world, 702, GROUND_Y - 30, 56, 56, 0, 'wood');
    makeBox(world, 764, GROUND_Y - 30, 56, 56, 0, 'wood');
    makeBox(world, 671, GROUND_Y - 88, 56, 56, 0, 'wood');
    makeBox(world, 733, GROUND_Y - 88, 56, 56, 0, 'wood');
    makeBox(world, 702, GROUND_Y - 146, 56, 56, 0, 'wood');
    makeBall(world, 950, GROUND_Y - 120, 22);
    makeBall(world, 1010, GROUND_Y - 90, 16);
    makeWheel(world, 1120, GROUND_Y - 30, 30);
    const liftBall = makeBall(world, 560, GROUND_Y - 130, 18);
    // A balloon tied to the ball, lifting it gently off the ground.
    makeBalloon(world, 560, GROUND_Y - 220, liftBall.pts[0]);
    // A rope swing from a short post.
    addStatic(world, 900, 120, 900, 170);
    makeRope(world, 900, 170, 900, 330);
  }
  if (demo === 'smash') {
    // The wrecker is already pulled back at build time: gravity does the rest.
  }
  if (demo === 'launch') {
    // Park the cart on the ramp's lip, pinned so it cannot roll down
    // before the shot, then fire it over the wall.
    // Velocities are per substep (1/120 s): 6 px is ~720 px/s.
    const c = state.cart;
    for (const part of [c.body, ...c.wheels]) {
      for (const i of part.pts) {
        const p = world.particles[i];
        p.x += 160; p.y -= 110;
        p.px = p.x; p.py = p.y;
      }
    }
    const pinned = [c.body.pts[4], ...c.wheels.map((w) => w.pts[0])];
    for (const idx of pinned) pinParticle(world, idx);
    t.actions.push({ at: 0.5, run: () => {
      for (const idx of pinned) unpinParticle(world, idx);
      for (const part of [c.body, ...c.wheels]) {
        for (const i of part.pts) {
          const p = world.particles[i];
          p.px = p.x - 6.25; // ~750 px/s to the right
          p.py = p.y + 5.8; // ~700 px/s up
        }
      }
      const s = state.launcher;
      const top = world.particles[s.pts[1]];
      top.py = top.y + 8; // the spring snaps up as the cart leaves
      state.launched = true;
      state.launchTime = world.time;
    } });
  }
  if (demo === 'bridge') {
    // A half-finished player bridge: beams placed, one more span to go,
    // with the cart waiting at the cliff edge.
    makeBeam(world, 430, GROUND_Y - 10, 560, GROUND_Y - 60, 'wood');
    makeBeam(world, 560, GROUND_Y - 60, 690, GROUND_Y - 30, 'wood');
    makeBeam(world, 430, GROUND_Y - 10, 560, GROUND_Y - 60, 'steel');
    makeBeam(world, 520, GROUND_Y - 10, 520, GROUND_Y - 90, 'wood');
    makeRope(world, 520, GROUND_Y - 90, 640, GROUND_Y - 40);
    makeBall(world, 850, GROUND_Y - 120, 20);
    // The cart waits: no nudge — this shot is the build, not the crossing.
  }
  return t;
}
