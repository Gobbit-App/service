import { MEMBER_NAME } from '@gobbit/shared';
import { ROLE_COPY } from '@gobbit/shared/authz';
import { frameOf, type Language } from '@gobbit/shared/i18n';
import { ACCOUNT_CLOSED_COPY, DECK_WAITING_COPY, MAIL_COPY, SECOND_STEP_COPY } from './copy';

export interface RenderedMail {
  subject: string;
  text: string;
  html: string;
}

/** HTML-escapes & < > " ' */
export function escapeHtml(s: string): string {
  const map: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return s.replace(/[&<>"']/g, (char) => map[char] || char);
}

/** English HTML stays unwrapped (byte-identical); Hebrew gets lang/dir on a root element (D497). */
function wrapHtml(html: string, language: Language): string {
  if (language === 'en') return html;
  const { lang, dir } = frameOf(language);
  return `<div lang="${lang}" dir="${dir}">${html}</div>`;
}

/** A mail that is an intro, one link and the link's rules. */
function linkEmail(
  subject: string,
  intro: string,
  link: string,
  rules: string,
  language: Language,
): RenderedMail {
  return {
    subject,
    text: `${intro}\n\n${link}\n\n${rules}`,
    html: wrapHtml(
      `<p>${escapeHtml(intro)}</p>\n<p><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>\n<p>${escapeHtml(rules)}</p>`,
      language,
    ),
  };
}

/** Renders the sign-in email: who asked, how long the link lives, and that it works once. */
export function signInEmail(p: {
  link: string;
  email: string;
  ttlMinutes: number;
  language?: Language;
}): RenderedMail {
  const language = p.language ?? 'en';
  const c = MAIL_COPY[language].signIn;
  return linkEmail(c.subject, c.intro(p), p.link, c.rules(p), language);
}

/** 065 D648: address and token travel in the fragment, so no access log sees them. */
export function setPasswordEmail(p: {
  appUrl: string;
  token: string;
  email: string;
  ttlMinutes: number;
  language?: Language;
}): RenderedMail {
  const language = p.language ?? 'en';
  const c = MAIL_COPY[language].setPassword;
  const link = `${p.appUrl}/set-password#t=${encodeURIComponent(p.token)}&email=${encodeURIComponent(p.email)}`;
  const rules = MAIL_COPY[language].signIn.rules(p);
  return linkEmail(c.subject, c.intro(p), link, rules, language);
}

/** Renders invite email template */
export function inviteEmail(p: {
  link: string;
  deckName: string;
  inviterName: string;
  role: string;
  ttlDays: number;
  language?: Language;
}): RenderedMail {
  const language = p.language ?? 'en';
  const c = MAIL_COPY[language].invite;
  const who = p.inviterName === MEMBER_NAME ? c.floorInviter : p.inviterName;
  // English keeps the raw role word (FR-009); Hebrew names the role by its label.
  const role =
    language === 'he'
      ? (ROLE_COPY.he.labels[p.role as keyof typeof ROLE_COPY.he.labels]?.label ?? p.role)
      : p.role;
  const strong = (s: string) => `<strong>${escapeHtml(s)}</strong>`;
  const intro = c.intro({ who, deck: `"${p.deckName}"`, role: `"${role}"` });
  return {
    subject: c.subject({ who, deck: p.deckName }),
    text: `${intro} ${c.accept} ${c.expires(p)}\n\n${p.link}`,
    html: wrapHtml(
      `<p>${c.intro({ who: strong(who), deck: strong(p.deckName), role: strong(role) })}</p>\n<p><a href="${escapeHtml(p.link)}">${c.acceptLink}</a></p>\n<p>${c.expires(p)}</p>`,
      language,
    ),
  };
}

/** 060: sent to the new owner after a hand-over; handedBy is the closing or handing-over person's display name; admin assignments pass none. */
export function deckOwnerEmail(p: {
  link: string;
  deckName: string;
  handedBy?: string;
  language?: Language;
}): RenderedMail {
  const language = p.language ?? 'en';
  const c = MAIL_COPY[language].deckOwner;
  const strong = (s: string) => `<strong>${escapeHtml(s)}</strong>`;
  const who = p.handedBy === MEMBER_NAME ? MAIL_COPY[language].invite.floorInviter : p.handedBy;
  const by = who ? c.byWho({ who }) : '';
  return {
    subject: c.subject({ deck: p.deckName }),
    text: `${c.intro({ deck: `"${p.deckName}"` })}${by && ` ${by}`}\n\n${p.link}`,
    html: wrapHtml(
      `<p>${c.intro({ deck: strong(p.deckName) })}${by && ` ${escapeHtml(by)}`}</p>\n<p><a href="${escapeHtml(p.link)}">${c.openLink}</a></p>`,
      language,
    ),
  };
}

/** 060: sent to each platform admin when a deck starts waiting for an owner (English, deckless). */
export function deckWaitingEmail(p: {
  link: string;
  deckName: string;
  members: number;
}): RenderedMail {
  const c = DECK_WAITING_COPY;
  return {
    subject: c.subject({ deck: p.deckName }),
    text: `${c.intro({ deck: `"${p.deckName}"`, members: p.members })}\n\n${p.link}`,
    html: `<p>${c.intro({ deck: `<strong>${escapeHtml(p.deckName)}</strong>`, members: p.members })}</p>\n<p><a href="${escapeHtml(p.link)}">${c.openLink}</a></p>`,
  };
}

/** 060: sent once when an account is closed; the token is in the query, never the path. */
export function accountClosedEmail(p: {
  link: string;
  eraseDate: string;
  handedOver: number;
  waiting: number;
  removed: number;
}): RenderedMail {
  const c = ACCOUNT_CLOSED_COPY;
  const lines = [
    c.personal,
    ...(p.handedOver ? [c.handedOver(p.handedOver)] : []),
    ...(p.waiting ? [c.waiting(p.waiting)] : []),
    ...(p.removed ? [c.removed(p.removed)] : []),
    c.erase(p.eraseDate),
  ];
  return {
    subject: c.subject,
    text: `${c.intro}\n\n${lines.join('\n')}\n\n${c.reopenLink}: ${p.link}`,
    html: `<p>${escapeHtml(c.intro)}</p>\n<ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>\n<p><a href="${escapeHtml(p.link)}">${c.reopenLink}</a></p>`,
  };
}

/**
 * D218: the double opt-in mail. Its wording depends on where the address came from: the landing
 * form, or the sign-in gate (029) for someone who isn't on Gobbit yet.
 */
export function waitlistConfirmEmail(p: {
  link: string;
  ttlDays: number;
  source: 'landing' | 'sign_in';
}): RenderedMail {
  const intro =
    p.source === 'sign_in'
      ? "You tried to sign in to Gobbit, but you're not on Gobbit yet. Confirm your address to join the waitlist, and we'll email you when there's a place for you."
      : "Thanks for your interest in Gobbit. Confirm your address to keep your place on the waitlist; we'll email you when there's a place for you.";
  const rules = `The link expires in ${p.ttlDays} days. If you didn't ask for this, ignore this email and we'll forget your address.`;
  return {
    subject:
      p.source === 'sign_in'
        ? 'Join the Gobbit waitlist'
        : 'Confirm your place on the Gobbit waitlist',
    text: `${intro}\n\n${p.link}\n\n${rules}`,
    html: `<p>${escapeHtml(intro)}</p>\n<p><a href="${escapeHtml(p.link)}">Confirm my address</a></p>\n<p>${escapeHtml(rules)}</p>`,
  };
}

/** D218: sent instead of a confirmation when the address already belongs to a user. */
export function waitlistExistingUserEmail(p: { signInUrl: string }): RenderedMail {
  const intro =
    'Someone (hopefully you) asked to join the Gobbit waitlist with this address, but you already have a Gobbit account.';
  const action = 'Sign in instead:';
  return {
    subject: 'You already have a Gobbit account',
    text: `${intro}\n\n${action} ${p.signInUrl}`,
    html: `<p>${escapeHtml(intro)}</p>\n<p>${escapeHtml(action)} <a href="${escapeHtml(p.signInUrl)}">${escapeHtml(p.signInUrl)}</a></p>`,
  };
}

/** 032: an admin invited a confirmed waitlist entry; the link signs them in (and makes their deck). */
export function waitlistInviteEmail(p: { link: string; ttlDays: number }): RenderedMail {
  const intro = "You're in: there's a place for you on Gobbit now.";
  const action = 'Open Gobbit to sign in and start your first deck:';
  const rules = `The link works once and expires in ${p.ttlDays} days. After that, sign in from the Gobbit sign-in screen with this address any time.`;
  return {
    subject: "You're in — welcome to Gobbit",
    text: `${intro}\n\n${action}\n${p.link}\n\n${rules}\n\nGobbit`,
    html: `<p>${escapeHtml(intro)}</p>\n<p>${escapeHtml(action)}</p>\n<p><a href="${escapeHtml(p.link)}">Open Gobbit</a></p>\n<p>${escapeHtml(rules)}</p>\n<p>Gobbit</p>`,
  };
}

/** D296/FR-011: a due reminder — title, deck, deadline and a link; never the card body. */
export function reminderDueEmail(p: {
  title: string;
  deckName: string;
  due: string;
  link: string;
  settingsLink: string;
}): RenderedMail {
  const line = `"${p.title}" in ${p.deckName} is due ${p.due}.`;
  const footer =
    'You get this because you can mark this reminder done. Turn reminder emails off in Settings.';
  return {
    subject: `Reminder: ${p.title}`,
    text: `${line}\n\n${p.link}\n\n${footer}\n${p.settingsLink}`,
    html: `<p>${escapeHtml(line)}</p>\n<p><a href="${escapeHtml(p.link)}">Open the reminder</a></p>\n<p><small>${escapeHtml(footer)} <a href="${escapeHtml(p.settingsLink)}">Settings</a></small></p>`,
  };
}

export type SecondStepChange =
  | 'app_added'
  | 'app_removed'
  | 'passkey_added'
  | 'passkey_removed'
  | 'codes_replaced'
  | 'app_paused'
  | 'recovery_used'
  | 'reset';

/** 072 FR-007: a method or the codes changed, a code was used, or app codes are paused. */
export function secondStepChangeEmail(p: {
  change: SecondStepChange;
  /** The first method was just added. */
  first?: boolean;
  /** The last method was just removed. */
  off?: boolean;
  /** After a recovery code was used. */
  codesLeft?: number;
}): RenderedMail {
  const c = SECOND_STEP_COPY;
  const lines = [
    c[p.change].intro,
    ...(p.codesLeft === undefined ? [] : [c.codesLeft(p.codesLeft)]),
    ...(p.first ? [c.olderTokens] : []),
    ...(p.off ? [c.turnedOff] : []),
    ...(p.change === 'reset' ? [c.resetTokens] : []),
    p.change === 'reset' ? c.resetNotAsked : c.notYou,
  ];
  return {
    subject: c[p.change].subject,
    text: lines.join('\n\n'),
    html: lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('\n'),
  };
}
