import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactElement } from 'react';
import type { SecondStepStatus } from '@gobbit/shared';
import { PASSKEYS_PER_PERSON_MAX } from '@gobbit/shared/limits';
import { isApiError } from '../api/api-error';
import { api, unwrap } from '../api/client';
import { isNetworkError } from '../api/network-state';
import { useOnline } from '../api/offline';
import { queryKeys } from '../api/query-keys';
import { confirmApp, secondStepQuery } from '../api/second-step';
import { useFrameLanguage } from '../i18n/reader-frame';
import { createPasskey, passkeysSupported } from '../lib/passkey';
import { Button } from '../ui/buttons/Button';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { Sheet } from '../ui/sheet/Sheet';
import { useNavigateHref } from '../ui/NavLink';
import { ErrorState, LoadingState } from '../ui/StatusViews';
import { CopyButton } from './CopyButton';
import { QrCode } from './QrCode';
import { SECOND_STEP_COPY } from './second-step-copy';
import { rememberSecondStepReturn, secondStepReturn } from './second-step-return';
import { SETTINGS_COPY } from './settings-copy';
import { SettingsSection } from './SettingsSection';

type Setup = { key: string; uri: string };
type Confirm = { kind: 'app' } | { kind: 'passkey'; id: string } | { kind: 'codes' };

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });

/** A change can also change what the person may do in their decks, so those are read again. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.decks });
    return queryClient.invalidateQueries({ queryKey: queryKeys.secondStep });
  };
}

/**
 * 072: the person's second step methods (`/settings/second-step`). The setup key and the recovery
 * codes live in this component's state only, never in the query cache that is saved on the device.
 */
export function SecondStepPage(): ReactElement {
  const query = useQuery(secondStepQuery());
  // Taken once per visit: leaving the page forgets it.
  const [back] = useState(secondStepReturn);
  useEffect(() => () => rememberSecondStepReturn(null), []);
  const language = useFrameLanguage();
  const copy = SECOND_STEP_COPY[language];
  const { offline } = SETTINGS_COPY[language];
  if (query.isPending) return <LoadingState label={copy.loading} />;
  if (!query.data) {
    return (
      <ErrorState
        message={isNetworkError(query.error) ? offline : copy.loadFailed}
        onRetry={() => void query.refetch()}
      />
    );
  }
  return <Methods status={query.data} back={back} />;
}

