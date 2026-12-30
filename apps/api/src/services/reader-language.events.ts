/** D586/D587: reader language decision events (plan Accountability table). */
export type ReaderLanguageDoor =
  'membership_invite' | 'deck_invite' | 'waitlist_invite' | 'link_invite';

export type ReaderLanguageDecisions = {
  'me.reader_language': { outcome: 'changed' | 'unchanged'; reason: 'own_choice' };
  'users.reader_language_adopted': {
    outcome: 'set' | 'kept';
    reason: ReaderLanguageDoor | 'already_set';
  };
};
