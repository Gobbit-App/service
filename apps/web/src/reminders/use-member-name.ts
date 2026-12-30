import { useQuery } from '@tanstack/react-query';
import { meQuery } from '../api/queries';
import { membersQuery } from '../deck-admin/deck-admin-queries';
import { useFrameLanguage } from '../i18n/reader-frame';
import { REMINDER_COPY } from './reminder-copy';

export const SOMEONE = REMINDER_COPY.en.someone;

/**
 * Names a deck member for reminder copy: "you" for the viewer, the member's display name when
 * the member list has it, else "someone" (e.g. a member who has since left).
 */
export function useMemberName(deckId: string, enabled: boolean): (userId: string | null) => string {
  const copy = REMINDER_COPY[useFrameLanguage()];
  const me = useQuery({ ...meQuery(), enabled });
  const members = useQuery({ ...membersQuery(deckId), enabled });
  return (userId) => {
    if (!userId) return copy.someone;
    if (userId === me.data?.user.id) return copy.you;
    return members.data?.find((m) => m.userId === userId)?.displayName ?? copy.someone;
  };
}
