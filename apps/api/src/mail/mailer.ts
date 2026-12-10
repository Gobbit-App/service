import type { MAIL_KINDS } from '../metrics/catalogue.js';

export type MailKind = (typeof MAIL_KINDS)[number];

/** Email message with recipient, subject, and text/html content. */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  kind: MailKind;
  /** D295: the provider drops a second send with the same key (a retried delivery). */
  idempotencyKey?: string;
  /** Request or job id for the `mail.send` event; never stored or sent to the provider. */
  requestId?: string;
  /** D572: only the account-closed mail may reach a closed address. */
  allowClosed?: boolean;
}

/** Abstract mailer interface for sending emails. */
export interface Mailer {
  send(msg: MailMessage): Promise<void>;
}

/** A provider refusal; `status`/`errorName` are the provider's, absent when it sent none. */
export class MailSendError extends Error {
  readonly status?: number;
  readonly errorName?: string;

  constructor(message: string, opts: { status?: number; errorName?: string } = {}) {
    super(message);
    this.name = 'MailSendError';
    this.status = opts.status;
    this.errorName = opts.errorName;
  }
}
