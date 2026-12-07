import { describe, it, expect } from 'vitest';
import { createMailer } from './create-mailer';
import { ConsoleMailer } from './console-mailer';

const db = {} as never;

describe('createMailer', () => {
  it('returns ConsoleMailer for console provider', () => {
    const mailer = createMailer({ MAIL_PROVIDER: 'console' }, db);
    expect(mailer).toBeInstanceOf(ConsoleMailer);
  });

  it('wraps the resend mailer provider', () => {
    const mailer = createMailer(
      {
        MAIL_PROVIDER: 'resend',
        RESEND_API_KEY: 'test-key',
        MAIL_FROM: 'noreply@gobbit.dev',
      },
      db,
    );
    expect(mailer).not.toBeInstanceOf(ConsoleMailer);
  });

  it('throws when resend provider lacks RESEND_API_KEY', () => {
    expect(() =>
      createMailer(
        {
          MAIL_PROVIDER: 'resend',
          MAIL_FROM: 'noreply@gobbit.dev',
        },
        db,
      ),
    ).toThrow('RESEND_API_KEY is required when MAIL_PROVIDER=resend');
  });

  it('throws when resend provider lacks MAIL_FROM', () => {
    expect(() =>
      createMailer(
        {
          MAIL_PROVIDER: 'resend',
          RESEND_API_KEY: 'test-key',
        },
        db,
      ),
    ).toThrow('MAIL_FROM is required when MAIL_PROVIDER=resend');
  });
});
