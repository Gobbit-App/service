import { eq } from 'drizzle-orm';
import { passwordCredentials, type DbExecutor, type PasswordCredentialRow } from '@gobbit/db';

export function createPasswordCredentialsRepo(db: DbExecutor) {
  const byUser = (userId: string) =>
    db.select().from(passwordCredentials).where(eq(passwordCredentials.userId, userId));

  return {
    async findByUserId(userId: string): Promise<PasswordCredentialRow | null> {
      const [row] = await byUser(userId);
      return row ?? null;
    },

    /** Locks the row until the caller's transaction ends (D653). */
    async findForUpdate(userId: string): Promise<PasswordCredentialRow | null> {
      const [row] = await byUser(userId).for('update');
      return row ?? null;
    },

    async upsert(userId: string, passwordHash: string): Promise<void> {
      await db
        .insert(passwordCredentials)
        .values({ userId, passwordHash })
        .onConflictDoUpdate({ target: passwordCredentials.userId, set: { passwordHash } });
    },
  };
}

export type PasswordCredentialsRepo = ReturnType<typeof createPasswordCredentialsRepo>;
