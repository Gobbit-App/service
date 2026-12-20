// E2E stand-in for Cloudflare for SaaS custom hostnames (D602). Test-only: state lives in memory, no auth check.
import { randomUUID } from 'node:crypto';
import { createServer as httpServer } from 'node:http';
import { pathToFileURL } from 'node:url';

export function createServer({
  fallbackOrigin = process.env.FALLBACK_ORIGIN ?? 'fallback.gobbit.test',
} = {}) {
  const byId = new Map();
  const dto = ({ id, hostname, status, ssl }) => ({ id, hostname, status, ssl: { ...ssl } });

  return httpServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const ok = (result, extra = {}) =>
      send(200, { success: true, errors: [], messages: [], result, ...extra });
    const fail = (status, message) =>
      send(status, {
        success: false,
        errors: [{ code: status, message }],
        messages: [],
        result: null,
      });
    const readJson = async () => {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      return raw ? JSON.parse(raw) : {};
    };
    const find = (hostname) => [...byId.values()].find((h) => h.hostname === hostname);

    // Test-only: pin status/ssl.status, or make calls for the hostname answer `fail` (404, 5xx).
    const control = url.pathname.match(/^\/__control\/custom_hostnames\/(.+)$/);
    if (control && req.method === 'POST') {
      const h = find(decodeURIComponent(control[1]));
      if (!h) return fail(404, 'Custom hostname not found');
      const b = await readJson();
      if (b.status) h.status = b.status;
      if (b.sslStatus) h.ssl.status = b.sslStatus;
      if ('fail' in b) h.fail = b.fail;
      h.pinned = true;
      return ok(dto(h));
    }

    const m = url.pathname.match(/^\/zones\/[^/]+\/custom_hostnames(?:\/([^/]+))?$/);
    if (!m) return fail(404, 'Not found');
    const id = m[1];

    if (!id && req.method === 'POST') {
      const { hostname } = await readJson();
      if (!hostname) return fail(400, 'hostname required');
      if (find(hostname)) return fail(409, 'Duplicate custom hostname found.');
      const h = {
        id: randomUUID(),
        hostname,
        status: 'pending',
        ssl: { status: 'pending_validation' },
      };
      byId.set(h.id, h);
      return ok(dto(h));
    }
    if (!id && req.method === 'GET') {
      const want = url.searchParams.get('hostname');
      const rows = [...byId.values()].filter((h) => !want || h.hostname === want).map(dto);
      return ok(rows, {
        result_info: { page: 1, per_page: 20, count: rows.length, total_count: rows.length },
      });
    }
    if (id === 'fallback_origin' && req.method === 'GET') {
      return ok({ origin: fallbackOrigin, status: 'active' });
    }
    if (!id) return fail(405, 'Method not allowed');

    const h = byId.get(id);
    if (h?.fail) return fail(h.fail, 'Injected failure');
    if (!h) return fail(404, 'Custom hostname not found');

    if (req.method === 'GET') {
      // Unpinned hostnames turn active on their next read, as if the CNAME had appeared.
      if (!h.pinned) {
        h.status = 'active';
        h.ssl.status = 'active';
      }
      return ok(dto(h));
    }
    if (req.method === 'PATCH') {
      const b = await readJson();
      if (b.ssl?.status) h.ssl.status = b.ssl.status;
      return ok(dto(h));
    }
    if (req.method === 'DELETE') {
      byId.delete(id);
      return ok({ id });
    }
    fail(405, 'Method not allowed');
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  createServer().listen(Number(process.env.PORT ?? 8091), '0.0.0.0');
}
