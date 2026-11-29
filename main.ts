// main.ts — the entrypoint that hands TUMBLEYARD in.
// One clear job: copy game/ and screenshots/ into the output directory
// and write the dossier the kit's library builds from them, byte for byte.
// Standard library only. It never deletes the output directory itself:
// it clears what is inside it, so a root-owned output folder in a sticky
// parent still works, then writes the same bytes on every run.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildDossier } from './vendor/makefun-game.ts';

const REPO_ROOT = resolve(import.meta.dirname);
const OUT = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

function clearInside(dir: string): void {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
    return;
  }
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

function main(): void {
  clearInside(OUT);
  cpSync(join(REPO_ROOT, 'game'), join(OUT, 'game'), { recursive: true });
  cpSync(join(REPO_ROOT, 'screenshots'), join(OUT, 'screenshots'), { recursive: true });
  const dossier = buildDossier(OUT, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 48 * 1024 * 1024,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(OUT, 'dossier.json'), dossier);
  console.log(`wrote ${OUT} (dossier ${dossier.length} bytes)`);
}

main();
