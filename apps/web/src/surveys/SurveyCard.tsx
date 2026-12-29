import { Fragment, useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Item } from '@gobbit/shared';
import { codePointLength } from '@gobbit/shared/card-limits';
import { SURVEY_OTHER_MAX } from '@gobbit/shared/survey-constants';
import { meQuery } from '../api/queries';
import { queryKeys } from '../api/query-keys';
import { useSurveyResults } from '../api/survey-results';
import type { SurveyCardPayload } from '../cards/payload-guards';
import { LimitMeter } from '../editor/fields/LimitMeter';
import { TextInput } from '../editor/fields/TextInput';
import { useFrameLanguage } from '../i18n/reader-frame';
import { useMinuteClock } from '../lib/use-minute-clock';
import { Button } from '../ui/buttons/Button';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { SURVEY_COPY, type SurveyCopy } from './survey-copy';
import { surveyResponseErrorMessage, useSurveyResponse } from './use-survey-response';
import './surveys.css';

function statusLine(copy: SurveyCopy, open: boolean, deadline: string | null): string {
  if (!open) return copy.closed;
  return deadline
    ? copy.openUntil(
        new Date(deadline).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }),
      )
    : copy.open;
}

/** 056: the status line, the answer form for a member who has not answered, and "You answered". */
export function SurveyCard({
  item,
  payload,
  deckSlug,
  preview = false,
  list = false,
}: {
  item: Item;
  payload: SurveyCardPayload;
  deckSlug: string;
  /** The editor's preview: the form is shown but inert. */
  preview?: boolean;
  /** A clamped list card: no form, a link to the full card instead. */
  list?: boolean;
}): ReactElement {
  const qc = useQueryClient();
  const language = useFrameLanguage();
  const copy = SURVEY_COPY[language];
  const who = (u: string | null) => copy.name(u ?? copy.member);
  // Hebrew lines take the frame direction, not that of whatever a member typed
  const lineDir = language === 'en' ? 'auto' : undefined;
  const now = useMinuteClock();
  const state = item.survey;
  const response = useSurveyResponse(deckSlug, item.id);
  const [picks, setPicks] = useState<number[]>([]);
  const [otherOn, setOtherOn] = useState(false);
  const [other, setOther] = useState('');
  const [showOther, setShowOther] = useState(false);
  const otherAnswers = useSurveyResults(item.id, showOther && !preview);
  const refreshed = useRef(false);
  const me = useQuery(meQuery());
  const named = !payload.anonymous;
  const noUsername = named && !!me.data && !me.data.profile.username;

  const deadlineMs = payload.deadline ? Date.parse(payload.deadline) : null;
  const passed = deadlineMs !== null && now.getTime() >= deadlineMs;
  useEffect(() => {
    if (preview || !state?.open || !passed || refreshed.current) return;
    refreshed.current = true;
    void qc.invalidateQueries({ queryKey: queryKeys.item(item.id) });
  }, [preview, state?.open, passed, qc, item.id]);

  if (!state) return <p className="card-muted">{copy.unavailable}</p>;

  const open = state.open && !passed;
  const mine = state.mine;
  const inputType = payload.multi ? 'checkbox' : 'radio';
  const otherText = other.trim();
  const ready =
    (picks.length > 0 || (otherOn && otherText !== '')) && !(otherOn && otherText === '');

  const toggle = (index: number) =>
    setPicks((p) =>
      payload.multi ? (p.includes(index) ? p.filter((i) => i !== index) : [...p, index]) : [index],
    );
  const toggleOther = () => {
    if (!payload.multi) setPicks([]);
    setOtherOn((on) => (payload.multi ? !on : true));
  };

  return (
    <div className="survey-card">
      <p className={`event-status${open ? '' : ' event-status--muted'}`}>
        {statusLine(copy, open, payload.deadline)}
      </p>
      {named && mine && <p className="survey-notice">{copy.namedNotice}</p>}
      {mine && (
        <p className="survey-mine">
          {copy.youAnswered}{' '}
          {[
            ...mine.choices.map((i) => payload.answers[i]),
            ...(mine.other ? [mine.other] : []),
          ].map((text, i) => (
            <Fragment key={i}>
              {i > 0 && ', '}
              <bdi>{text}</bdi>
            </Fragment>
          ))}
        </p>
      )}
      {state.results ? (
        <div className="survey-results">
          <ul className="survey-results__list">
            {payload.answers.map((answer, i) => {
              const count = state.results?.counts[i] ?? 0;
              return (
                <li key={i} className="survey-bar">
                  <span className="survey-bar__label" dir="auto">
                    {answer}
                  </span>
                  <span className="survey-bar__count">
                    {count} · {state.total ? Math.round((count / state.total) * 100) : 0}%
                  </span>
                  <span className="survey-bar__track" aria-hidden="true">
                    <span
                      className="survey-bar__fill"
                      style={{ transform: `scaleX(${state.total ? count / state.total : 0})` }}
                    />
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="card-muted">{copy.answered(state.total ?? 0)}</p>
          {state.results.other > 0 && (
            <p className="card-muted">{copy.otherCount(state.results.other)}</p>
          )}
          {(state.results.other > 0 || (named && (state.total ?? 0) > 0)) &&
            (showOther ? (
              <ul className="survey-results__other">
                {otherAnswers.isError && <li role="alert">{copy.loadFailed}</li>}
                {otherAnswers.data?.named
                  ? [
                      ...payload.answers.map((a, i) => (
                        <li key={i} dir={lineDir}>
                          {copy.line(
                            a,
                            (otherAnswers.data?.named?.byAnswer[i] ?? []).map(who).join(', '),
                          )}
                        </li>
                      )),
                      ...otherAnswers.data.named.other.map((o, i) => (
                        <li key={`o${i}`} dir={lineDir}>
                          {copy.line(who(o.username), o.text)}
                        </li>
                      )),
                    ]
                  : otherAnswers.data?.otherTexts.map((t, i) => (
                      <li key={i} dir="auto">
                        {t}
                      </li>
                    ))}
              </ul>
            ) : (
              <Button
                variant="ghost"
                icon="list"
                label={named ? copy.seeWho : copy.seeOther}
                onClick={() => setShowOther(true)}
              />
            ))}
        </div>
      ) : (
        !state.resultsVisible && (
          <>
            <p className="card-muted">{state.open ? copy.resultsAtClose : copy.resultsHidden}</p>
            <p className="card-muted">{copy.answered(state.total ?? 0)}</p>
          </>
        )
      )}
      {list && open && !mine && <ButtonLink href={`/i/${item.id}`} icon="list" label={copy.take} />}
      {!list && open && !mine && (
        <form
          className="survey-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (preview || !ready) return;
            response.mutate({ choices: picks, ...(otherOn ? { other: otherText } : {}) });
          }}
        >
          {named && <p className="survey-notice">{copy.namedNotice}</p>}
          {noUsername && (
            <p className="survey-notice survey-notice--blocked">
              {copy.needUsername}{' '}
              <ButtonLink
                href="/settings/profile"
                icon="user"
                label={copy.setUsername}
                variant="ghost"
              />
            </p>
          )}
          <fieldset className="survey-form__answers" disabled={preview || noUsername}>
            <legend className="visually-hidden">{copy.yourAnswer}</legend>
            {payload.answers.map((answer, i) => (
              <label key={i} className="survey-option">
                <input
                  type={inputType}
                  name={`survey-${item.id}`}
                  checked={picks.includes(i)}
                  onChange={() => {
                    toggle(i);
                    if (!payload.multi) setOtherOn(false);
                  }}
                />
                <span dir="auto">{answer}</span>
              </label>
            ))}
            {payload.allowOther && (
              <label className="survey-option">
                <input
                  type={inputType}
                  name={`survey-${item.id}`}
                  checked={otherOn}
                  onChange={toggleOther}
                />
                <span>{copy.other}</span>
              </label>
            )}
          </fieldset>
          {payload.allowOther && otherOn && (
            <TextInput
              label={copy.otherAnswer}
              value={other}
              onChange={setOther}
              disabled={preview}
              hint={<LimitMeter used={codePointLength(other)} max={SURVEY_OTHER_MAX} />}
            />
          )}
          {response.isError && (
            <p role="alert" className="survey-error">
              {surveyResponseErrorMessage(response.error, language)}
            </p>
          )}
          <Button
            type="submit"
            icon="send"
            label={copy.send}
            disabled={
              preview ||
              noUsername ||
              !ready ||
              codePointLength(other) > SURVEY_OTHER_MAX ||
              response.isPending
            }
            disabledReason={preview ? null : response.offline}
          />
        </form>
      )}
    </div>
  );
}
