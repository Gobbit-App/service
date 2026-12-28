import { createFileRoute } from '@tanstack/react-router';
import { DeckItems } from '../items/DeckItems';

/**
 * 069 "Cards to check": cards not checked for six months, oldest first. The menu only offers it
 * to roles with `item.publish`; the API enforces it either way.
 */
export const Route = createFileRoute('/d/$slug/to-check')({
  component: function CardsToCheck() {
    const { slug } = Route.useParams();
    return <DeckItems slug={slug} filter={{ kind: 'to-check' }} />;
  },
});
