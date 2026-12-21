import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000
};

try {
  mkdirSync(outDir, { recursive: true });

  const gameSrc = join(repoRoot, 'game');
  if (existsSync(gameSrc)) {
    cpSync(gameSrc, join(outDir, 'game'), { recursive: true });
  }

  const shotsSrc = join(repoRoot, 'screenshots');
  if (existsSync(shotsSrc)) {
    cpSync(shotsSrc, join(outDir, 'screenshots'), { recursive: true });
  }

  const dossier = buildDossier(outDir, caps);
  const json = JSON.stringify(dossier, null, 2);
  const dossierPath = join(outDir, 'dossier.json');
  writeFileSync(dossierPath, json, 'utf8');

  console.log(`dossier.json written: ${Buffer.byteLength(json, 'utf8')} bytes`);
} catch (error) {
  if (error instanceof DossierError) {
    console.error(error.message);
    process.exitCode = 1;
  } else {
    throw error;
  }
}
