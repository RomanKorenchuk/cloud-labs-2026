import http from 'node:http';
import pg from 'pg';

const db = new pg.Pool({ max: 6, connectionTimeoutMillis: 5000 });
await db.query(`CREATE TABLE IF NOT EXISTS books (
 id serial PRIMARY KEY, title varchar(120) NOT NULL, author varchar(80) NOT NULL,
 added_at timestamptz DEFAULT now() NOT NULL)`);
const ttl = 45000;
let cache;
const revision = 'Study Shelf v2';
async function route(req, res) {
  const url = new URL(req.url, 'http://localhost');
  function reply(code, data, mode = 'NONE', sql = 0) {
    res.writeHead(code, {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Cache': mode,
      'X-SQL-Queries': String(sql),
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify(data));
  }
  try {
    if (req.method === 'GET' && url.pathname === '/')
      return reply(200, {
        name: revision,
        paths: ['/health', '/books', '/books/{id}', '/books/search?q=Solaris'],
        catalog: { limit: 25, cacheSeconds: ttl / 1000, bypass: '/books?cache=off' },
      });
    if (req.method === 'GET' && url.pathname === '/health') {
      await db.query('SELECT 1');
      return reply(200, { status: 'ok' }, 'NONE', 1);
    }
    if (req.method === 'POST' && url.pathname === '/books') {
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 2048) return reply(413, { error: 'Too large' });
      }
      const { title, author } = JSON.parse(body) ?? {};
      if (
        [title, author].some((x) => typeof x !== 'string' || !x.trim() || x.includes('\0')) ||
        title.length > 120 ||
        author.length > 80
      )
        return reply(400, { error: 'Expected title (1..120) and author (1..80)' });
      const r = await db.query('INSERT INTO books(title,author) VALUES($1,$2) RETURNING *', [
        title.trim(),
        author.trim(),
      ]);
      return reply(201, r.rows[0], 'NONE', 1);
    }
    if (req.method === 'GET' && url.pathname === '/books') {
      const enabled = url.searchParams.get('cache') !== 'off' && process.env.CACHE !== 'off';
      if (enabled && cache?.until > Date.now()) return reply(200, cache.rows, 'HIT');
      const { rows } = await db.query('SELECT * FROM books ORDER BY id DESC LIMIT 25');
      if (enabled) cache = { rows, until: Date.now() + ttl };
      return reply(200, rows, enabled ? 'MISS' : 'BYPASS', 1);
    }
    if (req.method === 'GET' && url.pathname === '/books/search') {
      const term = url.searchParams.get('q')?.trim();
      if (!term || term.length > 120 || term.includes('\0'))
        return reply(400, { error: 'Expected q (1..120)' });
      const { rows } = await db.query(
        `SELECT id, title, author, added_at FROM books
         WHERE strpos(lower(title), lower($1)) > 0 OR strpos(lower(author), lower($1)) > 0
         ORDER BY id DESC LIMIT 25`,
        [term],
      );
      return reply(200, rows, 'BYPASS', 1);
    }
    const match = url.pathname.match(/^\/books\/(\d{1,9})$/);
    if (req.method === 'GET' && match) {
      const r = await db.query('SELECT * FROM books WHERE id=$1', [match[1]]);
      return reply(r.rowCount ? 200 : 404, r.rows[0] ?? { error: 'Missing book' }, 'NONE', 1);
    }
    reply(404, { error: 'Unknown route' });
  } catch (err) {
    if (err instanceof SyntaxError) return reply(400, { error: 'Invalid JSON' });
    console.error(err.code ?? err.name);
    reply(503, { error: 'Service unavailable' });
  }
}
const server = http.createServer(route);
server.listen(8080, process.env.HOST || '127.0.0.1', () => console.log(revision, 'ready'));
process.on('SIGTERM', () => server.close(() => db.end()));
