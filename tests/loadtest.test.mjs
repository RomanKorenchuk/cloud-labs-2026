import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

for (const mode of ['off', 'on']) {
  test('saved local run: ' + mode, () => {
    const r = JSON.parse(
      readFileSync(new URL('../loadtest/local-' + mode + '.json', import.meta.url)),
    );
    assert.equal(r.errors, 0);
    assert.equal(r.reads, 9 * r.writes);
    assert.equal(r.requests, 10 * r.writes);
    assert.equal(r.sql, r.requests - r.hits);
    assert.equal(r.hits + r.misses, mode === 'on' ? 6 * r.writes : 0);
    if (mode === 'on') {
      assert.ok(r.hits > 0 && r.misses > 0);
      assert.equal(r.hitPct, +((100 * r.hits) / (r.hits + r.misses)).toFixed(2));
    }
  });
}
