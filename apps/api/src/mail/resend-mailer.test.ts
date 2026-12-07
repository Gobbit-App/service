import { describe, expect, it } from 'vitest';
import { MailSendError, type MailMessage } from './mailer';
import { ResendMailer, type ResendLike } from './resend-mailer';

const msg: MailMessage = {
  to: 'a@example.com',
  subject: 's',
  text: 't',
  html: '<p>t</p>',
  kind: 'sign_in',
};

function mailerWith(error: unknown) {
  const client = { emails: { send: async () => ({ error }) } } as unknown as ResendLike;
  return new ResendMailer({ apiKey: 'k', from: 'f@example.com', client });
}

describe('ResendMailer typed error', () => {
  it('carries status and name, message unchanged', async () => {
    const err = await mailerWith({
      message: 'Too many',
      statusCode: 429,
      name: 'daily_quota_exceeded',
    })
      .send(msg)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MailSendError);
    expect(err).toMatchObject({
      status: 429,
      errorName: 'daily_quota_exceeded',
      message: 'Resend send failed: Too many',
    });
  });

  it('leaves status and name undefined when the provider sends none', async () => {
    const err = (await mailerWith({ message: 'boom' })
      .send(msg)
      .catch((e: unknown) => e)) as MailSendError;
    expect(err).toBeInstanceOf(MailSendError);
    expect(err.status).toBeUndefined();
    expect(err.errorName).toBeUndefined();
  });
});
