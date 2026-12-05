import { useQuery } from '@tanstack/react-query';
import { configQuery, meQuery } from '../api/queries';

/** D483: true until the consent wall is answered (or while what decides it is still loading), online or not. */
export function useConsentPending(): boolean {
  const me = useQuery(meQuery());
  const config = useQuery(configQuery());
  return (
    !me.data ||
    !config.data ||
    (Boolean(config.data.analytics) && me.data.analyticsConsent?.value === 'unanswered')
  );
}
