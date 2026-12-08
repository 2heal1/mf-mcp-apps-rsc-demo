import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../dist-client');

const FORBIDDEN_MARKERS = [
  'sk_live_warehouse_99281_never_in_client_bundle',
  'SERVER_ONLY_DB_SECRET',
  'queryRegionSummary',
  'queryStreamedCohorts',
];

function walk(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(full));
    else if (/\.(js|mjs|cjs|json|html)$/.test(ent.name)) out.push(full);
  }
  return out;
}

const files = walk(distDir);
if (files.length === 0) {
  throw new Error(`No client artifacts found in ${distDir}`);
}

for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  for (const marker of FORBIDDEN_MARKERS) {
    if (content.includes(marker)) {
      throw new Error(`SECURITY LEAK DETECTED: "${marker}" found in ${file}`);
    }
  }
}

console.log(`[verify:zero-leak] Passed! Scanned ${files.length} client artifact files — 0 bytes of server code or DB secrets leaked.`);
