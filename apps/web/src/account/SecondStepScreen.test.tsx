import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithClient, testQueryClient } from '../test/render';

// The real `unwrap`, so the screen may read the status and `Retry-After` off the response.
const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../api/client', async (original) => ({
  ...(await original<typeof import('../api/client')>()),
  api: { GET: get, POST: post },
}));
const passkeys = vi.hoisted(() => ({ passkeysSupported: vi.fn(), getPasskey: vi.fn() }));
vi.mock('../lib/passkey', () => passkeys);
const { SecondStepScreen } = await import('./SecondStepScreen');

const CODE_LABEL = 'Code from your app or a recovery code';
const REMEMBER = /Remember this device for 14 days/;
const CREDENTIAL = { id: 'cred' };
const NOT_FRESH = "Confirm it's you to make this change.";

const ok = (data?: unknown) => ({ data, response: new Response(null, { status: 200 }) });
const fail = (status: number, type: string, headers: Record<string, string> = {}) => ({
  error: { type, status },
  response: new Response(null, { status, headers }),
});

let methods = { app: true, passkey: true };
/** What `POST /auth/second-step` and the passkey answer return. */
let answer: () => unknown = () => ok();

beforeEach(() => {
  methods = { app: true, passkey: true };
  answer = () => ok();
  get.mockReset().mockImplementation(async () => ok(methods));
  post.mockReset().mockImplementation(async (path: string) => {
    if (path === '/auth/second-step/passkey-options') return ok({ challenge: 'abc' });
    return answer();
  });
  passkeys.passkeysSupported.mockReset().mockReturnValue(true);
  passkeys.getPasskey.mockReset().mockResolvedValue(CREDENTIAL);
});

function show({
  next = '/d/home?i=1' as unknown,
  notFresh = false,
  queryClient = testQueryClient(),
  navigate = vi.fn(),
} = {}) {
  const signOut = vi.fn();
  renderWithClient(<SecondStepScreen next={next} notFresh={notFresh} signOut={signOut} />, {
    queryClient,
    navigate,
  });
  return { user: userEvent.setup(), signOut, navigate, queryClient };
}

const sent = (path: string) =>
  post.mock.calls.filter(([p]) => p === path).map(([, init]) => (init as { body: unknown }).body);

const passed = (navigate: ReturnType<typeof vi.fn>, to = '/d/home?i=1') =>
  vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(to, { replace: true }));

async function enterCode(user: ReturnType<typeof userEvent.setup>, code = '123456') {
  await user.type(await screen.findByRole('textbox'), code);
  await user.click(screen.getByRole('button', { name: 'Continue' }));
}

