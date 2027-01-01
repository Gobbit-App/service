export type Fate = 'export' | 'erase' | 'unlink' | 'none';

export interface PersonalDataEntry {
  fate: Fate[];
  why: string;
}

// One entry per table (D580); the unit test fails when a table is missing.
export const personalData: Record<string, PersonalDataEntry> = {
  users: {
    fate: ['export', 'erase', 'unlink'],
    why: "the person; others' invited_by/registered_by set null",
  },
  accounts: { fate: ['export', 'erase'], why: 'the person' },
  sessions: {
    fate: ['export', 'erase'],
    why: 'credential: described only, never the secret; pruned a day after it ends',
  },
  push_subscriptions: {
    fate: ['export', 'erase'],
    why: 'credential: described only, never the secret',
  },
  ingest_tokens: { fate: ['export', 'erase'], why: 'credential: described only, never the secret' },
  google_identities: {
    fate: ['export', 'erase'],
    why: 'credential: described only, never the secret',
  },
  password_credentials: {
    fate: ['export', 'erase'],
    why: 'credential: described only, never the secret',
  },
  authenticator_apps: {
    fate: ['export', 'erase'],
    why: 'credential: described only, never the secret',
  },
  passkeys: { fate: ['export', 'erase'], why: 'credential: described only, never the secret' },
  recovery_codes: {
    fate: ['export', 'erase'],
    why: 'credential: described only, never the secret',
  },
  remembered_devices: {
    fate: ['export', 'erase'],
    why: 'credential: described only, never the secret',
  },
  passkey_challenges: {
    fate: ['erase'],
    why: 'gone within minutes of use, with the session at the latest',
  },
  memberships: {
    fate: ['export', 'erase', 'unlink'],
    why: "their roles; invited_by on others' rows set null",
  },
  favorites: { fate: ['export', 'erase'], why: 'their choices' },
  item_reactions: { fate: ['export', 'erase'], why: 'their choices' },
  event_mutes: { fate: ['export', 'erase'], why: 'their choices' },
  analytics_consent_events: { fate: ['export', 'erase'], why: 'consent history' },
  notification_deliveries: { fate: ['erase'], why: 'delivery bookkeeping, no content' },
  username_holds: {
    fate: ['erase', 'unlink'],
    why: 'released_by becomes null; the hold must outlive the person',
  },
  items: {
    fate: ['export', 'unlink'],
    why: "created_by unlinked; the deck's content stays (FR-009), proposals are deleted",
  },
  item_events: {
    fate: ['unlink'],
    why: "actor_user_id unlinked; the deck's history, field names only",
  },
  ingest_jobs: {
    fate: ['export', 'unlink'],
    why: 'review history; raw and normalized nulled at erasure, a share can hold the sender address',
  },
  search_queries: { fate: ['export', 'unlink'], why: 'the search log stays for ranking review' },
  llm_calls: { fate: ['unlink'], why: 'spend accounting' },
  survey_responses: { fate: ['export', 'unlink'], why: 'results stay counted (056)' },
  card_reports: {
    fate: ['export', 'unlink'],
    why: 'reports a member made; kept for curators without the name',
  },
  profile_events: { fate: ['unlink'], why: 'field names only' },
  assets: {
    fate: ['erase', 'unlink'],
    why: 'avatar and personal-deck images deleted; images in kept decks belong to the deck, uploader unlinked',
  },
  deck_invites: {
    fate: ['export', 'unlink'],
    why: 'invites sent stay in deck history; rows with the address deleted',
  },
  deck_invite_links: {
    fate: ['unlink'],
    why: 'not exported (the token is a credential); invites sent stay in deck history',
  },
  magic_links: {
    fate: ['erase'],
    why: 'address and IP, no FK; erased by address, pruned 3 days after expiry',
  },
  waitlist_entries: {
    fate: ['erase', 'unlink'],
    why: 'address erased by address; the user FKs (invited_by, registered_user) set null',
  },
  waitlist_events: { fate: ['unlink'], why: 'entry_id only' },
  rate_limit_counters: {
    fate: ['erase'],
    why: 'keys with the user id erased; others expire and old windows are pruned',
  },
  account_deletions: { fate: ['unlink'], why: 'the audit record; ids only' },
  deck_owner_changes: { fate: ['unlink'], why: 'the audit record; ids only' },
  deck_domains: {
    fate: ['unlink'],
    why: 'assigned_by is a person id and becomes null; the hostname is public DNS, not personal',
  },
  deck_domain_changes: {
    fate: ['unlink'],
    why: 'the audit record; actor_id is a person id and becomes null; the hostname is public DNS',
  },
  mail_sends: { fate: ['none'], why: 'no recipient, hash, subject or user id' },
  google_sign_ins: { fate: ['none'], why: 'single-use short-lived state; no user reference' },
  decks: {
    fate: ['erase'],
    why: 'the personal deck and solo decks closed with the account are deleted at erasure; handed-over and waiting decks stay',
  },
  categories: { fate: ['none'], why: 'deck content' },
  item_categories: { fate: ['none'], why: 'deck content' },
  link_checks: { fate: ['none'], why: 'deck content state' },
  og_images: { fate: ['none'], why: 'derived from deck content' },
  reminders: { fate: ['unlink'], why: 'side table of a card; dismissed_by set null' },
  event_cards: { fate: ['none'], why: 'side table of a card; deck content' },
  event_notices: { fate: ['none'], why: 'side table of a card; deck content' },
  health: { fate: ['none'], why: 'no data' },
};
