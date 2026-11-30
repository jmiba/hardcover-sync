import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'));
const version = process.argv[2] ?? manifest.version;
assert.match(version, /^\d+\.\d+\.\d+$/);
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
for (const value of [manifest.version, pkg.version, lock.version, lock.packages[''].version]) assert.equal(value, version);
const names = ['main.js', 'manifest.json', 'styles.css'];
for (const name of names) assert.ok(statSync(name).size > 0, name);
const bundle = readFileSync('main.js', 'utf8');
const imports = [...bundle.matchAll(/require\("([^"]+)"\)/g)].map(match => match[1]);
assert.ok(imports.every(name => ['obsidian', '@codemirror/state', '@codemirror/view'].includes(name)));
for (const text of ['Offline demo', 'TEST_BOOKS', 'demo-lantern-library', 'Collect Goodreads updates', 'NextcloudClient']) {
  assert.ok(!bundle.includes(text), `Retired or test code in release: ${text}`);
}
if (process.argv[3]) {
  const { assets } = JSON.parse(readFileSync(process.argv[3], 'utf8'));
  assert.equal(assets.length, names.length);
  for (const name of names) {
    const asset = assets.find(asset => asset.name === name);
    assert.equal(asset?.state, 'uploaded', name);
    assert.equal(asset.size, statSync(name).size, name);
    assert.equal(asset.digest, 'sha256:' + createHash('sha256').update(readFileSync(name)).digest('hex'), name);
  }
}
console.log(`Release ${version}: versions, assets, and runtime imports verified.`);