function Methods({
  status,
  back,
}: {
  status: SecondStepStatus;
  back: string | null;
}): ReactElement {
  const navigate = useNavigateHref();
  const language = useFrameLanguage();
  const copy = SECOND_STEP_COPY[language];
  const online = useOnline();
  const offline = online ? null : SETTINGS_COPY[language].offline;
  const refresh = useRefresh();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [lapsed, setLapsed] = useState(false);

  const added = ({ recoveryCodes }: { recoveryCodes: string[] | null }) => {
    setSetup(null);
    if (recoveryCodes) setCodes(recoveryCodes);
    return refresh();
  };
  const start = useMutation({
    mutationFn: () => unwrap(api.POST('/me/second-step/app')),
    onMutate: () => setLapsed(false),
    onSuccess: setSetup,
    onError: () => void refresh(),
    gcTime: 0,
  });
  const addPasskey = useMutation({
    mutationFn: async () => {
      const options = await unwrap(api.POST('/me/second-step/passkeys/options'));
      const credential = (await createPasskey(options)) as { id: string };
      return unwrap(api.POST('/me/second-step/passkeys', { body: { credential } }));
    },
    onSuccess: added,
    gcTime: 0,
  });
  const newCodes = useMutation({
    mutationFn: () => unwrap(api.POST('/me/second-step/recovery-codes')),
    onSuccess: (result) => {
      setCodes(result.recoveryCodes);
      return refresh();
    },
    gcTime: 0,
  });
  const remove = useMutation({
    mutationFn: (what: Exclude<Confirm, { kind: 'codes' }>) =>
      what.kind === 'app'
        ? unwrap(api.DELETE('/me/second-step/app'))
        : unwrap(
            api.DELETE('/me/second-step/passkeys/{id}', { params: { path: { id: what.id } } }),
          ),
    onSuccess: () => {
      // With the last method the codes stop working; otherwise unsaved ones stay on screen.
      if (methods === 1) setCodes(null);
      return refresh();
    },
  });
  const forget = useMutation({
    mutationFn: () => unwrap(api.DELETE('/me/second-step/devices')),
    onSuccess: refresh,
  });

  const { app, passkeys, rememberedDevices } = status;
  const methods = (app ? 1 : 0) + passkeys.length;
  const removeError = (kind: 'app' | 'passkey') => remove.isError && remove.variables.kind === kind;

  return (
    <div className="second-step">
      <SettingsSection title={copy.app.title}>
        <div className="field-group">
          {app ? (
            <p className="second-step__state">
              {copy.added(day(app.addedAt))}
              {app.lastUsedAt && ` · ${copy.lastUsed(day(app.lastUsedAt))}`}
            </p>
          ) : (
            !setup && <p className="second-step__state">{copy.app.off}</p>
          )}
          {app?.paused && <p className="form-error">{copy.app.paused}</p>}
          {app ? (
            <ButtonRow>
              <Button
                icon="trash"
                label={copy.remove}
                aria-label={copy.app.removeName}
                variant="ghost"
                disabled={remove.isPending}
                disabledReason={offline}
                onClick={() => setConfirm({ kind: 'app' })}
              />
            </ButtonRow>
          ) : setup ? (
            <AppSetup
              setup={setup}
              offline={offline}
              onDone={added}
              onLapsed={() => {
                setSetup(null);
                setLapsed(true);
                void refresh();
              }}
            />
          ) : (
            <ButtonRow>
              <Button
                icon="plus"
                label={copy.app.setUp}
                disabled={start.isPending}
                disabledReason={offline}
                onClick={() => start.mutate()}
              />
            </ButtonRow>
          )}
          {(start.isError || lapsed || removeError('app')) && <Failed />}
        </div>
      </SettingsSection>

      <SettingsSection title={copy.passkeys.title}>
        <div className="field-group">
          {passkeys.length === 0 && <p className="second-step__state">{copy.passkeys.none}</p>}
          {passkeys.length > 0 && (
            <ul className="token-list">
              {passkeys.map((passkey, index) => (
                <li key={passkey.id} className="token-list__item">
                  <div>
                    <strong>{copy.passkeys.name(index + 1)}</strong>
                    <p className="muted">
                      {copy.added(day(passkey.addedAt))}
                      {passkey.lastUsedAt && ` · ${copy.lastUsed(day(passkey.lastUsedAt))}`}
                    </p>
                  </div>
                  <ButtonRow>
                    <Button
                      icon="trash"
                      label={copy.remove}
                      aria-label={copy.passkeys.removeName(index + 1)}
                      variant="ghost"
                      disabled={remove.isPending}
                      disabledReason={offline}
                      onClick={() => setConfirm({ kind: 'passkey', id: passkey.id })}
                    />
                  </ButtonRow>
                </li>
              ))}
            </ul>
          )}
          {!passkeysSupported() ? (
            <p className="second-step__state">{copy.passkeys.unsupported}</p>
          ) : passkeys.length >= PASSKEYS_PER_PERSON_MAX ? (
            <p className="second-step__state">{copy.passkeys.atMax(passkeys.length)}</p>
          ) : (
            <ButtonRow>
              <Button
                icon="key"
                label={copy.passkeys.add}
                variant="ghost"
                disabled={addPasskey.isPending}
                disabledReason={offline}
                onClick={() => addPasskey.mutate()}
              />
            </ButtonRow>
          )}
          {addPasskey.isError && (
            <p className="form-error" role="alert">
              {copy.passkeys.notAdded}
            </p>
          )}
          {removeError('passkey') && <Failed />}
        </div>
      </SettingsSection>

      <SettingsSection title={copy.recovery.title}>
        <div className="field-group">
          {codes ? (
            <Codes
              codes={codes}
              onDone={() => {
                setCodes(null);
                if (back) navigate(back);
              }}
            />
          ) : methods === 0 ? (
            <p className="second-step__state">{copy.recovery.needMethod}</p>
          ) : (
            <>
              <p className="second-step__state">{copy.recovery.left(status.recoveryCodesLeft)}</p>
              <ButtonRow>
                <Button
                  icon="refresh"
                  label={copy.recovery.make}
                  variant="ghost"
                  disabled={newCodes.isPending}
                  disabledReason={offline}
                  onClick={() => setConfirm({ kind: 'codes' })}
                />
              </ButtonRow>
            </>
          )}
          {newCodes.isError && <Failed />}
        </div>
      </SettingsSection>

      {rememberedDevices > 0 && (
        <SettingsSection title={copy.devices.title}>
          <div className="field-group">
            <p className="second-step__state">{copy.devices.count(rememberedDevices)}</p>
            <ButtonRow>
              <Button
                icon="close"
                label={copy.devices.forget}
                variant="ghost"
                disabled={forget.isPending}
                disabledReason={offline}
                onClick={() => forget.mutate()}
              />
            </ButtonRow>
            {forget.isError && <Failed />}
          </div>
        </SettingsSection>
      )}

      {confirm && (
        <ConfirmSheet
          title={
            confirm.kind === 'codes'
              ? copy.recovery.makeTitle
              : confirm.kind === 'app'
                ? copy.app.removeTitle
                : copy.passkeys.removeTitle
          }
          text={
            confirm.kind === 'codes'
              ? [copy.recovery.makeText]
              : [
                  confirm.kind === 'app' ? copy.app.removeText : copy.passkeys.removeText,
                  ...(methods === 1 ? [copy.last] : []),
                  ...(methods === 1 && status.required ? [copy.lastRequired] : []),
                ]
          }
          action={confirm.kind === 'codes' ? copy.recovery.make : copy.remove}
          danger={confirm.kind !== 'codes'}
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            if (confirm.kind === 'codes') newCodes.mutate();
            else remove.mutate(confirm);
          }}
        />
      )}
    </div>
  );
}

