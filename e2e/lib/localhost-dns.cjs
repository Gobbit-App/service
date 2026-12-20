// glibc does not resolve `*.localhost`, Chromium does (RFC 6761). The stack's main host and its deck
// hosts are `*.localhost` names (a deck host cannot sit under the main host, so `localhost` itself
// would refuse every one, D597), so Node-side clients need the same rule. Loopback IPv4 only: the
// stack publishes its ports on 127.0.0.1.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- a CommonJS preload
const dns = require('node:dns');
const isLocal = (host) => typeof host === 'string' && host.toLowerCase().endsWith('.localhost');
const notFound = (host) =>
  Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: 'ENOTFOUND' });
const answer = (options) => {
  const o = typeof options === 'number' ? { family: options } : (options ?? {});
  if (o.family === 6) return null;
  return o.all ? [{ address: '127.0.0.1', family: 4 }] : { address: '127.0.0.1', family: 4 };
};

const lookup = dns.lookup;
dns.lookup = function (host, options, cb) {
  if (typeof options === 'function') [options, cb] = [{}, options];
  const a = isLocal(host) ? answer(options) : undefined;
  if (a === undefined) return lookup.call(this, host, options, cb);
  return process.nextTick(() => {
    if (!a) return cb(notFound(host));
    return Array.isArray(a) ? cb(null, a) : cb(null, a.address, a.family);
  });
};

const promisesLookup = dns.promises.lookup;
dns.promises.lookup = async function (host, options) {
  if (!isLocal(host)) return promisesLookup.call(this, host, options);
  const a = answer(options);
  if (!a) throw notFound(host);
  return a;
};
