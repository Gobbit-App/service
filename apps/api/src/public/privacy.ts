import {
  ACCOUNT_UNDO_DAYS,
  INGEST_RAW_RETENTION_DAYS,
  ITEM_UNDELETE_DAYS,
  MAGIC_LINK_RETENTION_DAYS,
  REMEMBER_DEVICE_DAYS,
  SEARCH_QUERY_RETENTION_DAYS,
  WAITLIST_PENDING_RETENTION_DAYS,
  type AppConfig,
} from '@gobbit/shared';
import { stagingSuffix } from '@gobbit/shared/environment';
import { REPORT_RETENTION_DAYS } from '@gobbit/shared/reports';
import type { Env } from '../env';
import { h, type Html } from './html';
import { layout } from './layout';
import { privacyUrl, TAKE_DOWN_ID } from './public-url';

export const PRIVACY_EMAIL = 'admin@thegobbit.app';
export const TAKE_DOWN_EMAIL = 'takedown@thegobbit.app';
/** Changes with the text, not with a deploy. */
const UPDATED = '1 January 2027';
/** Set in the backup tool, not by our code: change both together (infra/README.md, Production). */
const BACKUP_RETENTION_DAYS = 30;

export type PrivacyView = {
  /** APP_URL origin (no trailing slash). */
  origin: string;
  /** What this server has switched on, so the notice names only the services in use. */
  config: Pick<AppConfig, 'search' | 'ingest' | 'push' | 'analytics' | 'auth'>;
  days: Pick<Env, 'SESSION_TTL_DAYS' | 'USERNAME_HOLD_DAYS'>;
};

const PRIVACY_CSS =
  'section{margin-block-start:1.75rem}section p{margin-block:.5rem}section ul{margin-block:.5rem;padding-inline-start:1.25rem}section li{margin-block:.35rem}';

const mail = (address: string): Html => h`<a href="mailto:${address}">${address}</a>`;

function aiServices({ search, ingest }: PrivacyView['config']): Html | '' {
  if (!search.semantic && !search.ask && !ingest.enabled) return '';
  return h`<li><strong>AI providers</strong> (OpenRouter, OpenAI and Anthropic):
${search.semantic ? 'the text of cards and what you type in search, so search can match by meaning. ' : ''}${search.ask ? 'Your question and the cards that may answer it, when you use Ask. ' : ''}${ingest.enabled ? 'For members who have smart sharing, the content they share, so it can be turned into a card. ' : ''}We don't send them your name or email address, but text you write or share may contain personal details.</li>`;
}

