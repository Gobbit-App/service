import { useId, type ReactElement } from 'react';

/** Communal decks only: lets visitors see surveys that opt in (US5). */
export function SurveysPublicSwitch({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: (surveysPublic: boolean) => void;
}): ReactElement {
  const helpId = useId();
  return (
    <div className="admin-public">
      <label className="admin-public__switch">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          aria-describedby={helpId}
          onChange={(event) => onChange(event.currentTarget.checked)}
        />
        Show surveys to visitors
      </label>
      <p className="muted" id={helpId}>
        Each survey still chooses whether visitors see it
      </p>
    </div>
  );
}
