import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '../api/api-error';
import { setDeckHost } from '../app/host';
import { SignInForm } from './SignInForm';
import { SIGN_IN_COPY } from './sign-in-copy';

async function submit(email: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Email'), email);
  await user.click(screen.getByRole('button', { name: 'Send sign-in link' }));
  return user;
}

describe('SignInForm', () => {
  it('sends the trimmed email and shows the inbox message', async () => {
    const onSubmit = vi.fn(async () => {});
    render(<SignInForm onSubmit={onSubmit} />);

    await submit('  ada@example.com ');

    expect(onSubmit).toHaveBeenCalledWith('ada@example.com');
    expect(await screen.findByRole('status')).toHaveTextContent('ada@example.com');
  });

  it('passes the invite token with the address when given', async () => {
    const onSubmit = vi.fn(async () => {});
    render(<SignInForm onSubmit={onSubmit} invite="tok" />);

    await submit('ada@example.com');

    expect(onSubmit).toHaveBeenCalledWith('ada@example.com', 'tok');
  });

  it('shows one message that covers both a sign-in link and the waitlist (D222)', async () => {
    render(<SignInForm onSubmit={async () => {}} />);

    await submit('ada@example.com');

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('a sign-in link is on its way');
    expect(status).toHaveTextContent('a link to join the waitlist');
  });

  it('disables the button while sending', async () => {
    let finish!: () => void;
    const onSubmit = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<SignInForm onSubmit={onSubmit} />);

    await submit('ada@example.com');

    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();
    finish();
    expect(await screen.findByText('Check your inbox')).toBeInTheDocument();
  });

  it('explains rate limiting on 429', async () => {
    render(<SignInForm onSubmit={() => Promise.reject(new ApiError(429, null))} />);

    await submit('ada@example.com');

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many requests');
  });

  it('shows a generic error otherwise and keeps the email', async () => {
    render(<SignInForm onSubmit={() => Promise.reject(new TypeError('offline'))} />);

    await submit('ada@example.com');

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't send the link");
    expect(screen.getByLabelText('Email')).toHaveValue('ada@example.com');
  });

  it('returns to an empty form from the sent state', async () => {
    render(<SignInForm onSubmit={async () => {}} />);

    const user = await submit('ada@example.com');
    await user.click(await screen.findByRole('button', { name: 'Use a different email' }));

    expect(screen.getByLabelText('Email')).toHaveValue('');
  });

  describe('copy prop (054, D498)', () => {
    const HEBREW = /[א-ת]/;
    const hebrew = async () => SIGN_IN_COPY.he;

    it('shows the check-your-mail message in Hebrew with the address', async () => {
      render(<SignInForm onSubmit={async () => {}} copy={await hebrew()} />);

      const user = userEvent.setup();
      await user.type(screen.getByRole('textbox'), 'ada@example.com');
      await user.click(screen.getByRole('button', { name: HEBREW }));

      const status = await screen.findByRole('status');
      expect(status).toHaveTextContent(HEBREW);
      expect(status).toHaveTextContent('ada@example.com');
      expect(status).not.toHaveTextContent('Check your inbox');
    });

    it('shows Hebrew errors for 429 and for other failures', async () => {
      for (const error of [new ApiError(429, null), new TypeError('offline')]) {
        const { unmount } = render(
          <SignInForm onSubmit={() => Promise.reject(error)} copy={await hebrew()} />,
        );
        const user = userEvent.setup();
        await user.type(screen.getByRole('textbox'), 'ada@example.com');
        await user.click(screen.getByRole('button', { name: HEBREW }));

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent(HEBREW);
        expect(alert).not.toHaveTextContent(/Too many requests|Couldn't send/);
        unmount();
      }
    });
  });

  it('shows "Continue with Google" as a plain link only when given a href', () => {
    const { rerender } = render(<SignInForm onSubmit={async () => {}} />);
    expect(screen.queryByRole('link', { name: 'Continue with Google' })).toBeNull();

    rerender(<SignInForm onSubmit={async () => {}} googleHref="/api/auth/google/start" />);
    expect(screen.getByRole('link', { name: 'Continue with Google' })).toHaveAttribute(
      'href',
      '/api/auth/google/start',
    );
  });
});

