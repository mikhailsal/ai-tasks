import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';

/**
 * True when a dotted version is at or above the minimum. A part with a suffix (`3-pre`) is not a
 * number and loses its comparison: `24.22.3-pre` is refused, `24.23.0-pre` passes.
 */
function atLeast(version, minimum) {
  const parts = version.split('.').map(Number);
  const floor = minimum.split('.').map(Number);
  for (const [index, part] of floor.entries()) {
    if (parts[index] !== part) return parts[index] > part;
  }
  return true;
}

function assertAtLeast(name, version, minimum) {
  assert.ok(atLeast(version, minimum), `${name} ${version} is older than ${minimum}`);
}

assert.equal(process.platform, 'linux', 'This release requires Linux');
assertAtLeast('Node', process.versions.node, '24.22.3');
// The locked build and test tools (tsup, vitest) accept Node 24 or 26 and later, never 25.
assert.notEqual(
  process.versions.node.split('.')[0],
  '25',
  `Node ${process.versions.node} is not supported: use 24.22.3 or newer on 24.x, or 26 and later`,
);
const npmVersion = execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim();
assertAtLeast('npm', npmVersion, '11.19.1');
execFileSync('flock', ['--version'], { stdio: 'pipe' });

const directory = mkdtempSync(join(tmpdir(), 'ai-tasks-native-'));
try {
  const database = new Database(join(directory, 'native.sqlite'));
  try {
    const version = database.prepare('SELECT sqlite_version() AS version').get().version;
    assertAtLeast('SQLite', version, '3.51.3');
    database.pragma('foreign_keys = ON');
    database.pragma('journal_mode = WAL');
    database.pragma('synchronous = NORMAL');
    database.pragma('busy_timeout = 5000');
    assert.equal(database.pragma('foreign_keys', { simple: true }), 1);
    assert.equal(database.pragma('journal_mode', { simple: true }), 'wal');
    assert.equal(database.pragma('synchronous', { simple: true }), 1);
    assert.equal(database.pragma('busy_timeout', { simple: true }), 5000);
    console.log(JSON.stringify({ node: process.versions.node, npm: npmVersion, sqlite: version }));
  } finally {
    database.close();
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
}
