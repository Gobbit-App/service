import { dehydrate } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SecondStepStatus } from '@gobbit/shared';
import { ApiError } from '../api/api-error';
import { shouldPersistQuery } from '../api/persist';
import { rememberSecondStepReturn } from './second-step-return';
import { renderInRouter } from '../test/render-in-router';

const passkey = vi.hoisted(() => ({
  passkeysSupported: vi.fn<() => boolean>(),
  createPasskey: vi.fn<(options: unknown) => Promise<unknown>>(),
  getPasskey: vi.fn<(options: unknown) => Promise<unknown>>(),
}));
vi.mock('../lib/passkey', () => passkey);
vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests } = await import('../test/api-mock');
const { SecondStepPage } = await import('./SecondStepPage');

const DATE = '2026-05-01T10:00:00.000Z';
const KEY = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const URI = `otpauth://totp/Gobbit:ada%40example.test?secret=${KEY}&issuer=Gobbit`;
const CODES = Array.from({ length: 10 }, (_, i) => `abcd-efgh-ijkl-mno${i}`);
const APP = { addedAt: DATE, lastUsedAt: null, paused: false };
const PASSKEY = { id: 'pk1', addedAt: DATE, lastUsedAt: DATE };

const NONE: SecondStepStatus = {
  app: null,
  passkeys: [],
  recoveryCodesLeft: 0,
  rememberedDevices: 0,
  required: false,
};
const WITH_APP: SecondStepStatus = { ...NONE, app: APP, recoveryCodesLeft: 8 };

let status: SecondStepStatus;
let confirm: () => Promise<unknown>;

async function setup(initial: Partial<SecondStepStatus> = {}) {
  status = { ...NONE, ...initial };
  const view = await renderInRouter(<SecondStepPage />);
  await screen.findByRole('region', { name: 'Authenticator app' });
  return view;
}
const region = (name: string) => within(screen.getByRole('region', { name }));
const click = (scope: ReturnType<typeof within>, name: string | RegExp) =>
  fireEvent.click(scope.getByRole('button', { name }));
const codeField = () => screen.getByRole('textbox', { name: 'Code from your app' });
const sent = (request: string) => requests.mock.calls.filter((c) => c[0] === request);

