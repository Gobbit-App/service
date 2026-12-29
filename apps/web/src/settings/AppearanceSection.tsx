import { useId, useState, type ReactElement } from 'react';
import {
  THEME_CHOICES,
  applyTheme,
  readThemeChoice,
  saveThemeChoice,
  type ThemeChoice,
} from '../theme/theme';
import {
  CATEGORY_ORDERS,
  readCategoryOrder,
  saveCategoryOrder,
  type CategoryOrder,
} from '../ui/category-order';
import { useFrameLanguage } from '../i18n/reader-frame';
import { SettingsSection } from './SettingsSection';
import { SETTINGS_COPY } from './settings-copy';

/**
 * D383/D402: Settings → Appearance. The theme and the category order are this device's choices,
 * applied at once and kept locally.
 */
export function AppearanceSection(): ReactElement {
  const copy = SETTINGS_COPY[useFrameLanguage()].appearance;
  const [choice, setChoice] = useState<ThemeChoice>(() => readThemeChoice());
  const [order, setOrder] = useState<CategoryOrder>(() => readCategoryOrder());
  const name = useId();
  const orderName = useId();
  const noteId = useId();

  const choose = (next: ThemeChoice) => {
    setChoice(next);
    saveThemeChoice(next);
    applyTheme(next);
  };

  const chooseOrder = (next: CategoryOrder) => {
    setOrder(next);
    saveCategoryOrder(next);
  };

  return (
    <SettingsSection title={copy.title}>
      <fieldset className="segmented" aria-describedby={noteId}>
        <legend className="segmented__legend">{copy.theme}</legend>
        <div className="segmented__options">
          {THEME_CHOICES.map((value) => (
            <label key={value} className="segmented__option">
              <input
                type="radio"
                name={name}
                value={value}
                checked={choice === value}
                onChange={() => choose(value)}
              />
              <span>{copy.themes[value]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="segmented" aria-describedby={noteId}>
        <legend className="segmented__legend">{copy.order}</legend>
        <div className="segmented__options">
          {CATEGORY_ORDERS.map((value) => (
            <label key={value} className="segmented__option">
              <input
                type="radio"
                name={orderName}
                value={value}
                checked={order === value}
                onChange={() => chooseOrder(value)}
              />
              <span>{copy.orders[value]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p id={noteId} className="muted">
        {copy.note}
      </p>
    </SettingsSection>
  );
}
