import { describe, expect, it, vi } from 'vitest';
import { captureLogger, expectDecision } from '../../test/capture-logger';
import { decisionLogger } from '../lib/decision-event';
import { ConsoleMailer } from './console-mailer';
import { createMailer } from './create-mailer';
import { MailSendError, type MailMessage } from './mailer';
import { createRecordingMailer } from './recording-mailer';
import { ResendMailer } from './resend-mailer';
import { SmtpMailer } from './smtp-mailer';

type MailDecisions = {
  'mail.send': {
    outcome: 'sent' | 'failed' | 'quota';
    reason: 'provider_error' | 'quota';
    kind: string;
  };
};

const ADDRESS = 'secret.person@example.com';
const msg: MailMessage = {
  to: ADDRESS,
  subject: 'Hello secret subject',
  text: 'body text',
  html: '<p>body</p>',
  kind: 'invite',
};

function setup(opts: { sendError?: unknown; insertError?: Error } = {}) {
  const capture = captureLogger();
  const inner = {
    send: vi.fn(async (_m: MailMessage) => {
      if (opts.sendError) throw opts.sendError;
    }),
  };
  const repo = {
    insert: vi.fn(async (_row: { kind: string; outcome: string }) => {
      if (opts.insertError) throw opts.insertError;
    }),
  };
  const mailer = createRecordingMailer({
    inner,
    repo,
    decisions: decisionLogger<MailDecisions>('mail', { parent: capture.logger }),
    correlationId: () => 'req-1',
  });
  return { ...capture, inner, repo, mailer };
}

describe('recording mailer', () => {
  it('records sent and the mail.send event on success', async () => {
    const t = setup();
    await t.mailer.send(msg);
    await t.flush();
    expect(t.inner.send).toHaveBeenCalledWith(msg);
    expect(t.repo.insert).toHaveBeenCalledWith({ kind: 'invite', outcome: 'sent' });
    const line = expectDecision(t.lines, 'mail.send', { outcome: 'sent' });
    expect(line).toMatchObject({ kind: 'invite', requestId: 'req-1' });
  });

  it('uses the message request id over the mailer correlation id', async () => {
    const t = setup();
    await t.mailer.send({ ...msg, requestId: 'job-9' });
    await t.flush();
    const line = expectDecision(t.lines, 'mail.send', { outcome: 'sent' });
    expect(line).toMatchObject({ requestId: 'job-9' });
    expect(JSON.stringify(line)).not.toContain(ADDRESS);
  });

  it('falls back to a boot id when no request id is available', async () => {
    const capture = captureLogger();
    const mailer = createRecordingMailer({
      inner: { send: async () => {} },
      repo: { insert: async () => {} },
      decisions: decisionLogger<MailDecisions>('mail', { parent: capture.logger }),
    });
    await mailer.send(msg);
    await capture.flush();
    const line = expectDecision(capture.lines, 'mail.send', { outcome: 'sent' });
    expect(line).toMatchObject({ bootId: expect.any(String) });
    expect(line).not.toHaveProperty('requestId');
  });

  it('records failed on a provider error and rethrows it unchanged', async () => {
    const error = new MailSendError('Resend send failed: down', { status: 500 });
    const t = setup({ sendError: error });
    await expect(t.mailer.send(msg)).rejects.toBe(error);
    await t.flush();
    expect(t.repo.insert).toHaveBeenCalledWith({ kind: 'invite', outcome: 'failed' });
    expectDecision(t.lines, 'mail.send', { outcome: 'failed', reason: 'provider_error' });
  });

  it.each([
    ['status 429', new MailSendError('x', { status: 429 })],
    ['a quota name', new MailSendError('x', { status: 403, errorName: 'daily_quota_exceeded' })],
    ['a monthly quota name', new MailSendError('x', { errorName: 'monthly_quota_exceeded' })],
  ])('records quota for %s', async (_label, error) => {
    const t = setup({ sendError: error });
    await expect(t.mailer.send(msg)).rejects.toBe(error);
    await t.flush();
    expect(t.repo.insert).toHaveBeenCalledWith({ kind: 'invite', outcome: 'quota' });
    expectDecision(t.lines, 'mail.send', { outcome: 'quota', reason: 'quota' });
  });

  it('records failed for a message that merely contains "quota"', async () => {
    const t = setup({ sendError: new Error('over your quota, says the text') });
    await expect(t.mailer.send(msg)).rejects.toThrow('quota');
    await t.flush();
    expect(t.repo.insert).toHaveBeenCalledWith({ kind: 'invite', outcome: 'failed' });
  });

  it('swallows a failed insert on success and on failure', async () => {
    const ok = setup({ insertError: new Error('db down') });
    await expect(ok.mailer.send(msg)).resolves.toBeUndefined();

    const sendError = new Error('provider down');
    const bad = setup({ insertError: new Error('db down'), sendError });
    await expect(bad.mailer.send(msg)).rejects.toBe(sendError);
  });

  it('puts no address or message text in the event', async () => {
    const t = setup();
    await t.mailer.send(msg);
    await t.flush();
    const json = JSON.stringify(t.lines.filter((l) => l.event === 'mail.send'));
    expect(json).toContain('mail.send');
    expect(json).not.toContain(ADDRESS);
    expect(json).not.toContain('secret subject');
    expect(json).not.toContain('body text');
  });
});

describe('createMailer wrapping', () => {
  const db = {} as never;
  const from = 'noreply@gobbit.dev';

  it('wraps resend and smtp mailers', () => {
    const resend = createMailer(
      { MAIL_PROVIDER: 'resend', RESEND_API_KEY: 'k', MAIL_FROM: from },
      db,
    );
    const smtp = createMailer(
      { MAIL_PROVIDER: 'smtp', SMTP_URL: 'smtp://localhost:1025', MAIL_FROM: from },
      db,
    );
    expect(resend).not.toBeInstanceOf(ResendMailer);
    expect(smtp).not.toBeInstanceOf(SmtpMailer);
  });

  it('leaves the console mailer bare', () => {
    expect(createMailer({ MAIL_PROVIDER: 'console' }, db)).toBeInstanceOf(ConsoleMailer);
  });
});
