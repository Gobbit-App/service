// The same images serve both environments, so staging is told apart by its public host.
// Also named in apps/web/Caddyfile, which serves the staging manifest.
const STAGING_HOST = 'gobbit.niranhome.win';

/** Appended to the Gobbit title (`<title>`, manifest, About); empty everywhere but staging. */
export function stagingSuffix(hostname: string): string {
  return hostname === STAGING_HOST ? ' (staging)' : '';
}
