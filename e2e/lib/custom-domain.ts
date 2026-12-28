// Shared plumbing for the 062 custom-domain specs: admin assign + activate, the fake Cloudflare's
// control endpoint, and URLs on a deck host (`*.localhost` resolves to loopback in Chromium, D598).
import type { APIRequestContext, Page } from '@playwright/test';
import type { PlaywrightWorkerArgs } from '@playwright/test';
import { expect, signInByMagicLink } from '../fixtures/identity';
import { waitForCallbackLink } from './mailbox';
import { DOMAINS_ADMIN_EMAIL } from './stack-config';
import { stack } from './stack';

/** An API context signed in as the stack's platform admin (writes carry the web origin). */
export async function adminApi(
  playwright: PlaywrightWorkerArgs['playwright'],
): Promise<APIRequestContext> {
  // One sign-in per worker: the specs dispose their context, the saved session outlives it.
  state ??= (async () => {
    const { api } = await signInByMagicLink(playwright, DOMAINS_ADMIN_EMAIL);
    try {
      return await api.storageState();
    } finally {
      await api.dispose();
    }
  })();
  return playwright.request.newContext({
    baseURL: `${stack.apiUrl}/`,
    extraHTTPHeaders: { Origin: stack.webUrl },
    storageState: await state,
  });
}

let state: Promise<Awaited<ReturnType<APIRequestContext['storageState']>>> | undefined;

/** `http://<hostname>:<web port>/path`, the origin a deck host answers on in the e2e stack. */
export function hostUrl(hostname: string, path = '/'): string {
  return `http://${hostname}:${new URL(stack.webUrl).port}${path}`;
}

/** Pins the fake's status for `hostname` (e.g. `{ status: 'moved' }`, `{ status: 'active', sslStatus: 'active' }`). */
export async function fakeCloudflare(
  hostname: string,
  body: { status?: string; sslStatus?: string; fail?: number | null },
): Promise<void> {
  const res = await fetch(
    `${stack.cloudflareUrl}/__control/custom_hostnames/${encodeURIComponent(hostname)}`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
  );
  expect(res.status, `fake cloudflare control for ${hostname}`).toBe(200);
}

/** Assigns `hostname` to the deck and runs "Check now" until the fake's answer makes it active. */
export async function assignActiveDomain(
  admin: APIRequestContext,
  deckId: string,
  hostname: string,
): Promise<{ id: string }> {
  const res = await admin.post('admin/domains', { data: { deckId, hostname } });
  expect(res.status(), `assign ${hostname}: ${await res.text()}`).toBe(201);
  const { id } = (await res.json()) as { id: string };
  const check = await admin.post(`admin/domains/${id}/check`);
  expect(check.status(), 'check now').toBeLessThan(300);
  const list = (await (await admin.get('admin/domains')).json()) as {
    domains: { id: string; status: string }[];
  };
  expect(list.domains.find((d) => d.id === id)?.status).toBe('active');
  return { id };
}

/** Signs `email` in on the deck host through the sign-in screen and the mailed link. */
export async function signInOnHost(page: Page, hostname: string, email: string): Promise<void> {
  await page.goto(hostUrl(hostname, '/sign-in'));
  await requestSignInLink(page, hostname, email);
}

/** The same from a sign-in screen that is already open, so its `next` is kept. */
export async function requestSignInLink(
  page: Page,
  hostname: string,
  email: string,
): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send sign-in link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  const link = await waitForCallbackLink(stack.mailboxUrl, email);
  expect(new URL(link).hostname, 'the mail names the deck host').toBe(hostname);
  await page.goto(link);
}
