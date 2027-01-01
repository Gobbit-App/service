/**
 * 072: a platform admin needs the second step, and admins are fixed addresses shared by every
 * worker that can each be set up only once. So set them up before the tests and save the sessions.
 */
import { request } from '@playwright/test';
import { addSecondStep, adminStatePath, signInByMagicLink } from './fixtures/identity';
import {
  ADMIN_EMAIL,
  COMMUNAL_ADMIN_EMAILS,
  DOMAINS_ADMIN_EMAIL,
  WAITLIST_ADMIN_EMAIL,
} from './lib/stack-config';

export default async function globalSetup(): Promise<void> {
  const admins = [ADMIN_EMAIL, DOMAINS_ADMIN_EMAIL, WAITLIST_ADMIN_EMAIL, ...COMMUNAL_ADMIN_EMAILS];
  for (const email of admins) {
    const { api } = await signInByMagicLink({ request }, email);
    await addSecondStep({ email, api });
    await api.storageState({ path: adminStatePath(email) });
    await api.dispose();
  }
}
