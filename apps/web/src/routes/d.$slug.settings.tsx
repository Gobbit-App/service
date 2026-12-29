import { createFileRoute } from '@tanstack/react-router';
import { DeckAdminScreen } from '../deck-admin/DeckAdminScreen';

/** D184/D717: this deck's settings only (`/d/:slug/settings`); lazy via autoCodeSplitting. */
export const Route = createFileRoute('/d/$slug/settings')({
  component: DeckSettings,
});

function DeckSettings() {
  const { slug } = Route.useParams();
  return <DeckAdminScreen deckSlug={slug} />;
}
