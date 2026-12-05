import { createContext, type ReactNode } from 'react';

/** D540: `DeckLayout` hands the own-deck note to the full-screen Browse route, which renders it above its stage. */
export const OwnDeckNoteSlot = createContext<ReactNode>(null);