function Failed(): ReactElement {
  const copy = SECOND_STEP_COPY[useFrameLanguage()];
  return (
    <p className="form-error" role="alert">
      {copy.failed}
    </p>
  );
}

function AppSetup({
  setup,
  offline,
  onDone,
  onLapsed,
}: {
  setup: Setup;
  offline: string | null;
  onDone: (result: { recoveryCodes: string[] | null }) => unknown;
  /** The server no longer has this setup (409), so its key is dead. */
  onLapsed: () => void;
}): ReactElement {
  const { app: copy, failed } = SECOND_STEP_COPY[useFrameLanguage()];
  const [code, setCode] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  const turnOn = useMutation({
    mutationFn: confirmApp,
    onSuccess: onDone,
    onError: (error) => {
      if (isApiError(error) && error.status === 409) return onLapsed();
      field.current?.focus();
      field.current?.select();
    },
    gcTime: 0,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!offline && !turnOn.isPending && code.trim()) turnOn.mutate(code.trim());
  };

  const { error } = turnOn;
  let message: string | null = null;
  if (error) {
    const status = isApiError(error) ? error.status : 0;
    if (status === 422 || status === 400) message = copy.wrongCode;
    else if (isApiError(error) && status === 429) {
      const at = new Date(Number(error.problem?.retryAt));
      message = copy.tooMany(at.toLocaleTimeString(undefined, { timeStyle: 'short' }));
    } else message = failed;
  }

  return (
    <form className="token-secret field-group second-step__setup" onSubmit={submit}>
      <p className="second-step__state">{copy.scan}</p>
      <QrCode value={setup.uri} label={copy.qr} />
      <div className="field-group second-step__group">
        <div className="token-secret__row">
          <code className="token-secret__value" dir="ltr">
            {setup.key}
          </code>
          <CopyButton value={setup.key} label={copy.keyCopy} />
        </div>
        <ButtonLink document href={setup.uri} icon="external" label={copy.open} variant="ghost" />
      </div>
      <div className="field-group second-step__group">
        <div className="field">
          <label className="field__label" htmlFor={id}>
            {copy.code}
          </label>
          <input
            ref={field}
            id={id}
            value={code}
            onChange={(event) => setCode(event.currentTarget.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={32}
            dir="ltr"
            aria-invalid={message ? true : undefined}
            aria-describedby={message ? `${id}-error` : undefined}
          />
          {message && (
            <p id={`${id}-error`} className="field__error" role="alert">
              {message}
            </p>
          )}
        </div>
        <ButtonRow>
          <Button
            type="submit"
            icon="check"
            label={copy.turnOn}
            disabled={turnOn.isPending}
            disabledReason={offline}
          />
        </ButtonRow>
      </div>
    </form>
  );
}

/** The one time the codes are visible. */
function Codes({ codes, onDone }: { codes: string[]; onDone: () => void }): ReactElement {
  const copy = SECOND_STEP_COPY[useFrameLanguage()].recovery;
  const box = useRef<HTMLDivElement>(null);
  // Made from a section further up, so bring them into view and to a screen reader.
  useEffect(() => box.current?.focus(), [codes]);
  return (
    <div
      ref={box}
      className="token-secret field-group"
      role="group"
      aria-label={copy.yours}
      tabIndex={-1}
    >
      <p className="second-step__state">
        <strong>{copy.yours}.</strong> {copy.once}
      </p>
      <ul className="second-step__codes" dir="ltr">
        {codes.map((code) => (
          <li key={code}>
            <code>{code}</code>
          </li>
        ))}
      </ul>
      <ButtonRow>
        <Button icon="check" label={copy.saved} onClick={onDone} />
        <CopyButton value={codes.join('\n')} label={copy.copy} />
      </ButtonRow>
    </div>
  );
}

function ConfirmSheet({
  title,
  text,
  action,
  danger,
  onClose,
  onConfirm,
}: {
  title: string;
  text: string[];
  action: string;
  danger: boolean;
  onClose: () => void;
  onConfirm: () => void;
}): ReactElement {
  const copy = SECOND_STEP_COPY[useFrameLanguage()];
  const titleId = useId();
  const keep = useRef<HTMLButtonElement>(null);
  return (
    <Sheet labelledBy={titleId} onClose={onClose} initialFocus={keep}>
      <h2 id={titleId} className="sheet__title">
        {title}
      </h2>
      <p className="sheet__text">{text.join(' ')}</p>
      <ButtonRow className="sheet__actions">
        <Button ref={keep} icon="close" label={copy.cancel} variant="ghost" onClick={onClose} />
        <Button
          icon={danger ? 'trash' : 'refresh'}
          label={action}
          variant={danger ? 'danger' : 'primary'}
          onClick={onConfirm}
        />
      </ButtonRow>
    </Sheet>
  );
}
