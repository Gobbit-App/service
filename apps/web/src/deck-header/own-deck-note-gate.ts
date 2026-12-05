export interface OwnDeckNoteGateInput {
  ownDeckNote: { welcomeClosedAt: string } | null;
  today: Date;
  consentPending: boolean;
  hasWelcome: boolean;
  welcomeDismissalPending: boolean;
  donePendingForUser: boolean;
  startsInBrowse: boolean;
  hintDue: boolean;
}

const localDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function ownDeckNoteDue(input: OwnDeckNoteGateInput): boolean {
  const { ownDeckNote } = input;
  if (!ownDeckNote) return false;
  if (
    input.consentPending ||
    input.hasWelcome ||
    input.welcomeDismissalPending ||
    input.donePendingForUser
  ) {
    return false;
  }
  if (input.hintDue && input.startsInBrowse) return false;
  return localDay(input.today) > localDay(new Date(ownDeckNote.welcomeClosedAt));
}
