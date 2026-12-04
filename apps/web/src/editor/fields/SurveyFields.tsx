import { useId, type ReactElement } from 'react';
import { codePointLength } from '@gobbit/shared/card-limits';
import { SURVEY_ANSWERS_MAX, SURVEY_ANSWER_MAX } from '@gobbit/shared/survey-constants';
import { zoneCity } from '@gobbit/shared/event-time';
import { deviceTimeZone } from '../../lib/device-time-zone';
import { isoToLocalInput } from '../reminder-draft';
import type { SurveyDraftPayload } from '../survey-draft';
import { LimitMeter } from './LimitMeter';
import { TextInput } from './TextInput';
import type { FieldsProps } from './types';
import { Button } from '../../ui/buttons/Button';
import { IconButton } from '../../ui/buttons/IconButton';

export const SURVEY_LOCKED = 'Locked: people have answered';

/** 056 (US1): answers, options, deadline and who sees results; answers lock once anyone responds. */
export function SurveyFields({
  payload: raw,
  onChange,
  errors,
  disabled,
  item,
  deck,
}: FieldsProps<'survey'>): ReactElement {
  const id = useId();
  const payload = raw as unknown as SurveyDraftPayload;
  const set = (next: Partial<SurveyDraftPayload>) => onChange({ ...payload, ...next });
  const locked = (item?.survey?.total ?? 0) > 0;
  const lockedOrDisabled = disabled || locked;
  // The saved deadline can only move later once people have answered.
  const savedDeadline =
    locked && typeof item?.payload['deadline'] === 'string'
      ? isoToLocalInput(item.payload['deadline'])
      : undefined;
  const deadlineError = errors['payload.deadline'];
  const setAnswer = (i: number, value: string) =>
    set({ answers: payload.answers.map((a, j) => (j === i ? value : a)) });
  const check = (
    key: 'multi' | 'allowOther' | 'noDeadline' | 'anonymous' | 'showToVisitors',
    label: string,
    off = false,
  ) => (
    <label className="card-editor__choice">
      <input
        type="checkbox"
        checked={payload[key]}
        disabled={off}
        onChange={(e) => set({ [key]: e.currentTarget.checked })}
      />
      {label}
    </label>
  );

  return (
    <div className="editor__fields survey-fields">
      {locked && <p className="muted">{SURVEY_LOCKED}</p>}
      <fieldset className="field-group" disabled={lockedOrDisabled}>
        <legend>Answers</legend>
        {payload.answers.map((answer, i) => (
          <div key={i} className="survey-fields__row">
            <TextInput
              label={`Answer ${i + 1}`}
              value={answer}
              onChange={(v) => setAnswer(i, v)}
              error={errors[`payload.answers.${i}`]}
              disabled={lockedOrDisabled}
              hint={<LimitMeter used={codePointLength(answer.trim())} max={SURVEY_ANSWER_MAX} />}
            />
            <IconButton
              icon="close"
              label={`Remove answer ${i + 1}`}
              disabled={lockedOrDisabled || payload.answers.length <= 2}
              onClick={() => set({ answers: payload.answers.filter((_, j) => j !== i) })}
            />
          </div>
        ))}
        {errors['payload.answers'] && <p className="field__error">{errors['payload.answers']}</p>}
        <Button
          icon="plus"
          label="Add answer"
          variant="ghost"
          disabled={lockedOrDisabled || payload.answers.length >= SURVEY_ANSWERS_MAX}
          onClick={() => set({ answers: [...payload.answers, ''] })}
        />
        {check('multi', 'Allow more than one answer', lockedOrDisabled)}
        {check('allowOther', 'Allow Other', lockedOrDisabled)}
        {check('anonymous', 'Anonymous answers', lockedOrDisabled)}
      </fieldset>

      <div className="field">
        <label htmlFor={`${id}-deadline`}>Deadline</label>
        <input
          id={`${id}-deadline`}
          type="datetime-local"
          value={payload.deadline}
          min={savedDeadline}
          disabled={disabled || payload.noDeadline}
          aria-invalid={deadlineError ? true : undefined}
          aria-describedby={deadlineError ? `${id}-deadline-error` : `${id}-zone`}
          onChange={(e) => set({ deadline: e.currentTarget.value })}
        />
        {deadlineError && (
          <p id={`${id}-deadline-error`} className="field__error" role="alert">
            {deadlineError}
          </p>
        )}
        {!payload.noDeadline && (
          <p id={`${id}-zone`} className="field__hint">
            Times in {zoneCity(deviceTimeZone())} time.
          </p>
        )}
        {check('noDeadline', 'No deadline', disabled)}
      </div>

      {!payload.noDeadline && (
        <fieldset className="field" disabled={disabled}>
          <legend>Results</legend>
          {([false, true] as const).map((open) => (
            <label key={String(open)} className="card-editor__choice">
              <input
                type="radio"
                name={`${id}-results`}
                checked={payload.resultsOpen === open}
                onChange={() => set({ resultsOpen: open })}
              />
              {open ? 'Open: visible before the deadline' : 'Closed: visible after the deadline'}
            </label>
          ))}
        </fieldset>
      )}

      {deck.surveysPublic && check('showToVisitors', 'Show to visitors', disabled)}
    </div>
  );
}
