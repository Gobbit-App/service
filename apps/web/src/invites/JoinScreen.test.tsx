import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE_COPY } from '@gobbit/shared/authz';
import { ApiError } from '../api/api-error';
import { SIGN_IN_COPY } from '../ui/sign-in-copy';
import { renderWithClient, testQueryClient } from '../test/render';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests, mockConfig } = await import('../test/api-mock');
const { JoinScreen } = await import('./JoinScreen');

const waiting = { state: 'waiting', deckName: 'Family', inviterName: 'Ana Cohen', role: 'editor' };
const me = {
  user: { id: 'u1', email: 'a@b.c', displayName: 'Dana Levi' },
  profile: {
    username: null,
    firstName: null,
    lastName: null,
    location: null,
    avatar: null,
    initials: 'DL',
  },
  decks: [],
  isPlatformAdmin: false,
};

function answer(preview: unknown, signedIn: boolean, extra: Record<string, unknown> = {}) {
  respond.mockImplementation(async (request) => {
    if (request === 'GET /invites/preview') return preview;
    if (request === 'GET /me') {
      if (signedIn) return me;
      throw new ApiError(401, null);
    }
    if (request in extra) {
      const v = extra[request];
      if (v instanceof Error) throw v;
      return v;
    }
    return {};
  });
}