/** E7a: the privacy notice. One static page for everyone; retention periods come from the code's constants. */
export function privacyPage({ origin, config, days }: PrivacyView): string {
  const main = h`<h1>Privacy notice</h1>
<p class="muted">Last updated ${UPDATED}</p>
<p>This notice covers Gobbit at thegobbit.app, and decks we run there that use their own web address. Gobbit is run by The Gobbits, who decide how your data is used. For anything about your data, write to ${mail(PRIVACY_EMAIL)}.</p>

<section>
<h2>What we keep</h2>
<ul>
<li><strong>Your account:</strong> your email address, and the username, name, location and photo you choose to add.</li>
<li><strong>Your password, if you set one:</strong> only in a protected form (a salted Argon2id hash). We can't read it.</li>
<li><strong>The second step at sign-in, if you set it up:</strong> your authenticator app's key, encrypted; for each passkey, its public key and id, how your device connects to it, and a use counter; your recovery codes, only as hashes; and when you added or used them and passed the step. If you choose to remember a device, a hash of that device's cookie and the dates.</li>
${config.auth.google ? h`<li><strong>Google sign-in, if you use it:</strong> the id Google gives your account. Google also tells us your email address, which we use to find your Gobbit account.</li>` : ''}
<li><strong>What you add:</strong> cards, images and files, links you share, survey answers, favorites, reactions and reports.</li>
<li><strong>Decks and invites:</strong> the decks you belong to, your role, and the email addresses you invite.</li>
<li><strong>Activity:</strong> who changed which card and when, and what people search for. A visitor's search is kept without a name.</li>
<li><strong>Sign-in and security:</strong> the browser you signed in with, and the email and IP address behind each request for a sign-in link.</li>
${config.push ? h`<li><strong>Notifications, if you turn them on:</strong> the address your browser gives us for each device, and the name of the browser.</li>` : ''}
<li><strong>The waitlist:</strong> your email address, who Gobbit is for, your note, and which link brought you here.</li>
</ul>
</section>

<section>
<h2>Why we use it</h2>
<ul>
<li><strong>To give you the service you asked for:</strong> your account, your decks, search, invites and the emails that go with them.</li>
<li><strong>To keep Gobbit safe and working,</strong> which is in our and our members' interest: limiting abuse, handling reports, fixing problems and improving search.</li>
<li><strong>Because you agreed:</strong> ${config.analytics ? 'usage statistics and notifications' : 'notifications'}, which you can turn off at any time in Settings.</li>
</ul>
<p>We don't sell your data and we don't show ads.</p>
</section>

<section>
<h2>Who can see it</h2>
<p>Members of a deck see its cards, and the username, name and photo of the members who added them. Owners and maintainers also see the deck's activity. Cards in a public deck can be seen by anyone, without the names of the people who added them.</p>
<p>The people who run Gobbit can reach stored data when they need to, to fix a problem or answer a request.</p>
</section>

<section>
<h2>Companies that help us run it</h2>
<ul>
<li><strong>UpCloud</strong> hosts the service and its database, in Frankfurt, Germany.</li>
<li><strong>Cloudflare</strong> carries the traffic between you and the service, and forwards email sent to us.</li>
<li><strong>Resend</strong> sends our emails, so it handles your address and what the email says.</li>
<li><strong>Cloudinary</strong> stores and delivers images, video, audio and PDFs, so it sees your IP address when your browser loads them.</li>
<li><strong>Grafana Cloud</strong> (Grafana Labs) holds our monitoring data in the European Union for 14 days: server measurements and shortened warning and error records from the app, without email or IP addresses or card content.</li>
${aiServices(config)}
${config.push ? h`<li><strong>Your browser's push service</strong> (for example Apple, Google or Mozilla) delivers the notifications you turn on.</li>` : ''}
${config.auth.google ? h`<li><strong>Google,</strong> only if you choose to sign in with it.</li>` : ''}
</ul>
<p>Some of these companies handle data outside the European Union, including in the United States.</p>
<p>When a card holds a link, our server opens that page to make a preview. Some preview images load straight from the other site, which then sees your IP address.</p>
</section>

<section>
<h2>Cookies and your device</h2>
<p>We use a cookie to keep you signed in${config.auth.google ? ', and a short-lived one while you sign in with Google' : ''}. If you choose "Remember this device" at the second step, another cookie keeps that choice for ${REMEMBER_DEVICE_DAYS} days. There are no advertising or tracking cookies.</p>
<p>The app also keeps things in your browser so it works offline and remembers your choices: the decks you've opened, unfinished drafts, recent searches and settings such as the theme.</p>
${config.analytics ? h`<p>If you allow it, we count which kinds of pages and features are used, on our own server. For members, each count carries your member id, not your name or email address. Nothing is counted until you say yes.</p>` : ''}
</section>

<section>
<h2>How long we keep it</h2>
<ul>
<li><strong>Your account:</strong> until you delete it. It closes at once and is erased after ${ACCOUNT_UNDO_DAYS} days, so you can change your mind. Your username stays reserved for ${days.USERNAME_HOLD_DAYS} days after that.</li>
<li><strong>Second step:</strong> your app key, passkeys and recovery codes until you remove them or your account is erased. A remembered device lasts ${REMEMBER_DEVICE_DAYS} days, then it is deleted by a daily clean-up.</li>
<li><strong>Cards you added to shared decks</strong> stay in the deck, without your name. The same goes for survey answers, reports and the activity history.</li>
<li><strong>Deleted cards</strong> can be restored for ${ITEM_UNDELETE_DAYS} days, then they are removed.</li>
<li><strong>Searches:</strong> ${SEARCH_QUERY_RETENTION_DAYS} days.</li>
<li><strong>The original content of things you share:</strong> ${INGEST_RAW_RETENTION_DAYS} days after the share is handled.</li>
<li><strong>Closed reports:</strong> ${REPORT_RETENTION_DAYS} days.</li>
<li><strong>Waitlist sign-ups you never confirm:</strong> ${WAITLIST_PENDING_RETENTION_DAYS} days after the link expires. Confirmed ones stay until you join or ask us to remove them.</li>
<li><strong>Sign-in:</strong> you are signed out after ${days.SESSION_TTL_DAYS} days without use. Records of sign-in links are deleted ${MAGIC_LINK_RETENTION_DAYS} days after the link expires.</li>
</ul>
<p>We keep database backups for ${BACKUP_RETENTION_DAYS} days, away from the server that runs Gobbit. Deleted data can remain in them for that long.</p>
</section>

<section id="your-rights">
<h2>Your choices and rights</h2>
<ul>
<li><strong>Get a copy:</strong> Settings, then Your data, downloads what we hold about you.</li>
<li><strong>Correct it:</strong> change your profile and your cards in the app.</li>
<li><strong>Delete it:</strong> Settings, then Your data, then Delete my account.</li>
</ul>
<p>You can also ask us to do any of these, to stop or limit a use of your data, or to explain it, even if you have no account. Write to ${mail(PRIVACY_EMAIL)}. We may ask you to show that the address is yours, and we answer within one month.</p>
<p>If you think we got it wrong, you can complain to the data protection authority where you live.</p>
</section>

<section id="${TAKE_DOWN_ID}">
<h2>Take-down requests</h2>
<p>If something in a public deck is about you, belongs to you or shouldn't be there, write to ${mail(TAKE_DOWN_EMAIL)} with the link to the page and what is wrong. You don't need an account.</p>
</section>

<section>
<h2>Changes</h2>
<p>When this notice changes, we update the date at the top. If a change matters to how your data is used, we tell members before it takes effect.</p>
</section>`;
  return layout(
    {
      title: `Privacy notice · Gobbit${stagingSuffix(new URL(origin).hostname)}`,
      description: 'What Gobbit keeps about you, why, for how long, and how to ask for it back.',
      canonical: privacyUrl(origin),
      ogType: 'website',
      locale: 'en_US',
      lang: 'en',
      dir: 'ltr',
      robots: 'index',
    },
    main,
    { css: PRIVACY_CSS },
  );
}
