// E2E stand-in for Google's OpenID endpoints (D554). Test-only: tokens are unsigned, codes live in memory.
import { createHash, randomUUID } from 'node:crypto';
import { createServer as httpServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const b64u = (b) => Buffer.from(b).toString('base64url');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const AUTH_PARAMS = ['client_id', 'redirect_uri', 'state', 'nonce', 'code_challenge'];

export function createServer({
  clientId = process.env.GOOGLE_CLIENT_ID ?? 'fake-client-id',
  clientSecret = process.env.GOOGLE_CLIENT_SECRET ?? 'fake-client-secret',
  publicUrl = process.env.PUBLIC_URL,
  internalUrl = process.env.INTERNAL_URL,
} = {}) {
  const codes = new Map();

  return httpServer(async (req, res) => {
    const host = `http://${req.headers.host}`;
    const internal = internalUrl ?? host;
    const url = new URL(req.url, host);
    const send = (status, body, type = 'application/json', headers = {}) => {
      res.writeHead(status, { 'content-type': type, ...headers });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };
    const readForm = async () => {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      return new URLSearchParams(raw);
    };
    const back = (p, extra) => {
      const to = new URL(p.get('redirect_uri'));
      for (const [k, v] of Object.entries(extra)) to.searchParams.set(k, v);
      to.searchParams.set('state', p.get('state'));
      send(302, '', 'text/plain', { location: to.href });
    };

    if (req.method === 'GET' && url.pathname === '/.well-known/openid-configuration') {
      return send(200, {
        issuer: internal,
        authorization_endpoint: `${publicUrl ?? host}/authorize`,
        token_endpoint: `${internal}/token`,
        response_types_supported: ['code'],
        id_token_signing_alg_values_supported: ['none'],
      });
    }

    if (url.pathname === '/authorize' && (req.method === 'GET' || req.method === 'POST')) {
      const p = req.method === 'GET' ? url.searchParams : await readForm();
      const missing = AUTH_PARAMS.filter((k) => !p.get(k));
      if (missing.length || p.get('client_id') !== clientId) {
        return send(400, { error: 'invalid_request', missing });
      }
      if (req.method === 'GET') {
        const hidden = AUTH_PARAMS.map(
          (k) => `<input type="hidden" name="${k}" value="${esc(p.get(k))}">`,
        ).join('');
        return send(
          200,
          `<!doctype html><title>Fake Google</title><form method="post" action="/authorize">${hidden}
<label>Email <input name="email" type="email"></label>
<label><input type="checkbox" name="unverified" value="1"> Email not verified</label>
<button name="action" value="continue">Continue</button>
<button name="action" value="cancel">Cancel</button></form>`,
          'text/html',
        );
      }
      if (p.get('action') === 'cancel') return back(p, { error: 'access_denied' });
      const email = (p.get('email') ?? '').trim().toLowerCase();
      if (!email) return send(400, { error: 'invalid_request', missing: ['email'] });
      const code = randomUUID();
      codes.set(code, {
        email,
        verified: !p.get('unverified'),
        nonce: p.get('nonce'),
        challenge: p.get('code_challenge'),
        redirectUri: p.get('redirect_uri'),
      });
      return back(p, { code });
    }

    if (req.method === 'POST' && url.pathname === '/token') {
      const p = await readForm();
      const grant = codes.get(p.get('code'));
      codes.delete(p.get('code'));
      const ok =
        grant &&
        p.get('client_id') === clientId &&
        p.get('client_secret') === clientSecret &&
        p.get('redirect_uri') === grant.redirectUri &&
        createHash('sha256')
          .update(p.get('code_verifier') ?? '')
          .digest('base64url') === grant.challenge;
      if (!ok) return send(400, { error: 'invalid_grant' });
      const claims = {
        iss: internal,
        aud: clientId,
        exp: Math.floor(Date.now() / 1000) + 300,
        nonce: grant.nonce,
        sub: createHash('sha256').update(grant.email).digest('hex').slice(0, 21),
        email: grant.email,
        email_verified: grant.verified,
      };
      const id_token = `${b64u('{"alg":"none"}')}.${b64u(JSON.stringify(claims))}.`;
      return send(200, { id_token, token_type: 'Bearer' });
    }

    send(404, { error: 'not_found' });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  createServer().listen(Number(process.env.PORT ?? 8090), '0.0.0.0');
}