describe('JoinScreen (D470, D471)', () => {
  beforeEach(() => {
    respond.mockReset();
    requests.mockClear();
  });

  it('signed in: shows deck, inviter, role and who is signed in; Join accepts and opens the deck', async () => {
    answer(waiting, true, {
      'POST /invite-links/accept': { deck: { id: 'd1', slug: 'family', name: 'Family' } },
    });
    const { navigate } = renderWithClient(<JoinScreen token="tok" />);

    expect(await screen.findByRole('heading', { name: /Family/ })).toBeInTheDocument();
    expect(screen.getByText(/Ana Cohen/)).toBeInTheDocument();
    expect(screen.getByText(/editor/i)).toBeInTheDocument();
    expect(await screen.findByText(/Signed in as/)).toHaveTextContent('Dana Levi');

    await userEvent.setup().click(screen.getByRole('button', { name: 'Join' }));

    expect(requests).toHaveBeenCalledWith(
      'POST /invite-links/accept',
      expect.objectContaining({ body: { token: 'tok' } }),
    );
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/d/family'));
  });

  it('signed out: Join reveals the sign-in form, which posts the invite token', async () => {
    answer(waiting, false);
    renderWithClient(<JoinScreen token="tok" />);
    const user = userEvent.setup();

    await screen.findByRole('heading', { name: /Family/ });
    expect(screen.queryByText(/Signed in as/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: 'Join' }));
    await user.type(screen.getByLabelText('Email'), 'new@example.com');
    await user.click(screen.getByRole('button', { name: 'Send sign-in link' }));

    expect(requests).toHaveBeenCalledWith(
      'POST /auth/magic-link',
      expect.objectContaining({ body: { email: 'new@example.com', invite: 'tok' } }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('new@example.com');
  });

  it('signed out with Google on: the link carries the invite token', async () => {
    mockConfig.google = true;
    try {
      answer(waiting, false);
      renderWithClient(<JoinScreen token="a b&c" />);
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Join' }));
      expect(await screen.findByRole('link', { name: 'Continue with Google' })).toHaveAttribute(
        'href',
        '/api/auth/google/start?invite=a+b%26c',
      );
    } finally {
      mockConfig.google = false;
    }
  });

  it.each([
    ['used', /already (been )?used/i],
    ['revoked', /(revoked|cancelled|canceled)/i],
    ['expired', /expired/i],
    ['invalid', /no longer valid/i],
  ])('%s: says why and offers no Join', async (state, copy) => {
    answer({ state }, true);
    renderWithClient(<JoinScreen token="tok" />);

    expect(await screen.findByText(copy)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Join' })).not.toBeInTheDocument();
  });

  it('already a member (409): "You\'re already in" with a link to the deck', async () => {
    answer(waiting, true, {
      'POST /invite-links/accept': new ApiError(409, {
        type: '/problems/invite-link-already-member',
        status: 409,
        deck: { slug: 'family' },
      }),
    });
    renderWithClient(<JoinScreen token="tok" />);

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Join' }));

    expect(await screen.findByText("You're already in")).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/d/family');
    expect(screen.queryByRole('button', { name: 'Join' })).not.toBeInTheDocument();
  });
});

describe('JoinScreen in Hebrew (D498)', () => {
  const HEBREW = /[א-ת]/;
  const he = { ...waiting, language: 'he' };

  beforeEach(() => {
    respond.mockReset();
    requests.mockClear();
  });

  it('signed in: frames the page, isolates names, uses Hebrew copy and still accepts', async () => {
    answer(he, true, {
      'POST /invite-links/accept': { deck: { id: 'd1', slug: 'family', name: 'Family' } },
    });
    const { navigate } = renderWithClient(<JoinScreen token="tok" />);

    const heading = await screen.findByRole('heading', { name: /Family/ });
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('lang', 'he');
    expect(main).toHaveAttribute('dir', 'rtl');
    expect(heading.querySelector('bdi')).toHaveTextContent('Family');
    expect(screen.getByText('Ana Cohen').closest('bdi')).not.toBeNull();
    expect(main).toHaveTextContent(ROLE_COPY.he.labels.editor.label);
    expect(main).not.toHaveTextContent(/invited you|Signed in as/);
    expect((await screen.findByText('Dana Levi')).closest('bdi')).not.toBeNull();

    const join = screen.getByRole('button');
    expect(join).toHaveAccessibleName(HEBREW);
    await userEvent.setup().click(join);

    expect(requests).toHaveBeenCalledWith(
      'POST /invite-links/accept',
      expect.objectContaining({ body: { token: 'tok' } }),
    );
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/d/family'));
  });

  it('signed out: the sign-in form is Hebrew and still posts the invite token', async () => {
    answer(he, false);
    renderWithClient(<JoinScreen token="tok" />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button'));
    expect(screen.getByRole('main')).not.toHaveTextContent(/Email|Send sign-in link/);
    await user.type(screen.getByRole('textbox'), 'new@example.com');
    await user.click(screen.getByRole('button'));

    expect(requests).toHaveBeenCalledWith(
      'POST /auth/magic-link',
      expect.objectContaining({ body: { email: 'new@example.com', invite: 'tok' } }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(HEBREW);
  });

  it('a gone invite carries no deck, so it stays English (plan D495)', async () => {
    answer({ state: 'expired' }, true);
    renderWithClient(<JoinScreen token="tok" />);

    expect(await screen.findByRole('heading')).toHaveTextContent(/unavailable/i);
    expect(screen.getByRole('main')).not.toHaveAttribute('dir', 'rtl');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('JoinScreen with a password (065, FR-015, FR-021)', () => {
  beforeEach(() => {
    respond.mockReset();
    requests.mockClear();
  });

  it.each([
    ['en', 'Use a password', 'Email or username', 'Password', 'Sign in'],
    [
      'he',
      SIGN_IN_COPY.he.usePassword,
      SIGN_IN_COPY.he.identifier,
      SIGN_IN_COPY.he.password,
      SIGN_IN_COPY.he.signIn,
    ],
  ])(
    '%s: success stays on the invite, signed in, with nothing of the earlier member',
    async (language, use, identifier, passwordLabel, signIn) => {
      let signedIn = false;
      respond.mockImplementation(async (request) => {
        if (request === 'GET /invites/preview') return { ...waiting, language };
        if (request === 'GET /me') {
          if (signedIn) return me;
          throw new ApiError(401, null);
        }
        if (request === 'POST /auth/password/sign-in') signedIn = true;
        return {};
      });
      const queryClient = testQueryClient();
      queryClient.setQueryData(['deck', 'earlier'], { name: 'Earlier member' });
      const forgetDevice = vi.fn(async () => queryClient.clear());
      renderWithClient(<JoinScreen token="tok" forgetDevice={forgetDevice} />, { queryClient });
      const user = userEvent.setup();

      await user.click(await screen.findByRole('button'));
      await user.click(await screen.findByRole('button', { name: use }));
      await user.type(await screen.findByLabelText(identifier), 'ada');
      await user.type(await screen.findByLabelText(passwordLabel), 'correct horse battery');
      await user.click(await screen.findByRole('button', { name: signIn }));

      expect(await screen.findByText('Dana Levi', { exact: false })).toBeInTheDocument();
      expect(screen.queryByLabelText(passwordLabel)).toBeNull();
      expect(forgetDevice).toHaveBeenCalled();
      expect(queryClient.getQueryData(['deck', 'earlier'])).toBeUndefined();
      // Join is offered again, on the same invite.
      await user.click(await screen.findByRole('button'));
      expect(requests).toHaveBeenCalledWith(
        'POST /invite-links/accept',
        expect.objectContaining({ body: { token: 'tok' } }),
      );
    },
  );
});

describe('JoinScreen password link (065 T027)', () => {
  beforeEach(() => {
    respond.mockReset();
    requests.mockClear();
  });

  it('asks for a password link with the invite token', async () => {
    answer(waiting, false);
    renderWithClient(<JoinScreen token="tok" forgetDevice={async () => {}} />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Join' }));
    await user.click(await screen.findByRole('button', { name: 'Use a password' }));
    await user.click(await screen.findByRole('button', { name: 'Set or reset password' }));
    await user.type(await screen.findByLabelText('Email'), 'new@example.com');
    await user.click(await screen.findByRole('button', { name: 'Send password link' }));

    expect(requests).toHaveBeenCalledWith(
      'POST /auth/magic-link',
      expect.objectContaining({
        body: { email: 'new@example.com', invite: 'tok', setPassword: true },
      }),
    );
  });
});
