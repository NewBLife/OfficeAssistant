import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

export function httpServer(factory, token) {
  if (!/^[a-zA-Z0-9._~-]{32,256}$/.test(token || '')) {
    throw new Error('MCP_BEARER_TOKEN 必须为 32–256 位随机令牌，建议使用 openssl rand -hex 32');
  }
  const expected = Buffer.from('Bearer ' + token);
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const reject = status => res.writeHead(status).end();
    if (req.url !== '/mcp') return reject(404);
    if (req.headers.origin !== undefined) return reject(403);
    const auth = Buffer.from(req.headers.authorization || '');
    if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="salesintel"');
      return reject(401);
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return reject(405);
    }
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return reject(415);
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 16 * 1024 * 1024) return reject(413);
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString());
      if (!body || Array.isArray(body) || typeof body !== 'object') return reject(400);
      const server = factory();
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined, enableJsonResponse: true
      });
      res.once('close', () => server.close().catch(() => {}));
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (error) {
      if (!res.headersSent) reject(error instanceof SyntaxError ? 400 : 500);
      else res.end();
    }
  });
}
