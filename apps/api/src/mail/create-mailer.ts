import { ConsoleMailer } from './console-mailer';
import { ResendMailer } from './resend-mailer';
import { SmtpMailer } from './smtp-mailer';
import { type Mailer } from './mailer';
import { createRecordingMailer } from './recording-mailer';
import { decisionLogger } from '../lib/decision-event';
import { createMailSendsRepo } from '../repositories/mail-sends.repo';
import type { Db } from '@gobbit/db';
import { MAIL_DECISION_LEVELS, type MailDecisions } from './mail.events';

/** Environment variables for mailer configuration. */
export interface MailEnv {
  MAIL_PROVIDER: 'resend' | 'console' | 'smtp';
  SMTP_URL?: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
}

/** Create a mailer instance based on environment configuration. */
export function createMailer(env: MailEnv, db: Db): Mailer {
  const record = (inner: Mailer) =>
    createRecordingMailer({
      inner,
      repo: createMailSendsRepo(db),
      decisions: decisionLogger<MailDecisions>('mail', { levels: MAIL_DECISION_LEVELS }),
    });
  if (env.MAIL_PROVIDER === 'resend') {
    if (!env.RESEND_API_KEY) {
      throw new Error('RESEND_API_KEY is required when MAIL_PROVIDER=resend');
    }
    if (!env.MAIL_FROM) {
      throw new Error('MAIL_FROM is required when MAIL_PROVIDER=resend');
    }
    return record(new ResendMailer({ apiKey: env.RESEND_API_KEY, from: env.MAIL_FROM }));
  }
  if (env.MAIL_PROVIDER === 'smtp') {
    if (!env.SMTP_URL) throw new Error('SMTP_URL is required when MAIL_PROVIDER=smtp');
    if (!env.MAIL_FROM) throw new Error('MAIL_FROM is required when MAIL_PROVIDER=smtp');
    return record(new SmtpMailer({ url: env.SMTP_URL, from: env.MAIL_FROM }));
  }
  return new ConsoleMailer();
}