async function startApp() {
  click(region('Authenticator app'), 'Set up app');
  await screen.findByText(KEY);
}
function turnOn(code = '123456') {
  fireEvent.change(codeField(), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
}

beforeEach(() => {
  respond.mockReset();
  requests.mockClear();
  passkey.passkeysSupported.mockReset().mockReturnValue(true);
  passkey.createPasskey.mockReset().mockResolvedValue({ id: 'Y3JlZA' });
  confirm = async () => {
    status = WITH_APP;
    return { recoveryCodes: CODES };
  };
  respond.mockImplementation(async (request) => {
    switch (request) {
      case 'GET /me/second-step':
        return status;
      case 'POST /me/second-step/app':
        return { key: KEY, uri: URI };
      case 'POST /me/second-step/app/confirm':
        return confirm();
      case 'POST /me/second-step/passkeys/options':
        return { challenge: 'abc' };
      case 'POST /me/second-step/passkeys':
        status = { ...NONE, passkeys: [PASSKEY], recoveryCodesLeft: 10 };
        return { recoveryCodes: CODES };
      case 'POST /me/second-step/recovery-codes':
        return { recoveryCodes: CODES };
      case 'DELETE /me/second-step/app':
        status = { ...status, app: null };
        return null;
      case 'DELETE /me/second-step/passkeys/{id}':
        status = { ...status, passkeys: [] };
        return null;
      case 'DELETE /me/second-step/devices':
        status = { ...status, rememberedDevices: 0 };
        return null;
      default:
        throw new Error(`unexpected ${request}`);
    }
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('SecondStepPage (072)', () => {
  it.each([
    ['goes back to the deck the setup was opened from', '/d/family', '/d/family'],
    ['stays here when it was not opened from a deck', null, '/here'],
  ])('%s', async (_, from, end) => {
    rememberSecondStepReturn(from);
    const view = await setup();
    await startApp();
    turnOn();
    fireEvent.click(await screen.findByRole('button', { name: 'I saved them' }));
    await waitFor(() => expect(screen.queryByText(CODES[0]!)).not.toBeInTheDocument());
    expect(view.router.history.location.pathname).toBe(end);
  });

  it('has the three sections and no remembered devices when there are none', async () => {
    await setup();
    for (const name of ['Authenticator app', 'Passkeys', 'Recovery codes']) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
    }
    expect(screen.queryByRole('region', { name: 'Remembered devices' })).not.toBeInTheDocument();
  });

  it('sets up an app: QR with a text alternative, key, link, code, then the codes once', async () => {
    const view = await setup();
    await startApp();
    const cache = () =>
      JSON.stringify(dehydrate(view.queryClient, { shouldDehydrateQuery: shouldPersistQuery }));
    expect(cache()).not.toContain(KEY);
    expect(screen.getByRole('img', { name: /key below/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy key' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open in app' })).toHaveAttribute('href', URI);
    expect(codeField()).toHaveAttribute('autocomplete', 'one-time-code');
    turnOn();

    expect(await screen.findByText(CODES[0]!)).toBeInTheDocument();
    for (const code of CODES) expect(screen.getByText(code)).toBeInTheDocument();
    expect(screen.getByText(/shown once/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Copy/ })).toBeInTheDocument();
    expect(sent('POST /me/second-step/app/confirm')[0]?.[1]).toMatchObject({
      body: { code: '123456' },
    });

    expect(cache()).not.toContain(KEY);
    expect(cache()).not.toContain(CODES[0]);

    fireEvent.click(screen.getByRole('button', { name: 'I saved them' }));
    await waitFor(() => expect(screen.queryByText(CODES[0]!)).not.toBeInTheDocument());
    expect(screen.queryByText(KEY)).not.toBeInTheDocument();
  });

  it('adds a passkey through the browser and shows the codes of a first method', async () => {
    await setup();
    click(region('Passkeys'), 'Add a passkey');
    expect(await screen.findByText(CODES[0]!)).toBeInTheDocument();
    expect(passkey.createPasskey).toHaveBeenCalledWith({ challenge: 'abc' });
    expect(sent('POST /me/second-step/passkeys')[0]?.[1]).toMatchObject({
      body: { credential: { id: 'Y3JlZA' } },
    });
  });

  it('keeps focus on the selected field after a wrong code', async () => {
    confirm = async () => {
      throw new ApiError(422, { type: '/problems/second-step-refused' });
    };
    await setup();
    await startApp();
    turnOn('000000');
    expect(await screen.findByRole('alert')).toHaveTextContent(/code/i);
    const field = codeField() as HTMLInputElement;
    await waitFor(() => expect(field).toHaveFocus());
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 6]);
  });

  it('drops a setup the server no longer has', async () => {
    confirm = async () => {
      throw new ApiError(409, { type: '/problems/conflict' });
    };
    await setup();
    await startApp();
    turnOn();
    expect(await screen.findByRole('button', { name: 'Set up app' })).toBeInTheDocument();
    expect(screen.queryByText(KEY)).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('says passkeys are not available in this browser', async () => {
    passkey.passkeysSupported.mockReturnValue(false);
    await setup();
    expect(screen.getByRole('region', { name: 'Passkeys' })).toHaveTextContent(/not available/i);
    expect(
      region('Passkeys').queryByRole('button', { name: 'Add a passkey' }),
    ).not.toBeInTheDocument();
  });

  it('is off and says why when offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await setup({ rememberedDevices: 1 });
    for (const name of ['Set up app', 'Add a passkey', 'Forget remembered devices']) {
      const button = screen.getByRole('button', { name });
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button.getAttribute('data-tip')).toMatch(/You.re offline/);
      fireEvent.click(button);
    }
    expect(requests.mock.calls.every((c) => String(c[0]).startsWith('GET '))).toBe(true);
  });

  it.each([
    { section: 'Authenticator app', state: WITH_APP, path: 'app' },
    {
      section: 'Passkeys',
      state: { ...NONE, passkeys: [PASSKEY], recoveryCodesLeft: 8 },
      path: 'passkeys/{id}',
    },
  ])('confirms removing the last method ($section)', async ({ section, state, path }) => {
    await setup(state);
    click(region(section), /^Remove/);
    const sheet = within(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog')).toHaveTextContent(/second step turns off/i);
    expect(screen.getByRole('dialog')).not.toHaveTextContent(/deck tools/i);
    expect(sent(`DELETE /me/second-step/${path}`)).toHaveLength(0);
    click(sheet, 'Remove');
    await waitFor(() => expect(sent(`DELETE /me/second-step/${path}`)).toHaveLength(1));
  });

  it('also says deck tools turn off when the step is required', async () => {
    await setup({ ...WITH_APP, required: true });
    click(region('Authenticator app'), /^Remove/);
    expect(screen.getByRole('dialog')).toHaveTextContent(/second step turns off/i);
    expect(screen.getByRole('dialog')).toHaveTextContent(/deck tools/i);
  });

  it('does not warn of turning off while another method stays', async () => {
    await setup({ ...WITH_APP, passkeys: [PASSKEY], required: true });
    click(region('Authenticator app'), /^Remove/);
    expect(screen.getByRole('dialog')).not.toHaveTextContent(/turns? off/i);
  });

  it('asks before making new codes, then shows them', async () => {
    await setup(WITH_APP);
    expect(screen.getByRole('region', { name: 'Recovery codes' })).toHaveTextContent('8');
    click(region('Recovery codes'), 'Make new codes');
    expect(sent('POST /me/second-step/recovery-codes')).toHaveLength(0);
    click(within(screen.getByRole('dialog')), 'Make new codes');
    expect(await screen.findByText(CODES[9]!)).toBeInTheDocument();
  });

  it('forgets remembered devices with one action', async () => {
    await setup({ ...WITH_APP, rememberedDevices: 2 });
    expect(screen.getByRole('region', { name: 'Remembered devices' })).toHaveTextContent(
      '2 devices are not asked for the second step',
    );
    click(region('Remembered devices'), 'Forget remembered devices');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Remembered devices' })).not.toBeInTheDocument(),
    );
    expect(sent('DELETE /me/second-step/devices')).toHaveLength(1);
  });
});
