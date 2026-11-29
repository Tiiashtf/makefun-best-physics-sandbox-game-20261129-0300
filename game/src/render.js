// render.js — everything the player sees of TUMBLEYARD.
// One clear job: paint the sky, the terrain, every part and every effect
// onto the canvas, with materials that read at a glance and strain that
// shows before a beam snaps. All art is drawn in code: no image files.

import { GROUND_Y } from './scenes.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20261129);
const CLOUDS = Array.from({ length: 7 }, (_, i) => ({
  x: rand() * 1400, y: 40 + rand() * 130, s: 0.7 + rand() * 0.9, v: 4 + rand() * 7,
}));
const HILLS = [
  { base: 560, amp: 46, freq: 0.004, color: '#a8c69a' },
  { base: 600, amp: 34, freq: 0.007, color: '#8fb381' },
];

function lerpColor(c1, c2, t) {
  return `rgb(${Math.round(c1[0] + (c2[0] - c1[0]) * t)},${Math.round(c1[1] + (c2[1] - c1[1]) * t)},${Math.round(c1[2] + (c2[2] - c1[2]) * t)})`;
}

const WOOD = [176, 132, 82];
const WOOD_DARK = [120, 84, 44];
const STEEL = [140, 152, 168];
const STEEL_DARK = [96, 108, 126];
const HOT = [214, 48, 32];

export function partStrain(world, part) {
  let s = 0;
  for (const i of part.cons) {
    const c = world.constraints[i];
    if (c && !c.dead) s = Math.max(s, c.strain || 0);
  }
  return s;
}

