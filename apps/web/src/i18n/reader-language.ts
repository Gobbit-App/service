import {
  notifyManager,
  QueryClientContext,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryCacheNotifyEvent,
  type QueryClient,
} from '@tanstack/react-query';
import { useCallback, useContext, useEffect, useSyncExternalStore } from 'react';
import type { Me } from '@gobbit/shared';
import { LANGUAGES, type Language } from '@gobbit/shared/i18n';
import { api, unwrap } from '../api/client';
import { meQuery } from '../api/queries';
import { queryKeys } from '../api/query-keys';
import { defaultStore } from '../lib/last-deck';

const KEY = 'gobbit:reader-language';
const MUTATION_KEY = ['reader-language'];

/** `pending`: chosen on this device and not yet saved on the server (D589). */
type DeviceValue = { userId: string; language: Language; pending: boolean };

const listeners = new Set<() => void>();

function readDevice(): DeviceValue | null {
  try {
    const value = JSON.parse(defaultStore()?.getItem(KEY) ?? 'null') as DeviceValue | null;
    return typeof value?.userId === 'string' &&
      LANGUAGES.includes(value.language) &&
      typeof value.pending === 'boolean'
      ? value
      : null;
  } catch {
    return null;
  }
}

function writeDevice(value: DeviceValue): void {
  try {
    defaultStore()?.setItem(KEY, JSON.stringify(value));
  } catch (err) {
    console.warn('[reader-language] could not keep the choice on this device', err);
  }
  listeners.forEach((listener) => listener());
}

/** Signing out: the next person on this device must not inherit the choice (D589). */
export function forgetReaderLanguage(): void {
  try {
    defaultStore()?.removeItem(KEY);
  } catch (err) {
    console.warn('[reader-language] could not forget the choice on this device', err);
  }
  listeners.forEach((listener) => listener());
}

/** Exactly `me`: other keys start with it too. */
const isMe = ({ query }: QueryCacheNotifyEvent) =>
  query.queryKey.length === 1 && query.queryKey[0] === queryKeys.me[0];

const cachedMe = (client: QueryClient) => client.getQueryData<Me>(queryKeys.me);

function patchMe(client: QueryClient, readerLanguage: Language): void {
  client.setQueryData<Me>(queryKeys.me, (me) => (me ? { ...me, readerLanguage } : me));
}

function currentLanguage(client: QueryClient | undefined): Language {
  const me = client && cachedMe(client);
  const device = readDevice();
  // An unsaved choice beats an older `me`, unless it is another person's.
  if (device?.pending && (!me || me.user.id === device.userId)) return device.language;
  return me?.readerLanguage ?? device?.language ?? 'en';
}

/** The person's reader language, on the first render and offline; works without a query client. */
export function useReaderLanguage(): Language {
  const client = useContext(QueryClientContext);
  const subscribe = useCallback(
    (onChange: () => void) => {
      listeners.add(onChange);
      // Batched: the cache can emit while another component is rendering.
      const notify = notifyManager.batchCalls(onChange);
      const unsubscribe = client?.getQueryCache().subscribe((event) => {
        if (isMe(event)) notify();
      });
      return () => {
        listeners.delete(onChange);
        unsubscribe?.();
      };
    },
    [client],
  );
  return useSyncExternalStore(subscribe, () => currentLanguage(client));
}

export function useSetReaderLanguage() {
  const client = useQueryClient();
  return useMutation({
    mutationKey: MUTATION_KEY,
    // One at a time, so the server ends on the last choice.
    scope: { id: 'reader-language' },
    // Offline must not pause it: TanStack would replay it next to our own re-send.
    networkMode: 'always',
    mutationFn: (body: { language: Language }) => unwrap(api.PUT('/me/reader-language', { body })),
    onMutate: ({ language }) => {
      const userId = cachedMe(client)?.user.id ?? readDevice()?.userId;
      if (userId) writeDevice({ userId, language, pending: true });
      patchMe(client, language);
      return { userId };
    },
    onSuccess: (_saved, { language }, context) => {
      const device = readDevice();
      const isLast = client.isMutating({ mutationKey: MUTATION_KEY }) === 1;
      // After a sign-out the device value can be the next person's.
      if (!isLast || device?.language !== language || device.userId !== context.userId) return;
      writeDevice({ ...device, pending: false });
      // A `me` refetch may have put the old value back, or still be about to: ask again.
      patchMe(client, language);
      const me = { queryKey: queryKeys.me, exact: true };
      if (client.isFetching(me)) void client.invalidateQueries(me);
    },
    onError: (err) => console.warn('[reader-language] not saved yet, kept on this device', err),
  });
}

/**
 * Mounted once, by the root: keeps the device value and `me` in step, and answers whether the
 * language is known (false only on a first sign-in on a new device, SC-004).
 */
export function useReaderLanguageReady(): boolean {
  const client = useQueryClient();
  const me = useQuery(meQuery());
  const { mutate } = useSetReaderLanguage();

  useEffect(() => {
    const resend = (language: Language) => {
      if (client.isMutating({ mutationKey: MUTATION_KEY }) === 0) mutate({ language });
    };
    const pendingOf = (user: Me['user']) => {
      const device = readDevice();
      return device?.pending && device.userId === user.id ? device.language : null;
    };
    const reconcile = ({ user, readerLanguage }: Me) => {
      const pending = pendingOf(user);
      if (!pending) {
        writeDevice({ userId: user.id, language: readerLanguage, pending: false });
        return;
      }
      patchMe(client, pending);
      resend(pending);
    };
    const onOnline = () => {
      const cached = cachedMe(client);
      const pending = cached && pendingOf(cached.user);
      if (pending) resend(pending);
    };

    window.addEventListener('online', onOnline);
    // Server answers only: not the restored cache, nor our own cache writes.
    const unsubscribe = client.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || !isMe(event)) return;
      if (event.action.type !== 'success' || event.action.manual) return;
      reconcile(event.action.data as Me);
    });
    return () => {
      window.removeEventListener('online', onOnline);
      unsubscribe();
    };
  }, [client, mutate]);

  // `isFetched`, as a screen refetches a failed `me` when it mounts, which makes it pending again.
  // A paused first request (offline) counts as settled: English beats loading for ever.
  return me.isSuccess || me.isFetched || me.fetchStatus === 'paused' || readDevice() !== null;
}
