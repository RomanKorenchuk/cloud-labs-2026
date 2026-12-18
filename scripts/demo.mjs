import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';
const api = 'http://127.0.0.1:8080';
const iot = 'http://127.0.0.1:8090';
const headers = { 'content-type': 'application/json' };
const post = await fetch(api + '/books', {
  method: 'POST',
  headers,
  body: JSON.stringify({ title: 'Solaris', author: 'Stanislaw Lem' }),
});
assert.equal(post.status, 201);
const book = await post.json();
console.log('1. New book', book);
const byId = await fetch(api + '/books/' + book.id);
assert.deepEqual(await byId.json(), book);
for (const q of ['solARis', 'Lem']) {
  const result = await fetch(api + '/books/search?q=' + encodeURIComponent(q));
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('x-cache'), 'BYPASS');
  assert.ok((await result.json()).some((item) => item.id === book.id));
}
assert.equal((await fetch(api + '/books/search?q=%20')).status, 400);
const literal = await (await fetch(api + '/books/search?q=%25')).json();
assert.ok(literal.every((item) => item.title.includes('%') || item.author.includes('%')));
console.log('1. Title and author search passed');
for (const mode of ['off', 'on', 'on']) {
  const list = await fetch(api + '/books?cache=' + mode);
  await list.json();
  console.log('2. List', list.headers.get('x-cache'), 'SQL:', list.headers.get('x-sql-queries'));
}
const auth = { ...headers, 'x-api-key': process.env.API_KEY };
const data = {
  sensor_id: 'demo',
  sensor_type: 'humidity',
  value: 58,
  unit: '%',
  location: { lat: 49.84, lon: 24.03 },
  measured_at: new Date().toISOString(),
};
const r = await fetch(iot + '/ingest', {
  method: 'POST',
  headers: auth,
  body: JSON.stringify(data),
});
assert.equal(r.status, 202);
console.log('3. Accepted', r.status, await r.json());
await sleep(1000);
const history = await fetch(iot + '/sensors/demo/history?limit=1', { headers: auth });
const items = await history.json();
assert.equal(items[0].measured_at, data.measured_at);
console.log('3. History', items);
console.log('Local checks passed.');