function drawSky(ctx, world) {
  const g = ctx.createLinearGradient(0, 0, 0, 720);
  g.addColorStop(0, '#7ec3ee');
  g.addColorStop(0.55, '#bfe3f7');
  g.addColorStop(1, '#fdf3d0');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1280, 720);
  // Sun.
  ctx.save();
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath(); ctx.arc(1120, 90, 44, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255, 243, 176, 0.35)';
  ctx.beginPath(); ctx.arc(1120, 90, 64, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // Clouds drift slowly.
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  for (const c of CLOUDS) {
    const cx = ((c.x + world.time * c.v) % 1500) - 110;
    ctx.beginPath();
    ctx.ellipse(cx, c.y, 52 * c.s, 20 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 34 * c.s, c.y + 6, 36 * c.s, 15 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 36 * c.s, c.y + 7, 32 * c.s, 13 * c.s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant hills.
  for (const h of HILLS) {
    ctx.fillStyle = h.color;
    ctx.beginPath();
    ctx.moveTo(0, 720);
    for (let x = 0; x <= 1280; x += 16) {
      ctx.lineTo(x, h.base + Math.sin(x * h.freq) * h.amp);
    }
    ctx.lineTo(1280, 720);
    ctx.closePath();
    ctx.fill();
  }
}

function drawGround(ctx, world) {
  for (const s of world.statics) {
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const len = Math.hypot(dx, dy);
    const horizontal = Math.abs(dy) < 2;
    if (horizontal && Math.abs(s.y1 - GROUND_Y) < 2 && len > 100) {
      // Dirt with a grassy top, filled down to the bottom of the screen.
      ctx.fillStyle = '#8a5a33';
      ctx.fillRect(Math.min(s.x1, s.x2), s.y1, len, 720 - s.y1);
      ctx.fillStyle = '#6f4525';
      for (let x = Math.min(s.x1, s.x2) + 12; x < Math.max(s.x1, s.x2); x += 34) {
        ctx.fillRect(x, s.y1 + 26, 5, 5);
        ctx.fillRect(x + 16, s.y1 + 52, 4, 4);
      }
      ctx.fillStyle = '#5da244';
      ctx.fillRect(Math.min(s.x1, s.x2), s.y1 - 6, len, 12);
      ctx.fillStyle = '#79bd58';
      ctx.fillRect(Math.min(s.x1, s.x2), s.y1 - 6, len, 4);
    } else if (horizontal && len > 40) {
      // A platform: stone slab.
      ctx.strokeStyle = '#9a938a';
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
      ctx.strokeStyle = '#c9c2b8';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(s.x1, s.y1 - 3); ctx.lineTo(s.x2, s.y2 - 3); ctx.stroke();
    } else {
      // A post, wall or crane arm: timber.
      ctx.strokeStyle = '#7a5230';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
      ctx.strokeStyle = '#a87c4e';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
    }
  }
}

function drawFlag(ctx, flag, world) {
  const wave = Math.sin(world.time * 3 + flag.x * 0.05) * 4;
  ctx.strokeStyle = '#5a3d22';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(flag.x, flag.y + 64); ctx.lineTo(flag.x, flag.y); ctx.stroke();
  ctx.fillStyle = '#e8483f';
  ctx.beginPath();
  ctx.moveTo(flag.x, flag.y);
  ctx.lineTo(flag.x + 44, flag.y + 8 + wave);
  ctx.lineTo(flag.x, flag.y + 18);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#333';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(flag.label, flag.x - 6, flag.y + 84);
}

function beamPath(ctx, a, b, w) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  // A beam whose ends collapsed onto one point has no direction to draw.
  if (len < 1) return null;
  const nx = (-dy / len) * w / 2;
  const ny = (dx / len) * w / 2;
  ctx.beginPath();
  ctx.moveTo(a.x + nx, a.y + ny);
  ctx.lineTo(b.x + nx, b.y + ny);
  ctx.lineTo(b.x - nx, b.y - ny);
  ctx.lineTo(a.x - nx, a.y - ny);
  ctx.closePath();
}

function drawBeam(ctx, world, part) {
  const [ai, mi, bi] = part.pts;
  const a = world.particles[ai];
  const b = world.particles[bi];
  const m = world.particles[mi];
  if (!a || !b || a.dead || b.dead) return;
  const strain = partStrain(world, part);
  const hot = Math.min(1, strain / 0.08);
  const w = part.data.width;
  const base = part.mat === 'steel' ? STEEL : WOOD;
  const dark = part.mat === 'steel' ? STEEL_DARK : WOOD_DARK;
  ctx.fillStyle = hot > 0.15 ? lerpColor(base, HOT, hot) : `rgb(${base[0]},${base[1]},${base[2]})`;
  if (beamPath(ctx, a, b, w) === null) return;
  ctx.fill();
  // Grain / rivet line down the middle.
  ctx.strokeStyle = `rgba(${dark[0]},${dark[1]},${dark[2]},0.7)`;
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  if (part.mat === 'steel') {
    ctx.fillStyle = `rgb(${dark[0]},${dark[1]},${dark[2]})`;
    for (const p of [a, m, b]) {
      if (!p || p.dead) continue;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    // Wood end caps.
    ctx.fillStyle = `rgb(${dark[0]},${dark[1]},${dark[2]})`;
    for (const p of [a, b]) {
      ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill();
    }
  }
  // A hot beam glows at its ends.
  if (hot > 0.4) {
    ctx.fillStyle = `rgba(255,90,40,${(hot - 0.4) * 0.9})`;
    ctx.beginPath(); ctx.arc(a.x, a.y, 7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(b.x, b.y, 7, 0, Math.PI * 2); ctx.fill();
  }
}

function drawBox(ctx, world, part) {
  // The first four particles are the corners; the fifth is the centre,
  // which keeps crates solid but is never drawn.
  const pts = part.pts.slice(0, 4).map((i) => world.particles[i]).filter((p) => p && !p.dead);
  if (pts.length < 3) return;
  ctx.fillStyle = '#c98f4e';
  ctx.strokeStyle = '#8a5f2c';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Cross planks.
  ctx.strokeStyle = 'rgba(138,95,44,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(pts[2].x, pts[2].y);
  ctx.moveTo(pts[1].x, pts[1].y); ctx.lineTo(pts[3].x, pts[3].y);
  ctx.stroke();
}

function drawBall(ctx, world, part) {
  const p = world.particles[part.pts[0]];
  if (!p || p.dead) return;
  const r = part.data.r;
  const g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, r * 0.15, p.x, p.y, r);
  if (part.data.heavy) {
    g.addColorStop(0, '#8d99a8');
    g.addColorStop(1, '#39424e');
  } else {
    g.addColorStop(0, '#ff8a7a');
    g.addColorStop(1, '#d63a2c');
  }
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
  // A highlight and a stripe so spin reads.
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.arc(p.x - r * 0.35, p.y - r * 0.4, r * 0.22, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.62, 0.4, 2.2); ctx.stroke();
  if (part.data.heavy) {
    ctx.fillStyle = '#ffd34d';
    ctx.font = `bold ${Math.round(r * 0.8)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', p.x, p.y + 1);
    ctx.textBaseline = 'alphabetic';
  }
}

function drawWheel(ctx, world, part) {
  const hub = world.particles[part.pts[0]];
  if (!hub || hub.dead) return;
  const r = part.data.r;
  ctx.fillStyle = '#2e3138';
  ctx.beginPath(); ctx.arc(hub.x, hub.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#17191d';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(hub.x, hub.y, r - 2, 0, Math.PI * 2); ctx.stroke();
  // Spokes from the hub to the rim particles.
  ctx.strokeStyle = '#c8ccd4';
  ctx.lineWidth = 3;
  for (let i = 1; i < part.pts.length; i++) {
    const q = world.particles[part.pts[i]];
    if (!q || q.dead) continue;
    ctx.beginPath(); ctx.moveTo(hub.x, hub.y); ctx.lineTo(q.x, q.y); ctx.stroke();
  }
  ctx.fillStyle = '#e8b64c';
  ctx.beginPath(); ctx.arc(hub.x, hub.y, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7a5a1d';
  ctx.beginPath(); ctx.arc(hub.x, hub.y, 3, 0, Math.PI * 2); ctx.fill();
}

function drawRope(ctx, world, part) {
  ctx.strokeStyle = '#9a6b35';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  let started = false;
  for (const i of part.pts) {
    const p = world.particles[i];
    if (!p || p.dead) continue;
    if (!started) { ctx.moveTo(p.x, p.y); started = true; }
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
}

function drawSpring(ctx, world, part) {
  const a = world.particles[part.pts[0]];
  const b = world.particles[part.pts[1]];
  if (!a || !b || a.dead || b.dead) return;
  const coils = 7;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  ctx.strokeStyle = '#5f7086';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  for (let i = 1; i < coils * 2; i++) {
    const t = i / (coils * 2);
    const off = (i % 2 === 0 ? 1 : -1) * 9;
    ctx.lineTo(a.x + dx * t + nx * off, a.y + dy * t + ny * off);
  }
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.fillStyle = '#39424e';
  for (const p of [a, b]) {
    ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fill();
  }
}

function drawBalloon(ctx, world, part) {
  const p = world.particles[part.pts[0]];
  if (!p || p.dead) return;
  // String to whatever it is tied to.
  const c = world.constraints.find((cc) => cc.part === part.id && !cc.dead);
  if (c) {
    const q = world.particles[c.a === part.pts[0] ? c.b : c.a];
    if (q && !q.dead) {
      ctx.strokeStyle = '#7a5230';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(p.x, p.y + 18); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
  }
  const wobble = Math.sin(world.time * 2 + p.x * 0.02) * 3;
  const g = ctx.createRadialGradient(p.x - 6 + wobble, p.y - 8, 3, p.x, p.y, 24);
  g.addColorStop(0, '#ff9d9d');
  g.addColorStop(1, '#d92b2b');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(p.x + wobble, p.y, 20, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b31d1d';
  ctx.beginPath();
  ctx.moveTo(p.x + wobble - 6, p.y + 22);
  ctx.lineTo(p.x + wobble + 6, p.y + 22);
  ctx.lineTo(p.x + wobble, p.y + 30);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.beginPath(); ctx.ellipse(p.x - 7 + wobble, p.y - 9, 5, 8, -0.4, 0, Math.PI * 2); ctx.fill();
}

function drawEffects(ctx, world) {
  for (const e of world.effects) {
    const a = Math.max(0, e.life / e.maxLife);
    if (e.kind === 'dust') {
      ctx.fillStyle = `rgba(190,170,140,${a * 0.55})`;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2); ctx.fill();
    } else if (e.kind === 'splinter') {
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(e.rot);
      ctx.fillStyle = `rgba(120,84,44,${a})`;
      ctx.fillRect(-e.size / 2, -1.5, e.size, 3);
      ctx.restore();
    }
  }
}

function drawGhost(ctx, ghost) {
  if (!ghost) return;
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = '#1d6fd1';
  ctx.fillStyle = 'rgba(29,111,209,0.18)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  if (ghost.kind === 'beam' || ghost.kind === 'rope' || ghost.kind === 'spring') {
    ctx.beginPath();
    ctx.moveTo(ghost.x1, ghost.y1);
    ctx.lineTo(ghost.x2, ghost.y2);
    ctx.stroke();
  } else {
    const r = ghost.r ?? 24;
    ctx.beginPath(); ctx.arc(ghost.x1, ghost.y1, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle = '#1d6fd1';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(ghost.label ?? '', ghost.x2 ?? ghost.x1, (ghost.y2 ?? ghost.y1) - 10);
  ctx.restore();
}

export function render(ctx, world, scene, ghost) {
  ctx.save();
  if (world.shake > 0.5) {
    ctx.translate((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake);
  }
  drawSky(ctx, world);
  drawGround(ctx, world);
  // The sky line for the tower challenge.
  if (scene?.mode === 'tower') {
    ctx.strokeStyle = 'rgba(214,48,32,0.85)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.beginPath(); ctx.moveTo(40, scene.skyLine); ctx.lineTo(1240, scene.skyLine); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#d63020';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('SKY LINE — build above this', 48, scene.skyLine - 10);
  }
  if (scene) for (const f of scene.flags) drawFlag(ctx, f, world);
  for (const part of world.parts) {
    if (!part.alive) continue;
    if (part.kind === 'beam') drawBeam(ctx, world, part);
    else if (part.kind === 'box') drawBox(ctx, world, part);
    else if (part.kind === 'ball') drawBall(ctx, world, part);
    else if (part.kind === 'wheel') drawWheel(ctx, world, part);
    else if (part.kind === 'rope') drawRope(ctx, world, part);
    else if (part.kind === 'spring') drawSpring(ctx, world, part);
    else if (part.kind === 'balloon') drawBalloon(ctx, world, part);
  }
  // Pinned particles get a bolt.
  ctx.fillStyle = '#3a3f47';
  for (const p of world.particles) {
    if (p.dead || p.invMass !== 0) continue;
    ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.stroke();
  }
  drawEffects(ctx, world);
  drawGhost(ctx, ghost);
  ctx.restore();
}
