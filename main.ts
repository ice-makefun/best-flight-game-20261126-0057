// Skylark Courier — the entry program (Node 22, standard library only).
//
// This program hands the game in: it takes the static game files and the
// screenshots out of this repository, lays them down in the output directory
// the grader hands it, and writes the dossier there with the vendored
// make.fun library, which is the summary the judge reads. It runs twice in
// the grader and both runs must write the same bytes, so it copies files and
// writes the dossier and does nothing time- or environment-dependent.
//
// Run it locally like this:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// With no MAKEFUN_OUTPUT_DIR set it writes to /output, as the grader does.

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

// The repository's own directory, whatever the working directory is.
const repoRoot = fileURLToPath(new URL('.', import.meta.url));
// The grader's output directory, or the local stand-in for it.
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outputDir, { recursive: true });

// Clear anything a previous run left behind, so a re-run into the same
// directory writes exactly this repository's files and nothing stale: the
// grader runs the program twice and both runs must write the same bytes.
rmSync(join(outputDir, 'game'), { recursive: true, force: true });
rmSync(join(outputDir, 'screenshots'), { recursive: true, force: true });
rmSync(join(outputDir, 'dossier.json'), { force: true });

// The game itself: every static file under game/, index.html at its root.
cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });

// The screenshots: 3 or 4 real renders of the game's own code, the first by
// name the cover. They may be absent while the entry is still being built;
// the dossier builder then refuses, which is the honest answer.
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), {
    recursive: true,
  });
}

// The dossier, written by the vendored library from exactly what was just
// copied, under the competition gate's own caps: only text_max_bytes shapes
// the bytes; the other caps refuse an entry the scorer would refuse (more
// than 4 screenshots or one over 256 KiB; more than 993 files in game/ or
// 48 MiB of game files in all, or a path under game/ over 1000 bytes).
writeFileSync(
  join(outputDir, 'dossier.json'),
  buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);
