import type { Hono } from 'hono';
import type { AppEnv } from '../types';

// D608/D610: a deck host installs as the deck; everything else mirrors the static manifest in vite.config.ts.
export function registerManifestRoutes(app: Hono<AppEnv>) {
  app.get('/manifest.webmanifest', (c) => {
    const host = c.var.host;
    if (host.kind !== 'deck') return c.text('Not Found', 404);
    return c.body(
      JSON.stringify({
        id: '/',
        name: host.name,
        short_name: host.name,
        lang: host.language,
        dir: host.language === 'he' ? 'rtl' : 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#195b5c',
        background_color: '#f3faf4',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        share_target: {
          action: '/share',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [
              { name: 'files', accept: ['image/*', 'application/pdf', 'audio/*', 'video/*'] },
            ],
          },
        },
      }),
      200,
      { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=300' },
    );
  });
}
