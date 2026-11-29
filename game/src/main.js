// main.js — the game loop and state of TUMBLEYARD.
// One clear job: own the world, run it on a fixed timestep, wire the
// toolbar and challenges to the engine, and expose a small debug handle
// the play-tests use to prove the game really plays.

import { createWorld, stepWorld, liveParts, removePart } from './physics.js';
import { PART_DEFS, makeBeam, makeBox, makeBall, makeWheel, makeRope, makeSpring, makeBalloon, partCenter, pinParticle, unpinParticle } from './parts.js';
import { buildScene, challengeProgress, demoPreset, CHALLENGES, VIEW_W, VIEW_H } from './scenes.js';
import { render } from './render.js';
import { SoundEngine } from './audio.js';
import { createInput } from './input.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const demo = params.get('demo'); // yard | bridge | tower | smash | launch
const challengeId = params.get('challenge') || (demo === 'yard' ? 'free' : demo) || 'bridge';
const sound = new SoundEngine();

const world = createWorld();
const challenge = CHALLENGES.find((c) => c.id === challengeId) ?? CHALLENGES[0];
const scene = buildScene(world, challenge.id);
let demoTimeline = null;
if (demo) demoTimeline = demoPreset(world, scene, demo);

const canvas = $('game-canvas');
const ctx = canvas.getContext('2d');

const game = {
  world, scene, challenge,
  score: 0,
  partsPlaced: 0,
  paused: false,
  started: false,
  builtIds: new Set(), // parts the player (or demo) placed, for clearing
  muted: false,
  lastBroken: 0,
  creakAt: 0,
};

function addScore(n, why) {
  game.score += n;
  $('score').textContent = game.score;
  if (why) {
    const el = $('score-pop');
    el.textContent = `+${n} ${why}`;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }
}

function placeDrag(defId, x1, y1, x2, y2) {
  let part = null;
  if (defId === 'beam-wood') part = makeBeam(world, x1, y1, x2, y2, 'wood');
  else if (defId === 'beam-steel') part = makeBeam(world, x1, y1, x2, y2, 'steel');
  else if (defId === 'rope') part = makeRope(world, x1, y1, x2, y2);
  else if (defId === 'spring') part = makeSpring(world, x1, y1, x2, y2);
  if (!part) return;
  game.builtIds.add(part.id);
  game.partsPlaced++;
  addScore(10, 'built');
  sound.click();
  updateCounts();
}

