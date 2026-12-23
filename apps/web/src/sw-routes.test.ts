import { describe, expect, it } from 'vitest';
import {
  isCloudinaryImageRequest,
  isDeckHostConfig,
  NAVIGATION_DENYLIST,
  networkFirstNavigation,
} from './sw-routes';

const at = (href: string, destination: RequestDestination) => ({
  url: new URL(href),
  request: { destination },
});

describe('NAVIGATION_DENYLIST', () => {
  it('never serves the SPA shell for Google sign-in routes', () => {
    for (const p of ['/api/auth/google/start', '/api/auth/google/callback']) {
      expect(NAVIGATION_DENYLIST.some((re) => re.test(p))).toBe(true);
    }
  });
});

describe('visitor report pages', () => {
  it('never serves the SPA shell for them, on either host', () => {
    for (const p of ['/p/street/i/1/report', '/i/1/report']) {
      expect(NAVIGATION_DENYLIST.some((re) => re.test(p))).toBe(true);
    }
    expect(NAVIGATION_DENYLIST.some((re) => re.test('/i/1'))).toBe(false);
  });
});

describe('isCloudinaryImageRequest (D394)', () => {
  it('caches Cloudinary images, PDF pages and video stills', () => {
    expect(
      isCloudinaryImageRequest(at('https://res.cloudinary.com/c/image/upload/p', 'image')),
    ).toBe(true);
    expect(
      isCloudinaryImageRequest(
        at('https://res.cloudinary.com/c/video/upload/so_auto/v.jpg', 'image'),
      ),
    ).toBe(true);
  });

  it('never caches audio or video streams, or other hosts', () => {
    expect(
      isCloudinaryImageRequest(at('https://res.cloudinary.com/c/video/upload/v.mp4', 'video')),
    ).toBe(false);
    expect(
      isCloudinaryImageRequest(at('https://res.cloudinary.com/c/video/upload/a.mp3', 'audio')),
    ).toBe(false);
    expect(isCloudinaryImageRequest(at('https://example.com/p.png', 'image'))).toBe(false);
  });
});

describe('networkFirstNavigation (D608, FR-018)', () => {
  const page = (body: string) => () => Promise.resolve(new Response(body));
  const offline = () => Promise.reject(new TypeError('offline'));

  it('answers from the network while online, never the shell', async () => {
    const res = await networkFirstNavigation(page('public page'), page('shell'));
    expect(await res.text()).toBe('public page');
  });

  it('falls back to the cached shell offline', async () => {
    const res = await networkFirstNavigation(offline, page('shell'));
    expect(await res.text()).toBe('shell');
  });
});

describe('isDeckHostConfig', () => {
  it('is true only when config carries a host', () => {
    expect(isDeckHostConfig({ host: { slug: 'x' } })).toBe(true);
    expect(isDeckHostConfig({ host: null })).toBe(false);
    expect(isDeckHostConfig({})).toBe(false);
  });
});
