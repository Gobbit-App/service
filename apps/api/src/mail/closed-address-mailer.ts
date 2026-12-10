import { randomUUID } from 'node:crypto';
import { decisionLogger } from '../lib/decision-event';
import type { LogHash } from '../lib/log-hash';
import type { MailDecisions } from './mail.events';
import type { Mailer } from './mailer';

/** D572: drops a send to a closed address unless the call is the closing mail (`allowClosed`). */
export function createClosedAddressMailer(
  mailer: Mailer,
  deps: {
    isClosed(email: string): Promise<boolean>;
    logHash: LogHash;
    decisions: ReturnType<typeof decisionLogger<MailDecisions>>;
  },
): Mailer {
  const bootId = randomUUID();
  return {
    async send(msg) {
      if (!msg.allowClosed && (await deps.isClosed(msg.to.trim().toLowerCase()))) {
        deps.decisions.record('mail.send', {
          outcome: 'dropped',
          reason: 'account_closed',
          kind: msg.kind,
          template: msg.kind,
          emailHash: deps.logHash('email', msg.to),
          ...(msg.requestId ? { requestId: msg.requestId } : { bootId }),
        });
        return;
      }
      await mailer.send(msg);
    },
  };
}
