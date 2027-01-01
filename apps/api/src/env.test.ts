import { describe, it, expect } from 'vitest';
import { DEV_LOG_HASH_KEY, DEV_SECOND_STEP_KEY, parseEnv } from './env';

describe('env', () => {
  const validUrl = 'postgresql://localhost/test';
  const FAKE_LOG_HASH_KEY = 'x'.repeat(32);
  const FAKE_SECOND_STEP_KEY = 'y'.repeat(32);
  const FAKE_CLOUDINARY_URL = ['cloudinary://', 'key', ':', 'not-a-real-secret', '@', 'demo'].join(
    '',
  );

  it('parses minimal config with defaults', () => {
    const env = parseEnv({ DATABASE_URL: validUrl });
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.API_URL).toBe('http://localhost:3000');
    expect(env.COOKIE_SECURE).toBe(true);
    expect(env.CORS_ORIGINS).toEqual([]);
    expect(env.MAIL_PROVIDER).toBe('console');
    expect(env.ALLOW_CONSOLE_MAIL).toBe(false);
    expect(env.MAGIC_LINK_TTL_MINUTES).toBe(15);
    expect(env.INVITE_TTL_DAYS).toBe(7);
    expect(env.USERNAME_HOLD_DAYS).toBe(30);
    expect(env.PROFILE_LOOKUP_RATE_PER_HOUR).toBe(30);
    expect(env.PROFILE_UPDATE_RATE_PER_HOUR).toBe(30);
    expect(env.SESSION_TTL_DAYS).toBe(90);
  });

  describe('Google sign-in (D544)', () => {
    const base = { DATABASE_URL: validUrl };
    it('accepts neither or both of id and secret', () => {
      expect(() => parseEnv(base)).not.toThrow();
      expect(() =>
        parseEnv({ ...base, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's' }),
      ).not.toThrow();
    });

    it('rejects only one of them', () => {
      expect(() => parseEnv({ ...base, GOOGLE_CLIENT_ID: 'id' })).toThrow(/GOOGLE_CLIENT_ID/);
      expect(() => parseEnv({ ...base, GOOGLE_CLIENT_SECRET: 's' })).toThrow(/GOOGLE_CLIENT_ID/);
    });

    it('defaults the issuer and accepts http only when COOKIE_SECURE is false', () => {
      expect(parseEnv(base).GOOGLE_ISSUER_URL).toBe('https://accounts.google.com');
      const http = { ...base, GOOGLE_ISSUER_URL: 'http://localhost:4010' };
      expect(() => parseEnv(http)).toThrow(/GOOGLE_ISSUER_URL.*COOKIE_SECURE/);
      expect(parseEnv({ ...http, COOKIE_SECURE: 'false' }).GOOGLE_ISSUER_URL).toBe(
        'http://localhost:4010',
      );
      expect(
        parseEnv({ ...base, GOOGLE_ISSUER_URL: 'https://idp.example.com' }).GOOGLE_ISSUER_URL,
      ).toBe('https://idp.example.com');
    });
  });

  describe('Cloudflare custom domains (062)', () => {
    const base = { DATABASE_URL: validUrl };
    it('is optional and defaults the API url', () => {
      const env = parseEnv(base);
      expect(env.CLOUDFLARE_API_TOKEN).toBeUndefined();
      expect(env.CLOUDFLARE_ZONE_ID).toBeUndefined();
      expect(env.CLOUDFLARE_API_URL).toBe('https://api.cloudflare.com/client/v4');
    });

    it('takes the three values', () => {
      const env = parseEnv({
        ...base,
        CLOUDFLARE_API_TOKEN: 't',
        CLOUDFLARE_ZONE_ID: 'z',
        CLOUDFLARE_API_URL: 'http://fake-cloudflare:4010',
      });
      expect(env.CLOUDFLARE_API_URL).toBe('http://fake-cloudflare:4010');
    });
  });

  describe.each(['HEALTHCHECK_WORKER_URL', 'HEALTHCHECK_API_URL'] as const)('%s (D342)', (key) => {
    it('is unset by default', () => {
      expect(parseEnv({ DATABASE_URL: validUrl })[key]).toBeUndefined();
    });

    it('accepts an https URL', () => {
      const url = 'https://hc-ping.com/00000000-0000-0000-0000-000000000000';
      expect(parseEnv({ DATABASE_URL: validUrl, [key]: url })[key]).toBe(url);
    });

    it('rejects a non-https URL', () => {
      expect(() => parseEnv({ DATABASE_URL: validUrl, [key]: 'http://hc-ping.com/x' })).toThrow(
        new RegExp(key),
      );
    });
  });

  it('computes API_URL based on PORT', () => {
    const env = parseEnv({ DATABASE_URL: validUrl, PORT: '8080' });
    expect(env.API_URL).toBe('http://localhost:8080');
  });

  it('parses CORS_ORIGINS as comma-separated list', () => {
    const env = parseEnv({
      DATABASE_URL: validUrl,
      CORS_ORIGINS: ' https://a.test, ,https://b.test ',
    });
    expect(env.CORS_ORIGINS).toEqual(['https://a.test', 'https://b.test']);
  });

  it('parses COOKIE_SECURE as boolean', () => {
    const env = parseEnv({
      DATABASE_URL: validUrl,
      COOKIE_SECURE: 'false',
    });
    expect(env.COOKIE_SECURE).toBe(false);
  });

  it('throws when MAIL_PROVIDER is resend without RESEND_API_KEY', () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: validUrl,
        MAIL_PROVIDER: 'resend',
        MAIL_FROM: 'test@example.com',
      }),
    ).toThrow(/RESEND_API_KEY/);
  });

  it('throws when MAIL_PROVIDER is resend without MAIL_FROM', () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: validUrl,
        MAIL_PROVIDER: 'resend',
        RESEND_API_KEY: 'key',
      }),
    ).toThrow(/MAIL_FROM/);
  });

  it('throws in production with console mail and no ALLOW_CONSOLE_MAIL', () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: validUrl,
        NODE_ENV: 'production',
        API_URL: 'https://example.com',
        MAIL_PROVIDER: 'console',
      }),
    ).toThrow(/ALLOW_CONSOLE_MAIL/);
  });

  it('parses production config with console mail and ALLOW_CONSOLE_MAIL', () => {
    const env = parseEnv({
      DATABASE_URL: validUrl,
      NODE_ENV: 'production',
      API_URL: 'https://example.com',
      MAIL_PROVIDER: 'console',
      ALLOW_CONSOLE_MAIL: 'true',
      CLOUDINARY_URL: FAKE_CLOUDINARY_URL,
      LOG_HASH_KEY: FAKE_LOG_HASH_KEY,
      SECOND_STEP_KEY: FAKE_SECOND_STEP_KEY,
    });
    expect(env.NODE_ENV).toBe('production');
    expect(env.MAIL_PROVIDER).toBe('console');
    expect(env.ALLOW_CONSOLE_MAIL).toBe(true);
  });

  it('throws in production without API_URL', () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: validUrl,
        NODE_ENV: 'production',
      }),
    ).toThrow(/API_URL/);
  });

  it('ignores DEV_* environment variables', () => {
    const env = parseEnv({
      DATABASE_URL: validUrl,
      DEV_AUTH_ENABLED: 'true',
      DEV_API_TOKEN: 'secret',
    });
    expect(env).not.toHaveProperty('DEV_AUTH_ENABLED');
    expect(env).not.toHaveProperty('DEV_API_TOKEN');
  });

  it('treats empty strings as unset', () => {
    const env = parseEnv({
      DATABASE_URL: validUrl,
      APP_URL: '',
      COOKIE_DOMAIN: '   ',
    });
    expect(env.APP_URL).toBeUndefined();
    expect(env.COOKIE_DOMAIN).toBeUndefined();
  });

  it('throws on invalid DATABASE_URL', () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: 'not-a-url',
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it('throws when SESSION_TTL_DAYS is 0', () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: validUrl,
        SESSION_TTL_DAYS: '0',
      }),
    ).toThrow();
  });

  it('strips trailing slash from API_URL', () => {
    const env = parseEnv({
      DATABASE_URL: validUrl,
      API_URL: 'https://example.com/',
      NODE_ENV: 'production',
      ALLOW_CONSOLE_MAIL: 'true',
      CLOUDINARY_URL: FAKE_CLOUDINARY_URL,
      LOG_HASH_KEY: FAKE_LOG_HASH_KEY,
      SECOND_STEP_KEY: FAKE_SECOND_STEP_KEY,
    });
    expect(env.API_URL).toBe('https://example.com');
  });

  it('lowercases CLIENT_IP_HEADER', () => {
    const env = parseEnv({
      DATABASE_URL: validUrl,
      CLIENT_IP_HEADER: 'CF-Connecting-IP',
    });
    expect(env.CLIENT_IP_HEADER).toBe('cf-connecting-ip');
  });

  describe('registration mode (D222)', () => {
    it('defaults to waitlist', () => {
      expect(parseEnv({ DATABASE_URL: validUrl }).REGISTRATION_MODE).toBe('waitlist');
    });

    it('reads open', () => {
      const env = parseEnv({ DATABASE_URL: validUrl, REGISTRATION_MODE: 'open' });
      expect(env.REGISTRATION_MODE).toBe('open');
    });

    it('rejects an unknown mode', () => {
      expect(() => parseEnv({ DATABASE_URL: validUrl, REGISTRATION_MODE: 'yes' })).toThrow(
        /REGISTRATION_MODE/,
      );
    });
  });

  describe('landing analytics (D232)', () => {
    it('is off when unset', () => {
      expect(parseEnv({ DATABASE_URL: validUrl }).ANALYTICS_SITE_ID).toBeUndefined();
    });

    it('accepts a UUID', () => {
      const id = '2f1c7a52-8f0e-4c3e-9b8a-0d6f2c4e1a90';
      const env = parseEnv({ DATABASE_URL: validUrl, ANALYTICS_SITE_ID: id });
      expect(env.ANALYTICS_SITE_ID).toBe(id);
    });

    it('refuses to boot with a non-UUID', () => {
      expect(() => parseEnv({ DATABASE_URL: validUrl, ANALYTICS_SITE_ID: 'site-1' })).toThrow(
        /ANALYTICS_SITE_ID/,
      );
    });
  });

  describe('waitlist and log hashing (D219, D239)', () => {
    it('defaults the waitlist limits from limits.ts and the dev log-hash key', () => {
      const env = parseEnv({ DATABASE_URL: validUrl });
      expect(env.WAITLIST_JOIN_PER_IP_PER_HOUR).toBe(10);
      expect(env.WAITLIST_JOIN_PER_EMAIL_PER_HOUR).toBe(3);
      expect(env.LOG_HASH_KEY).toBe(DEV_LOG_HASH_KEY);
    });

    it('reads overrides', () => {
      const env = parseEnv({
        DATABASE_URL: validUrl,
        WAITLIST_JOIN_PER_IP_PER_HOUR: '50',
        WAITLIST_JOIN_PER_EMAIL_PER_HOUR: '5',
        LOG_HASH_KEY: FAKE_LOG_HASH_KEY,
      });
      expect(env.WAITLIST_JOIN_PER_IP_PER_HOUR).toBe(50);
      expect(env.WAITLIST_JOIN_PER_EMAIL_PER_HOUR).toBe(5);
      expect(env.LOG_HASH_KEY).toBe(FAKE_LOG_HASH_KEY);
    });

    it.each(['0', 'abc', '-1'])('rejects a waitlist limit of %s', (value) => {
      expect(() =>
        parseEnv({ DATABASE_URL: validUrl, WAITLIST_JOIN_PER_IP_PER_HOUR: value }),
      ).toThrow(/WAITLIST_JOIN_PER_IP_PER_HOUR/);
      expect(() =>
        parseEnv({ DATABASE_URL: validUrl, WAITLIST_JOIN_PER_EMAIL_PER_HOUR: value }),
      ).toThrow(/WAITLIST_JOIN_PER_EMAIL_PER_HOUR/);
    });

    it('rejects a short LOG_HASH_KEY', () => {
      expect(() => parseEnv({ DATABASE_URL: validUrl, LOG_HASH_KEY: 'short' })).toThrow(
        /LOG_HASH_KEY/,
      );
    });

    it('requires LOG_HASH_KEY in production', () => {
      expect(() =>
        parseEnv({
          DATABASE_URL: validUrl,
          NODE_ENV: 'production',
          API_URL: 'https://example.com',
          ALLOW_CONSOLE_MAIL: 'true',
          CLOUDINARY_URL: FAKE_CLOUDINARY_URL,
        }),
      ).toThrow(/LOG_HASH_KEY is required in production/);
    });
  });

  describe('reminder notifications (037)', () => {
    const vapid = {
      VAPID_PUBLIC_KEY: 'pub',
      VAPID_PRIVATE_KEY: 'priv',
      VAPID_SUBJECT: 'mailto:ops@example.test',
    };

    it('defaults the retry and sweep limits and leaves push off', () => {
      const env = parseEnv({ DATABASE_URL: validUrl });
      expect(env.NOTIFY_MAX_ATTEMPTS).toBeGreaterThan(0);
      expect(env.NOTIFY_RETRY_BASE_SECONDS).toBeGreaterThan(0);
      expect(env.REMINDER_SWEEP_BATCH).toBeGreaterThan(0);
      expect(env.VAPID_PUBLIC_KEY).toBeUndefined();
    });

    it('accepts all three VAPID values', () => {
      expect(parseEnv({ DATABASE_URL: validUrl, ...vapid }).VAPID_SUBJECT).toBe(
        vapid.VAPID_SUBJECT,
      );
    });

    it.each(['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'] as const)(
      'refuses VAPID without %s',
      (key) => {
        const partial: Record<string, string> = { DATABASE_URL: validUrl, ...vapid };
        delete partial[key];
        expect(() => parseEnv(partial)).toThrow(/must be set together/);
      },
    );

    it('refuses a VAPID_SUBJECT that is not mailto: or https://', () => {
      expect(() =>
        parseEnv({ DATABASE_URL: validUrl, ...vapid, VAPID_SUBJECT: 'ops@example.test' }),
      ).toThrow(/VAPID_SUBJECT/);
    });
  });

  describe('platform admins and invites (032)', () => {
    it('defaults to no admins and a 7-day invite link', () => {
      const env = parseEnv({ DATABASE_URL: validUrl });
      expect(env.PLATFORM_ADMINS).toEqual([]);
      expect(env.WAITLIST_INVITE_TTL_DAYS).toBe(7);
    });

    it('trims, lower-cases and drops blanks in PLATFORM_ADMINS', () => {
      const env = parseEnv({
        DATABASE_URL: validUrl,
        PLATFORM_ADMINS: ' Owner@Example.test, ,second@example.test ',
      });
      expect(env.PLATFORM_ADMINS).toEqual(['owner@example.test', 'second@example.test']);
    });

    it.each(['0', 'abc'])('rejects an invite lifetime of %s', (value) => {
      expect(() => parseEnv({ DATABASE_URL: validUrl, WAITLIST_INVITE_TTL_DAYS: value })).toThrow(
        /WAITLIST_INVITE_TTL_DAYS/,
      );
    });
  });

  describe('sign-in rate limits and smtp mail (047)', () => {
    it('defaults the per-IP limits', () => {
      const env = parseEnv({ DATABASE_URL: validUrl });
      expect(env.MAGIC_LINK_PER_IP_PER_HOUR).toBe(20);
      expect(env.CALLBACK_PER_IP_PER_HOUR).toBe(30);
    });

    it('accepts overrides', () => {
      const env = parseEnv({
        DATABASE_URL: validUrl,
        MAGIC_LINK_PER_IP_PER_HOUR: '500',
        CALLBACK_PER_IP_PER_HOUR: '600',
      });
      expect(env.MAGIC_LINK_PER_IP_PER_HOUR).toBe(500);
      expect(env.CALLBACK_PER_IP_PER_HOUR).toBe(600);
    });

    it.each(['MAGIC_LINK_PER_IP_PER_HOUR', 'CALLBACK_PER_IP_PER_HOUR'])(
      'rejects non-positive %s',
      (key) => {
        for (const v of ['0', '-1']) {
          expect(() => parseEnv({ DATABASE_URL: validUrl, [key]: v })).toThrow(new RegExp(key));
        }
      },
    );

    it('requires SMTP_URL when MAIL_PROVIDER=smtp', () => {
      expect(() => parseEnv({ DATABASE_URL: validUrl, MAIL_PROVIDER: 'smtp' })).toThrow(/SMTP_URL/);
      const env = parseEnv({
        DATABASE_URL: validUrl,
        MAIL_PROVIDER: 'smtp',
        SMTP_URL: 'smtp://localhost:1025',
      });
      expect(env.SMTP_URL).toBe('smtp://localhost:1025');
    });

    it('ignores SMTP_URL for other providers', () => {
      expect(() =>
        parseEnv({ DATABASE_URL: validUrl, MAIL_PROVIDER: 'console', SMTP_URL: 'smtp://x:1' }),
      ).not.toThrow();
    });
  });

  describe('import daily cap (D447)', () => {
    it('defaults to 500, accepts an override, rejects an invalid value', () => {
      expect(parseEnv({ DATABASE_URL: validUrl }).INGEST_IMPORT_DAILY_CAP).toBe(500);
      expect(
        parseEnv({ DATABASE_URL: validUrl, INGEST_IMPORT_DAILY_CAP: '50' }).INGEST_IMPORT_DAILY_CAP,
      ).toBe(50);
      for (const bad of ['0', '-1', 'abc'])
        expect(() => parseEnv({ DATABASE_URL: validUrl, INGEST_IMPORT_DAILY_CAP: bad })).toThrow();
    });
  });

  describe('Cloudinary root folder', () => {
    const base = { DATABASE_URL: 'postgres://localhost/db' };

    it('defaults to gobbit, also when set empty', () => {
      expect(parseEnv(base).CLOUDINARY_ROOT_FOLDER).toBe('gobbit');
      expect(parseEnv({ ...base, CLOUDINARY_ROOT_FOLDER: '' }).CLOUDINARY_ROOT_FOLDER).toBe(
        'gobbit',
      );
    });

    it('accepts nested folders and refuses stray slashes or other characters', () => {
      expect(
        parseEnv({ ...base, CLOUDINARY_ROOT_FOLDER: 'gobbit/prod' }).CLOUDINARY_ROOT_FOLDER,
      ).toBe('gobbit/prod');
      for (const bad of ['/gobbit', 'gobbit/', 'gobbit//prod', '../prod', 'gobbit prod']) {
        expect(() => parseEnv({ ...base, CLOUDINARY_ROOT_FOLDER: bad })).toThrow(
          /CLOUDINARY_ROOT_FOLDER/,
        );
      }
    });
  });

  describe('metrics settings (059)', () => {
    const prod = {
      DATABASE_URL: validUrl,
      NODE_ENV: 'production',
      API_URL: 'https://api.example.com',
      ALLOW_CONSOLE_MAIL: 'true',
      LOG_HASH_KEY: FAKE_LOG_HASH_KEY,
      SECOND_STEP_KEY: FAKE_SECOND_STEP_KEY,
      CLOUDINARY_URL: FAKE_CLOUDINARY_URL,
    };

    it('are all optional, even in production', () => {
      const env = parseEnv(prod);
      expect(env.METRICS_PORT).toBeUndefined();
      expect(env.MODEL_DAILY_BUDGET_USD).toBeUndefined();
      expect(env.OPENROUTER_MANAGEMENT_KEY).toBeUndefined();
      expect(env.RESEND_DAILY_LIMIT).toBe(100);
      expect(env.RESEND_MONTHLY_LIMIT).toBe(3000);
      expect(env.CLOUDINARY_CREDITS_LIMIT).toBe(25);
    });

    it('accepts overrides and refuses bad values', () => {
      expect(parseEnv({ DATABASE_URL: validUrl, METRICS_PORT: '9464' }).METRICS_PORT).toBe(9464);
      expect(
        parseEnv({ DATABASE_URL: validUrl, MODEL_DAILY_BUDGET_USD: '2.5' }).MODEL_DAILY_BUDGET_USD,
      ).toBe(2.5);
      for (const bad of ['0', '65536', 'abc', '1.5'])
        expect(() => parseEnv({ DATABASE_URL: validUrl, METRICS_PORT: bad })).toThrow();
      for (const key of ['RESEND_DAILY_LIMIT', 'RESEND_MONTHLY_LIMIT', 'CLOUDINARY_CREDITS_LIMIT'])
        expect(() => parseEnv({ DATABASE_URL: validUrl, [key]: '0' })).toThrow();
      expect(() => parseEnv({ DATABASE_URL: validUrl, MODEL_DAILY_BUDGET_USD: '-1' })).toThrow();
    });
  });

  describe('second step (072, D723, D734)', () => {
    const base = { DATABASE_URL: validUrl };

    it('defaults to the development key and takes an override', () => {
      expect(parseEnv(base).SECOND_STEP_KEY).toBe(DEV_SECOND_STEP_KEY);
      expect(parseEnv({ ...base, SECOND_STEP_KEY: FAKE_SECOND_STEP_KEY }).SECOND_STEP_KEY).toBe(
        FAKE_SECOND_STEP_KEY,
      );
    });

    it('rejects a short SECOND_STEP_KEY', () => {
      expect(() => parseEnv({ ...base, SECOND_STEP_KEY: 'short' })).toThrow(/SECOND_STEP_KEY/);
    });

    it('requires SECOND_STEP_KEY in production', () => {
      expect(() =>
        parseEnv({
          ...base,
          NODE_ENV: 'production',
          API_URL: 'https://example.com',
          ALLOW_CONSOLE_MAIL: 'true',
          CLOUDINARY_URL: FAKE_CLOUDINARY_URL,
          LOG_HASH_KEY: FAKE_LOG_HASH_KEY,
        }),
      ).toThrow(/SECOND_STEP_KEY is required in production/);
    });

    it('defaults the sensitive window to 4 hours when missing or empty', () => {
      expect(parseEnv(base).SENSITIVE_SECOND_CHECK_WINDOW).toBe(4);
      expect(
        parseEnv({ ...base, SENSITIVE_SECOND_CHECK_WINDOW: '' }).SENSITIVE_SECOND_CHECK_WINDOW,
      ).toBe(4);
    });

    it.each(['1', '24'])('accepts a sensitive window of %s', (value) => {
      expect(
        parseEnv({ ...base, SENSITIVE_SECOND_CHECK_WINDOW: value }).SENSITIVE_SECOND_CHECK_WINDOW,
      ).toBe(Number(value));
    });

    it.each(['0', '25', '1.5', '4h'])('rejects a sensitive window of %s', (value) => {
      expect(() => parseEnv({ ...base, SENSITIVE_SECOND_CHECK_WINDOW: value })).toThrow(
        /SENSITIVE_SECOND_CHECK_WINDOW/,
      );
    });
  });
});