describe('SignInForm on a deck host (062 FR-012)', () => {
  afterEach(() => setDeckHost(null));

  it('hides Google and uses the deck language', () => {
    setDeckHost({
      deckId: 'd',
      slug: 's',
      name: 'N',
      language: 'he',
      mainUrl: 'https://m.example',
    });
    render(<SignInForm onSubmit={async () => {}} googleHref="/g" copy={SIGN_IN_COPY.he} />);
    expect(screen.queryByRole('link', { name: SIGN_IN_COPY.he.google })).toBeNull();
    expect(screen.getByLabelText(SIGN_IN_COPY.he.email)).toBeInTheDocument();
  });
});

describe('SignInForm with a password (065, D656)', () => {
  const password = { forgetDevice: async () => {}, onSignedIn: () => {} };
  afterEach(() => setDeckHost(null));

  it('shows the mail form first; "Use a password" swaps in the password form and back', async () => {
    render(<SignInForm onSubmit={async () => {}} password={password} googleHref="/g" />);
    const user = userEvent.setup();

    expect(await screen.findByLabelText('Email')).toBeInTheDocument();
    expect(screen.queryByLabelText('Password')).toBeNull();

    await user.click(await screen.findByRole('button', { name: 'Use a password' }));
    expect(await screen.findByLabelText('Password')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send sign-in link' })).toBeNull();
    expect(await screen.findByRole('link', { name: 'Continue with Google' })).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: 'Email me a link instead' }));
    expect(await screen.findByRole('button', { name: 'Send sign-in link' })).toBeInTheDocument();
  });

  it('is absent on a deck host', async () => {
    setDeckHost({
      deckId: 'd',
      slug: 's',
      name: 'N',
      language: 'en',
      mainUrl: 'https://m.example',
    });
    render(<SignInForm onSubmit={async () => {}} password={password} />);
    expect(await screen.findByLabelText('Email')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use a password' })).toBeNull();
  });
});

describe('SignInForm "Set or reset password" (065 T027)', () => {
  const password = { forgetDevice: async () => {}, onSignedIn: () => {} };

  async function toSetPassword(onSubmit: () => Promise<void>, invite?: string) {
    render(<SignInForm onSubmit={onSubmit} password={password} {...(invite ? { invite } : {})} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Use a password' }));
    await user.click(await screen.findByRole('button', { name: 'Set or reset password' }));
    return user;
  }

  it.each([undefined, 'tok'])(
    'mails a password link with its own sent message (invite %s)',
    async (invite) => {
      const onSubmit = vi.fn(async () => {});
      const user = await toSetPassword(onSubmit, invite);

      await user.type(await screen.findByLabelText('Email'), 'ada@example.com');
      await user.click(await screen.findByRole('button', { name: 'Send password link' }));

      expect(onSubmit).toHaveBeenCalledWith('ada@example.com', invite, true);
      const status = await screen.findByRole('status');
      expect(status).toHaveTextContent('a link to set a password is on its way');
      expect(status).toHaveTextContent('a link to join the waitlist');
    },
  );

  it('has one secondary button in either form, with Google on', async () => {
    const { container } = render(
      <SignInForm
        onSubmit={async () => {}}
        googleHref="/api/auth/google/start"
        password={{ forgetDevice: async () => {}, onSignedIn: () => {} }}
      />,
    );
    const secondary = () => container.querySelectorAll('.button--ghost');
    expect(secondary()).toHaveLength(1);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Use a password' }));
    expect(secondary()).toHaveLength(1);
  });

  it('goes back to the password form', async () => {
    const user = await toSetPassword(async () => {});
    await user.click(await screen.findByRole('button', { name: 'Use a password' }));
    expect(await screen.findByLabelText('Password')).toBeInTheDocument();
  });

  it('points a refused sign-in to the mail link and to a new password (US1 3)', () => {
    expect(SIGN_IN_COPY.en.refused).toMatch(/link/);
    expect(SIGN_IN_COPY.en.refused).toMatch(/new password/);
    expect(SIGN_IN_COPY.he.refused).toContain('סיסמה חדשה');
  });
});