describe('SecondStepScreen (072)', () => {
  it.each([
    ['app and passkey', true, true, true, CODE_LABEL, true],
    ['app only', true, false, true, CODE_LABEL, false],
    // A recovery code is always a way through (FR-009).
    ['passkey only', false, true, true, 'Recovery code', true],
    ['app and passkey, browser without passkeys', true, true, false, CODE_LABEL, false],
    ['passkey only, browser without passkeys', false, true, false, 'Recovery code', false],
  ])('offers what works for %s', async (_name, app, passkey, supported, label, button) => {
    methods = { app, passkey };
    passkeys.passkeysSupported.mockReturnValue(supported);
    show();

    const field = await screen.findByLabelText(label);
    expect(field).toHaveAttribute('autocomplete', 'one-time-code');
    expect(field).not.toHaveAttribute('inputmode', 'numeric');
    expect(screen.queryByRole('button', { name: 'Use a passkey' }) !== null).toBe(button);
    expect(screen.getByRole('heading', { name: 'Second step' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: REMEMBER })).not.toBeChecked();
    expect(screen.getByText('Only on a device that is yours.')).toBeInTheDocument();
    expect(screen.getByText('Lost your device? Use a recovery code.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.queryByText(NOT_FRESH)).not.toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('says why when opened for a change', async () => {
    show({ notFresh: true });
    expect(await screen.findByText(NOT_FRESH)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: REMEMBER })).not.toBeChecked();
  });

  it.each([false, true])('sends a code, remember %s', async (remember) => {
    const { user, navigate } = show();
    await screen.findByLabelText(CODE_LABEL);
    if (remember) await user.click(screen.getByRole('switch', { name: REMEMBER }));
    await enterCode(user);
    await passed(navigate);
    expect(sent('/auth/second-step')).toEqual([
      expect.objectContaining({ code: '123456', ...(remember && { remember: true }) }),
    ]);
    if (!remember) expect(sent('/auth/second-step')[0]).not.toHaveProperty('remember', true);
  });

  it.each([false, true])('answers with a passkey, remember %s', async (remember) => {
    const { user, navigate } = show();
    const button = await screen.findByRole('button', { name: 'Use a passkey' });
    if (remember) await user.click(screen.getByRole('switch', { name: REMEMBER }));
    await user.click(button);
    await passed(navigate);
    expect(passkeys.getPasskey).toHaveBeenCalledWith({ challenge: 'abc' });
    const [body] = sent('/auth/second-step/passkey');
    expect(body).toMatchObject({ credential: CREDENTIAL, ...(remember && { remember: true }) });
    if (!remember) expect(body).not.toHaveProperty('remember', true);
  });

  it('stays usable when the passkey prompt is cancelled', async () => {
    passkeys.getPasskey.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    const { user, navigate } = show();
    const button = await screen.findByRole('button', { name: 'Use a passkey' });
    await user.click(button);
    await vi.waitFor(() => expect(passkeys.getPasskey).toHaveBeenCalled());
    await vi.waitFor(() => expect(button).toBeEnabled());
    expect(sent('/auth/second-step/passkey')).toEqual([]);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('a wrong code: message under the field, field selected and focused', async () => {
    answer = () => fail(422, '/problems/second-step-refused');
    const { user, navigate } = show();
    await enterCode(user);
    expect(await screen.findByRole('alert')).toHaveTextContent("That code didn't work.");
    const field = screen.getByLabelText<HTMLInputElement>(CODE_LABEL);
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(/That code didn't work\./);
    expect(field).toHaveFocus();
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 6]);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('a 429 says when to try again', async () => {
    answer = () => fail(429, '/problems/rate-limited', { 'Retry-After': '3600' });
    const { user, navigate } = show();
    const at = () =>
      new Date(Date.now() + 3_600_000).toLocaleTimeString(undefined, { timeStyle: 'short' });
    const before = at();
    await enterCode(user);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Too many tries.');
    expect([before, at()].some((time) => alert.textContent?.includes(time))).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('signs out', async () => {
    const { user, signOut } = show();
    await user.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(post).not.toHaveBeenCalled();
  });

  it.each([
    null,
    'https://evil.test/',
    '//evil.test',
    '/\\evil.test',
    '/sign-in',
    '/second-step',
    '/second-step?next=%2Fsettings',
  ])('goes home instead of next %j', async (next) => {
    const navigate = vi.fn();
    const { user } = show({ next, navigate });
    await enterCode(user);
    await passed(navigate, '/');
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('clears cached errors before going on, and keeps cached data', async () => {
    const queryClient = testQueryClient();
    queryClient.setQueryData(['kept'], 'data');
    await queryClient
      .fetchQuery({ queryKey: ['refused'], queryFn: () => Promise.reject(new Error('pending')) })
      .catch(() => undefined);
    const navigate = vi.fn(() => {
      expect(queryClient.getQueryState(['refused'])?.error ?? null).toBeNull();
      expect(queryClient.getQueryData(['kept'])).toBe('data');
    });
    const { user } = show({ queryClient, navigate });
    await enterCode(user);
    await passed(navigate);
  });
});
