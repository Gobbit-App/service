import { describe, expect, it, vi } from 'vitest';
import { captureLogger, expectDecision } from '../../test/capture-logger';
import { decisionLogger } from '../lib/decision-event';
import { createLogHash } from '../lib/log-hash';
import { createClosedAddressMailer } from './closed-address-mailer';
import type { MailDecisions } from './mail.events';
import type { MailMessage } from './mailer';

const msg: MailMessage = {
  to: 'Gone.Person@example.com',
  subject: 's',
  text: 't',
  html: '<p>t</p>',
  kind: 'invite',
};

function setup(closed: boolean) {
  const capture = captureLogger();
  const inner = { send: vi.fn(async (_m: MailMessage) => {}) };
  const isClosed = vi.fn(async (_e: string) => closed);
  const mailer = createClosedAddressMailer(inner, {
    isClosed,
    logHash: createLogHash('k'.repeat(32)),
    decisions: decisionLogger<MailDecisions>('mail', { parent: capture.logger }),
  });
  return { ...capture, inner, isClosed, mailer };
}

describe('closed-address mailer', () => {
  it('passes a send to an open address through', async () => {
    const t = setup(false);
    await t.mailer.send(msg);
    expect(t.inner.send).toHaveBeenCalledWith(msg);
  });

  it('drops a send to a closed address and records the decision without the address', async () => {
    const t = setup(true);
    await t.mailer.send({ ...msg, requestId: 'req-1' });
    await t.flush();
    expect(t.inner.send).not.toHaveBeenCalled();
    expect(t.isClosed).toHaveBeenCalledWith('gone.person@example.com');
    const line = expectDecision(t.lines, 'mail.send', {
      outcome: 'dropped',
      reason: 'account_closed',
    });
    expect(line).toMatchObject({ template: 'invite', requestId: 'req-1' });
    expect(line.emailHash).toEqual(expect.any(String));
    expect(JSON.stringify(line)).not.toMatch(/gone\.person/i);
  });

  it('lets allowClosed through without asking', async () => {
    const t = setup(true);
    await t.mailer.send({ ...msg, allowClosed: true });
    expect(t.inner.send).toHaveBeenCalled();
    expect(t.isClosed).not.toHaveBeenCalled();
  });
});
