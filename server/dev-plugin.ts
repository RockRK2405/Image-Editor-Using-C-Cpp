/**
 * Serves the /api routes from `npm run dev` and `npm run preview`, so the
 * backend works locally without the Vercel CLI.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Connect, Plugin } from 'vite';

import { routes } from './handlers.js';

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

function toHeaders(req: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) headers.append(key, v);
  }
  return headers;
}

const middleware: Connect.NextHandleFunction = (req, res, next) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const handler = routes[url.pathname.replace(/\/$/, '')];
  if (!handler) {
    next();
    return;
  }
  (async () => {
    const method = req.method ?? 'GET';
    const body = method === 'GET' || method === 'HEAD' ? undefined : await readBody(req);
    const response = await handler(
      new Request(url, { method, headers: toHeaders(req), body: body ? new Uint8Array(body) : undefined }),
    );
    const out = res as ServerResponse;
    out.statusCode = response.status;
    response.headers.forEach((value, key) => out.setHeader(key, value));
    out.end(Buffer.from(await response.arrayBuffer()));
  })().catch(next);
};

export function chromalabApi(): Plugin {
  return {
    name: 'chromalab-api',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
