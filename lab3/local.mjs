// Local adapter only. Production uses API Gateway, SQS and Lambda.
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { receive, reply } from './functions/core.mjs';
import { history, processBatch } from './functions/store.mjs';
const queue = [],
  dead = [];
let busy = false,
  processed = 0;
setInterval(async () => {
  if (busy || !queue.length) return;
  busy = true;
  const batch = queue.splice(0, 10);
  let failed = new Set(batch.map((r) => r.messageId));
  try {
    const result = await processBatch({ Records: batch });
    failed = new Set(result.batchItemFailures.map((x) => x.itemIdentifier));
  } catch (err) {
    console.error(err.code || err.name);
  }
  for (const item of batch) {
    if (!failed.has(item.messageId)) processed++;
    else if (++item.tries >= 3) dead.push(item);
    else queue.push(item);
  }
  busy = false;
}, 50);
http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let out = reply(404, { error: 'Missing route' });
    try {
      const e = {
        headers: req.headers,
        queryStringParameters: Object.fromEntries(url.searchParams),
      };
      const m = url.pathname.match(/^\/sensors\/([^/]+)\/history$/);
      if (req.method === 'POST' && url.pathname === '/ingest') {
        e.body = '';
        for await (const part of req) {
          e.body += part;
          if (e.body.length > 4096) throw Error('Oversize');
        }
        out = await receive(e, (body) => {
          const messageId = randomUUID();
          queue.push({ messageId, body, tries: 0 });
          return messageId;
        });
      } else if (req.method === 'GET' && m)
        out = await history({ ...e, pathParameters: { sensor_id: m[1] } });
      else if (url.pathname === '/health')
        out = reply(200, { processed, pending: queue.length, dead: dead.length });
    } catch (err) {
      console.error(err.code || err.name);
      out = reply(500, { error: 'Local error' });
    }
    res.writeHead(out.statusCode, out.headers);
    res.end(out.body);
  })
  .listen(8090, '0.0.0.0');
