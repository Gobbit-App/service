import { randomUUID } from 'node:crypto';
import { decisionLogger } from '../lib/decision-event';
import { logger } from '../lib/logger';
import type { MailDecisions } from './mail.events';
import { MailSendError, type Mailer, type MailMessage } from './mailer';

type MailOutcome = 'sent' | 'failed' | 'quota';

function outcomeOf(error: unknown): MailOutcome {
  if (!(error instanceof MailSendError)) return 'failed';
  return error.status === 429 || error.errorName?.endsWith('_quota_exceeded') ? 'quota' : 'failed';
}

/** D565: counts every real send (row + `mail.send` event); never the address or text. */
export function createRecordingMailer(opts: {
  inner: Mailer;
  repo: { insert(row: { kind: MailMessage['kind']; outcome: MailOutcome }): Promise<unknown> };
  decisions: ReturnType<typeof decisionLogger<MailDecisions>>;
  correlationId?: () => string | undefined;
}): Mailer {
  const bootId = randomUUID();

  async function record(
    kind: MailMessage['kind'],
    outcome: MailOutcome,
    id?: string,
  ): Promise<void> {
    const requestId = id ?? opts.correlationId?.();
    try {
      await opts.repo.insert({ kind, outcome });
    } catch (err) {
      // the send already happened; a lost counter row must not fail it
      logger.warn({ err, kind }, 'mail_sends insert failed');
    }
    opts.decisions.record('mail.send', {
      outcome,
      ...(outcome === 'sent' ? {} : { reason: outcome === 'quota' ? 'quota' : 'provider_error' }),
      kind,
      ...(requestId ? { requestId } : { bootId }),
    });
  }

  return {
    async send(msg) {
      try {
        await opts.inner.send(msg);
      } catch (error) {
        await record(msg.kind, outcomeOf(error), msg.requestId);
        throw error;
      }
      await record(msg.kind, 'sent', msg.requestId);
    },
  };
}