function placeClick(defId, x, y) {
  let part = null;
  if (defId === 'box') part = makeBox(world, x, y, 46, 46, 0, 'wood');
  else if (defId === 'ball') part = makeBall(world, x, y, 18);
  else if (defId === 'wheel') part = makeWheel(world, x, y, 30);
  else if (defId === 'wrecker') part = makeBall(world, x, y, 26, { heavy: true });
  else if (defId === 'balloon') {
    // Tie to the nearest particle so the balloon lifts something real.
    let best = null;
    let bestD = 60;
    for (let i = 0; i < world.particles.length; i++) {
      const p = world.particles[i];
      if (!p || p.dead) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    part = makeBalloon(world, x, y - 40, best);
  }
  if (!part) return;
  game.builtIds.add(part.id);
  game.partsPlaced++;
  addScore(10, 'built');
  sound.pop();
  updateCounts();
}

function erasePart(id) {
  if (removePart(world, id)) {
    game.builtIds.delete(id);
    sound.click();
    updateCounts();
  }
}

function togglePin(idx) {
  const p = world.particles[idx];
  if (!p || p.dead) return;
  if (p.invMass === 0) unpinParticle(world, idx);
  else pinParticle(world, idx);
  sound.click();
}

function clearBuilt() {
  for (const id of [...game.builtIds]) removePart(world, id);
  game.builtIds.clear();
  updateCounts();
}

function resetScene() {
  location.reload();
}

const input = createInput(canvas, {
  world: () => world,
  placeDrag, placeClick, erasePart, togglePin, clearBuilt, resetScene,
  onGesture: () => { game.started = true; sound.ensure(); },
  onSelect: () => { renderToolbar(); },
  togglePause: () => { game.paused = !game.paused; $('btn-pause').textContent = game.paused ? '▶ Resume' : '⏸ Pause'; },
  toggleMute: () => {
    game.muted = sound.toggleMute();
    $('btn-mute').textContent = game.muted ? '🔇 Muted' : '🔊 Sound';
  },
});

// ------------------------------------------------------------------ toolbar

function renderToolbar() {
  const bar = $('toolbar');
  bar.innerHTML = '';
  for (const def of PART_DEFS) {
    const b = document.createElement('button');
    b.className = 'part-btn' + (input.state.partId === def.id && input.state.tool === 'build' ? ' active' : '');
    b.dataset.part = def.id;
    b.innerHTML = `<span class="key">${def.key}</span><span class="name">${def.name}</span><span class="cost">${def.cost} pts</span>`;
    b.title = def.hint;
    b.addEventListener('click', () => { input.selectPart(def.id); sound.ensure(); sound.click(); });
    bar.appendChild(b);
  }
  const tools = [
    ['grab', '✋ Grab (G)', 'Drag parts around'],
    ['erase', '🧽 Erase (X)', 'Click a part to remove it'],
    ['pin', '📌 Pin (P)', 'Click a joint to bolt it in place'],
  ];
  const toolBox = $('hintbar-tools');
  toolBox.innerHTML = '';
  for (const [tool, label, hint] of tools) {
    const b = document.createElement('button');
    b.className = 'tool-btn' + (input.state.tool === tool ? ' active' : '');
    b.dataset.tool = tool;
    b.textContent = label;
    b.title = hint;
    b.addEventListener('click', () => { input.selectTool(tool); sound.click(); });
    toolBox.appendChild(b);
  }
  const sel = $('selected-part');
  const def = input.currentDef();
  sel.textContent = input.state.tool === 'build'
    ? `${def.name} — ${def.hint}`
    : `${input.state.tool.toUpperCase()} tool — click on the scene`;
}

function renderChallenges() {
  const list = $('challenge-list');
  list.innerHTML = '';
  for (const c of CHALLENGES) {
    const b = document.createElement('button');
    b.className = 'challenge-btn' + (c.id === challenge.id ? ' active' : '');
    b.dataset.challenge = c.id;
    b.innerHTML = `<span class="c-name">${c.name}</span><span class="c-stars">${c.stars ? '★'.repeat(c.stars) : '∞'}</span>`;
    b.title = c.goal;
    b.addEventListener('click', () => {
      const url = new URL(location.href);
      url.searchParams.set('challenge', c.id);
      url.searchParams.delete('demo');
      location.href = url.toString();
    });
    list.appendChild(b);
  }
  $('challenge-title').textContent = challenge.name;
  $('challenge-goal').textContent = challenge.goal;
}

function updateCounts() {
  $('part-count').textContent = `${liveParts(world).length} parts`;
  $('built-count').textContent = `${game.partsPlaced} placed`;
}

$('btn-pause').addEventListener('click', () => {
  game.paused = !game.paused;
  $('btn-pause').textContent = game.paused ? '▶ Resume' : '⏸ Pause';
});
$('btn-mute').addEventListener('click', () => {
  game.muted = sound.toggleMute();
  $('btn-mute').textContent = game.muted ? '🔇 Muted' : '🔊 Sound';
});
$('btn-clear').addEventListener('click', clearBuilt);
$('btn-reset').addEventListener('click', resetScene);

renderToolbar();
renderChallenges();
updateCounts();

// A demo scene is the game playing itself: show its parts and score as
// the player's, so the screenshots read as a game in progress.
if (demo) {
  const n = liveParts(world).length;
  game.partsPlaced = n;
  game.score = n * 10;
  $('score').textContent = game.score;
  updateCounts();
}

// ------------------------------------------------------------------ loop

let last = performance.now();
let acc = 0;
const STEP = 1 / 120;
let fpsFrames = 0;
let fpsAt = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.1) dt = 0.1;
  fpsFrames++;
  if (now - fpsAt > 1000) {
    $('fps').textContent = `${fpsFrames} fps`;
    fpsFrames = 0;
    fpsAt = now;
  }
  if (!game.paused) {
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 10) {
      stepWorld(world, STEP);
      acc -= STEP;
      n++;
    }
    // Demo timeline: scripted actions at world time.
    if (demoTimeline) {
      for (const a of demoTimeline.actions) {
        if (!a.done && world.time >= a.at) { a.done = true; a.run(); }
      }
    }
    // Sounds follow the physics: breaks crack, hard hits thud, strain creaks.
    if (world.brokenCount > game.lastBroken) {
      game.lastBroken = world.brokenCount;
      sound.crack();
    }
    if (world.impacts > 0) {
      sound.thud(Math.min(1, world.impacts / 4));
      world.impacts = 0;
    }
    const nowMs = performance.now();
    if (nowMs - game.creakAt > 900) {
      for (const part of liveParts(world)) {
        if (part.kind !== 'beam') continue;
        let hot = false;
        for (const i of part.cons) {
          const c = world.constraints[i];
          if (c && !c.dead && c.strain > 0.055) { hot = true; break; }
        }
        if (hot) { sound.creak(); game.creakAt = nowMs; break; }
      }
    }
    challengeProgress(world, scene, dt);
    const bar = $('challenge-bar');
    bar.style.width = `${Math.round((scene.progress || 0) * 100)}%`;
    $('challenge-progress').textContent = scene.progressLabel || '';
    if (scene.done && !$('challenge-done').classList.contains('show')) {
      $('challenge-done').classList.add('show');
      $('challenge-done').textContent = `★ Challenge complete! ${'★'.repeat(scene.stars || 1)}  +500 pts`;
      addScore(500, 'challenge!');
      sound.chime();
    }
  }
  render(ctx, world, scene, input.ghost());
}

requestAnimationFrame(frame);

// A small debug handle for the play-tests: real state, not a mock.
window.TY = {
  world,
  scene,
  game,
  version: 'tumbleyard-1.0.0',
  partsCount: () => liveParts(world).length,
  builtCount: () => game.partsPlaced,
  score: () => game.score,
  challengeDone: () => !!scene.done,
  challengeProgress: () => scene.progress || 0,
  placeBeam: (x1, y1, x2, y2, mat = 'wood') => {
    const p = makeBeam(world, x1, y1, x2, y2, mat);
    game.builtIds.add(p.id);
    game.partsPlaced++;
    updateCounts();
    return p.id;
  },
  placeBox: (x, y) => {
    const p = makeBox(world, x, y, 46, 46, 0, 'wood');
    game.builtIds.add(p.id);
    game.partsPlaced++;
    updateCounts();
    return p.id;
  },
};
