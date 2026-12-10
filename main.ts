import { lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier, PLAIN_NAME } from './vendor/makefun-board.ts';

const project = fileURLToPath(new URL('.', import.meta.url));
const images = ['1-board.png', '2-detail.png', '3-filtered.png'];
const caps = {
  text_max_bytes: 65_536,
  screenshots: { max: 4, max_bytes: 512 * 1024 },
  dashboard: { max_files: 400, max_bytes: 4 * 1024 * 1024 },
};

function copyDashboard(source: string, output: string): void {
  mkdirSync(output, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const src = join(source, entry.name);
    const dest = join(output, entry.name);
    if (!PLAIN_NAME.test(entry.name)) throw new Error(`Invalid dashboard name: ${entry.name}`);
    if (entry.isDirectory()) {
      copyDashboard(src, dest);
    } else if (entry.isFile()) {
      writeFileSync(dest, readFileSync(src));
    } else {
      throw new Error(`Dashboard contains an unsupported file: ${entry.name}`);
    }
  }
}

function main(): void {
  const { values } = parseArgs({
    options: {
      input: { type: 'string', default: process.env.MAKEFUN_INPUT_DIR ?? '/input' },
      output: { type: 'string', default: process.env.MAKEFUN_OUTPUT_DIR ?? '/output' },
      preview: { type: 'boolean', default: false },
    },
  });
  const snapshotPath = values.input.endsWith('.json')
    ? values.input
    : join(values.input, 'snapshot.json');
  const output = resolve(values.output);
  if (output === resolve(project)) throw new Error('Choose an output directory apart from the source.');

  const snapshot = parseSnapshot(readFileSync(snapshotPath, 'utf8'));
  const { board, radar } = buildRadar(snapshot);
  const issue = boardIssue(board, snapshot);
  if (issue !== null) throw new Error(issue);

  const boardJson = `${JSON.stringify({ as_of: radar.as_of, rows: board }, null, 2)}\n`;
  if (Buffer.byteLength(boardJson) > 8 * 1024 * 1024) throw new Error('board.json exceeds 8 MiB.');

  process.umask(0o022);
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, 'board.json'), boardJson);
  writeFileSync(join(output, 'data.js'), dataScript(radar));
  copyDashboard(join(project, 'dashboard'), join(output, 'dashboard'));

  if (!values.preview) {
    const screenshotDir = join(output, 'screenshots');
    mkdirSync(screenshotDir, { recursive: true });
    for (const name of images) {
      const source = join(project, 'screenshots', name);
      if (!lstatSync(source).isFile()) throw new Error(`Screenshot must be a regular file: ${name}`);
      writeFileSync(join(screenshotDir, name), readFileSync(source));
    }
    const dossier = buildDossier(output, caps);
    if (dossier.byteLength > 1_572_864) throw new Error('dossier.json exceeds the 1.5 MiB contest cap.');
    writeFileSync(join(output, 'dossier.json'), dossier);
  }

  console.log(`Snapshot ${radar.as_of} · ${board.length} ranked candidates · ${radar.watchlist_size} watchlist · ${radar.live_size} recorded-token protocols`);
  console.log(values.preview ? 'Wrote dashboard preview and board.json.' : 'Wrote dashboard, board.json, screenshots and dossier.json.');
}

try {
  main();
} catch (error) {
  console.error(`Token Launch Radar: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
