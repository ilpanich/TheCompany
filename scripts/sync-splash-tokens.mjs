// Copies src/design/tokens.css into the splash page (src-tauri/splash/tokens.css), byte for byte, so the splash takes its
// colours from the one source and src/design/splash.test.ts can check that the copy has not drifted.
// Usage: node scripts/sync-splash-tokens.mjs [destination]   (the destination is for tests; the default is the splash copy)
import { copyFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const source = path.join(root, 'src', 'design', 'tokens.css');
const target = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'src-tauri', 'splash', 'tokens.css');

copyFileSync(source, target);
console.log(`${path.relative(root, source)} -> ${path.relative(root, target)}`);
