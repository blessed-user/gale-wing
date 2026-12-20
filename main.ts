// Gale Wing hand-in program (Node 22, standard library only).
// The playable game lives in game/ as plain static files (index.html and its ES modules, plus a
// vendored three.js build and a handful of textures); this program copies game/ and screenshots/
// beside it into the output directory and writes dossier.json with the vendored make.fun library,
// the summary the judge reads. Run it outside the grader with:
//   MAKEFUN_OUTPUT_DIR=out node main.ts
// or play the game locally with:  node serve.ts  (http://localhost:8080)

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outDir, { recursive: true });
cpSync(join(root, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(root, 'screenshots'))) {
  cpSync(join(root, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

try {
  const json = buildDossier(outDir, caps);
  writeFileSync(join(outDir, 'dossier.json'), json);
  console.log(`gale-wing: wrote ${join(outDir, 'dossier.json')} (${json.length} bytes)`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`gale-wing: dossier refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
