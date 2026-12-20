import { getDomain } from 'tldts';
import type { assignRefusals } from '@gobbit/shared/deck-domain';

type HostnameRefusal = Extract<
  (typeof assignRefusals)[number],
  'apex' | 'invalid_hostname' | 'main_domain'
>;
export type HostnameResult =
  { ok: true; hostname: string } | { ok: false; reason: HostnameRefusal };

const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

export function validateHostname(input: string, mainHost: string): HostnameResult {
  const hostname = input.trim().toLowerCase().replace(/\.$/, '');
  const labels = hostname.split('.');
  // an all-numeric last label also rules out IPv4 literals
  if (
    hostname.length > 253 ||
    labels.length < 2 ||
    !labels.every((l) => LABEL.test(l)) ||
    /^\d+$/.test(labels[labels.length - 1]!)
  ) {
    return { ok: false, reason: 'invalid_hostname' };
  }
  const main = mainHost.toLowerCase();
  if (hostname === main || hostname.endsWith(`.${main}`))
    return { ok: false, reason: 'main_domain' };
  const registrable = getDomain(hostname);
  if (!registrable || registrable === hostname)
    return { ok: false, reason: registrable ? 'apex' : 'invalid_hostname' };
  return { ok: true, hostname };
}
