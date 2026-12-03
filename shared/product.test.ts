import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { APP_ID, DATA_DIR_NAME, PACKAGE_NAME, PRODUCT_NAME } from './product.ts';

const root = path.resolve(import.meta.dirname, '..');
const read = (relative: string) => readFileSync(path.join(root, relative), 'utf8');

const tauriConfig = JSON.parse(read('src-tauri/tauri.conf.json')) as { productName: string; identifier: string; mainBinaryName: string };
const cargoToml = read('src-tauri/Cargo.toml');
const libRs = read('src-tauri/src/lib.rs');
const tokens = read('src/design/tokens.css');

/** The `name = "..."` of the [package] table, which ends at the next table header. */
const cargoPackageName = () => {
  const table = /^\[package\]\r?\n([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(cargoToml)?.[1] ?? '';
  return /^name = "(.+)"$/m.exec(table)?.[1];
};

/** The value of `pub const <name>: &str = "...";` in lib.rs. */
const rustConst = (name: string) => new RegExp(`pub const ${name}: &str = "(.+)";`).exec(libRs)?.[1];

/** The `--color-bg` of the first `:root {` block of the design tokens. */
const rootBackground = () => {
  const open = tokens.indexOf(':root {');
  const block = tokens.slice(open, tokens.indexOf('\n}', open));
  return /--color-bg:\s*([^;]+);/.exec(block)?.[1]?.trim();
};

describe('product identity', () => {
  it('is defined once in shared/product.ts with the fixed values', () => {
    assert.strictEqual(PRODUCT_NAME, 'TheCompany');
    assert.strictEqual(APP_ID, 'io.github.ilpanich.thecompany');
    assert.strictEqual(DATA_DIR_NAME, '.thecompany');
    assert.strictEqual(PACKAGE_NAME, 'thecompany');
  });

  it('keeps APP_ID lowercase (it keys the Wayland app id and the keyring entries)', () => {
    assert.strictEqual(APP_ID, APP_ID.toLowerCase());
  });

  it('derives the package name from the product name, lowercased', () => {
    assert.strictEqual(PACKAGE_NAME, PRODUCT_NAME.toLowerCase());
  });

  it('is mirrored byte for byte in tauri.conf.json', () => {
    assert.strictEqual(tauriConfig.productName, PRODUCT_NAME);
    assert.strictEqual(tauriConfig.identifier, APP_ID);
    assert.strictEqual(tauriConfig.mainBinaryName, PACKAGE_NAME);
  });

  it('is mirrored byte for byte in src-tauri/Cargo.toml', () => {
    assert.strictEqual(cargoPackageName(), PACKAGE_NAME);
  });

  it('is mirrored byte for byte in src-tauri/src/lib.rs', () => {
    assert.strictEqual(rustConst('PRODUCT_NAME'), PRODUCT_NAME);
    assert.strictEqual(rustConst('APP_ID'), APP_ID);
    assert.strictEqual(rustConst('DATA_DIR_NAME'), DATA_DIR_NAME);
  });
});

describe('window background has a single source', () => {
  it('is --color-bg of the first :root block of src/design/tokens.css, a six-digit hex colour', () => {
    assert.match(rootBackground() ?? '', /^#[0-9a-fA-F]{6}$/);
  });

  it('is embedded and read by the Rust shell instead of being written there', () => {
    assert.ok(libRs.includes('include_str!("../../src/design/tokens.css")'), 'lib.rs must embed src/design/tokens.css');
    assert.ok(libRs.includes('"--color-bg"'), 'lib.rs must read --color-bg');
  });

  it('has no quoted hex colour in shared/product.ts, the Rust shell sources, build.rs or tauri.conf.json', () => {
    const rustSources = readdirSync(path.join(root, 'src-tauri/src')).filter((file) => file.endsWith('.rs')).map((file) => `src-tauri/src/${file}`);
    const files = ['shared/product.ts', ...rustSources, 'src-tauri/build.rs', 'src-tauri/tauri.conf.json'];
    const hits: string[] = [];
    for (const file of files) {
      read(file).split('\n').forEach((line, index) => {
        if (/["']#[0-9a-fA-F]{3,8}["']/.test(line)) hits.push(`${file}:${index + 1}`);
      });
    }
    assert.deepEqual(hits, []);
  });
});
