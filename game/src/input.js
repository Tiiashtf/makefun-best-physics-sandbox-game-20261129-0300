// input.js — the player's hands in TUMBLEYARD.
// One clear job: turn mouse drags and key presses into game actions
// (place a part, grab a particle, erase a part, pin a joint) and keep the
// ghost preview the renderer draws. It owns no physics and no scoring.

import { PART_DEFS } from './parts.js';
import { particleAt, partAt } from './physics.js';

const DRAG_PARTS = new Set(['beam-wood', 'beam-steel', 'rope', 'spring']);

export function createInput(canvas, hooks) {
  const state = {
    tool: 'build',
    partId: 'beam-wood',
    drag: null, // {x1, y1, x2, y2}
    grabIdx: null,
    mouse: { x: 0, y: 0, down: false },
  };

  function toWorld(ev) {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((ev.clientX - r.left) / r.width) * 1280,
      y: ((ev.clientY - r.top) / r.height) * 720,
    };
  }

  function currentDef() {
    return PART_DEFS.find((d) => d.id === state.partId) ?? PART_DEFS[0];
  }

  function selectPart(id) {
    if (!PART_DEFS.some((d) => d.id === id)) return;
    state.partId = id;
    state.tool = 'build';
    hooks.onSelect?.();
  }

  function selectTool(tool) {
    state.tool = tool;
    state.drag = null;
    state.grabIdx = null;
    hooks.onSelect?.();
  }

  canvas.addEventListener('pointerdown', (ev) => {
    hooks.onGesture?.();
    canvas.setPointerCapture(ev.pointerId);
    const p = toWorld(ev);
    state.mouse = { x: p.x, y: p.y, down: true };
    if (state.tool === 'grab') {
      const idx = particleAt(hooks.world(), p.x, p.y, 30);
      if (idx !== null) state.grabIdx = idx;
      return;
    }
    if (state.tool === 'erase') {
      const part = partAt(hooks.world(), p.x, p.y, 34);
      if (part) hooks.erasePart?.(part.id);
      return;
    }
    if (state.tool === 'pin') {
      const idx = particleAt(hooks.world(), p.x, p.y, 26);
      if (idx !== null) hooks.togglePin?.(idx);
      return;
    }
    // Build tool.
    const def = currentDef();
    if (DRAG_PARTS.has(def.id)) {
      state.drag = { x1: p.x, y1: p.y, x2: p.x, y2: p.y };
    } else {
      hooks.placeClick?.(def.id, p.x, p.y);
    }
  });

  canvas.addEventListener('pointermove', (ev) => {
    const p = toWorld(ev);
    state.mouse.x = p.x;
    state.mouse.y = p.y;
    if (state.drag) {
      state.drag.x2 = p.x;
      state.drag.y2 = p.y;
    }
    if (state.grabIdx !== null) {
      const world = hooks.world();
      const pt = world.particles[state.grabIdx];
      if (pt && !pt.dead) {
        // Verlet drag: move the particle and its history together so it
        // follows the cursor without gaining phantom velocity.
        pt.x = p.x; pt.y = p.y;
        pt.px = p.x; pt.py = p.y;
      }
    }
  });

  function endPointer() {
    state.mouse.down = false;
    if (state.drag) {
      const d = state.drag;
      state.drag = null;
      const len = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
      if (len >= 18) hooks.placeDrag?.(currentDef().id, d.x1, d.y1, d.x2, d.y2);
    }
    state.grabIdx = null;
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  window.addEventListener('keydown', (ev) => {
    if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
    const def = PART_DEFS.find((d) => d.key === ev.key);
    if (def) { selectPart(def.id); return; }
    switch (ev.key.toLowerCase()) {
      case ' ': ev.preventDefault(); hooks.togglePause?.(); break;
      case 'g': selectTool('grab'); break;
      case 'x': selectTool('erase'); break;
      case 'p': selectTool('pin'); break;
      case 'v': selectTool('build'); break;
      case 'c': hooks.clearBuilt?.(); break;
      case 'm': hooks.toggleMute?.(); break;
      case 'r': hooks.resetScene?.(); break;
      default: break;
    }
  });

  function ghost() {
    if (state.drag) {
      const def = currentDef();
      const d = state.drag;
      const len = Math.round(Math.hypot(d.x2 - d.x1, d.y2 - d.y1));
      return {
        kind: def.id.includes('beam') ? 'beam' : def.id,
        x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2,
        label: `${def.name} · ${len}px`,
      };
    }
    if (state.tool === 'build' && !DRAG_PARTS.has(state.partId)) {
      const def = currentDef();
      const r = def.id === 'wheel' ? 30 : def.id === 'ball' || def.id === 'wrecker' ? 18 : 26;
      return {
        kind: def.id, x1: state.mouse.x, y1: state.mouse.y,
        r, label: def.name,
      };
    }
    return null;
  }

  return { state, selectPart, selectTool, currentDef, ghost };
}
