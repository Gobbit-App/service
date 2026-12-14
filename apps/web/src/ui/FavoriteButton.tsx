import type { ReactElement } from 'react';
import { IconButton } from './buttons/IconButton';
import { useFrameLanguage } from '../i18n/reader-frame';
import { UI_COPY } from './ui-copy';

/** A button to toggle an item's favorite status (outline star; filled while favorite). */
export function FavoriteButton(props: {
  isFavorite: boolean;
  onToggle: () => void;
  disabled?: boolean;
}): ReactElement {
  const copy = UI_COPY[useFrameLanguage()];
  return (
    <IconButton
      icon="star"
      className="favorite-button"
      pressed={props.isFavorite}
      label={props.isFavorite ? copy.removeFromFavorites : copy.addToFavorites}
      tip={props.isFavorite ? copy.favorite : copy.addToFavorites}
      onClick={props.onToggle}
      disabled={props.disabled}
    />
  );
}
