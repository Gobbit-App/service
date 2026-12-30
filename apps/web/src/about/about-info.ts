import type { AppConfig } from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import { ABOUT_COPY } from './about-copy';

/** D354: where the code, its license and its issue tracker live (the repository is public). */
export const SOURCE_URL = 'https://github.com/Gobbit-App/service';
export const LICENSE_URL = `${SOURCE_URL}/blob/main/LICENSE`;
export const ISSUES_URL = `${SOURCE_URL}/issues`;
export const SECURITY_URL = `${SOURCE_URL}/security/policy`;
/** Written by `rollup-plugin-license` at build time (vite.config.ts). */
export const NOTICES_PATH = '/licenses.txt';
/** The API-rendered privacy notice, on the main site only. */
export const PRIVACY_PATH = '/privacy';

/** `GIT_SHA` outside a CI-built image (vite.config.ts, the API's `/config`). */
const LOCAL_COMMIT = 'dev';
const SHORT_SHA = 7;

export interface VersionLabel {
  label: string;
  /** The commit on GitHub; null for a local build. */
  href: string | null;
}

/** A short commit linked to its source, or the development-build name for a local one. */
export function versionLabel(commit: string, language: Language): VersionLabel {
  const sha = commit.trim();
  if (sha === '' || sha === LOCAL_COMMIT)
    return { label: ABOUT_COPY[language].developmentBuild, href: null };
  return { label: sha.slice(0, SHORT_SHA), href: `${SOURCE_URL}/commit/${sha}` };
}

/** The server's version only when it differs from the app's (a deploy the app hasn't loaded). */
export function serverVersion(
  appCommit: string,
  serverCommit: string | undefined,
  language: Language,
): VersionLabel | null {
  if (!serverCommit || serverCommit === appCommit) return null;
  return versionLabel(serverCommit, language);
}

function parseDate(iso: string): Date | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The build time as a local date and time; null when it can't be read. */
export function releasedLabel(iso: string, locale?: string): string | null {
  const date = parseDate(iso);
  if (!date) return null;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/** The copyright line, dated by the build (falls back to no year). */
export function copyrightLine(iso: string): string {
  const year = parseDate(iso)?.getUTCFullYear();
  return year ? `© ${year} The Gobbits` : '© The Gobbits';
}

export interface Credit {
  key: string;
  name: string;
  purpose: string;
  /** The provider's site; null when several providers may sit behind the feature. */
  href: string | null;
}

type CreditConfig = Pick<
  AppConfig,
  'cloudinaryCloudName' | 'search' | 'ingest' | 'analytics' | 'push'
>;

/**
 * D354: the outside services this server actually uses, read from `/config`, so a deployment
 * without a provider never claims it. Video lookups (041, D345) run whenever a link is saved.
 */
export function serviceCredits(config: CreditConfig, language: Language): Credit[] {
  const copy = ABOUT_COPY[language];
  const credits: Credit[] = [];
  if (config.cloudinaryCloudName) {
    credits.push({
      key: 'cloudinary',
      name: 'Cloudinary',
      purpose: copy.purposes.cloudinary,
      href: 'https://cloudinary.com',
    });
  }
  if (config.search.semantic || config.search.ask || config.ingest.enabled) {
    credits.push({
      key: 'ai',
      name: copy.aiName,
      purpose: copy.purposes.ai,
      href: null,
    });
  }
  credits.push({
    key: 'video',
    name: copy.videoName,
    purpose: copy.purposes.video,
    href: null,
  });
  if (config.push) {
    credits.push({
      key: 'push',
      name: copy.pushName,
      purpose: copy.purposes.push,
      href: null,
    });
  }
  if (config.analytics) {
    credits.push({
      key: 'umami',
      name: 'Umami',
      purpose: copy.purposes.umami,
      href: 'https://umami.is',
    });
  }
  return credits;
}
