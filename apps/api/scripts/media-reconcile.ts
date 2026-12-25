import { v2 as cloudinary } from 'cloudinary';
import { assetResourceTypes, type AssetResourceType } from '@gobbit/shared';
import { createDb, createPool } from '@gobbit/db';
import { parseEnv } from '../src/env';
import { parseCloudinaryUrl } from '../src/lib/cloudinary-url';
import { createCloudinaryMediaStore } from '../src/media/media-store';
import { ownUploads, parseReconcileArgs, RECONCILE_TAGS, unrecorded } from '../src/media/reconcile';
import { createAssetsRepo } from '../src/repositories/assets.repo';

/**
 * `pnpm media:reconcile [--delete]`: lists editor and ingest uploads under
 * `CLOUDINARY_ROOT_FOLDER` that have no asset row (made before 012 recorded them). Dry run by default; only `--delete` removes anything.
 */
const PAGE = 500;

async function listTagged(
  auth: Record<string, string>,
  tag: string,
  resourceType: AssetResourceType,
): Promise<string[]> {
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const res = (await cloudinary.api.resources_by_tag(tag, {
      ...auth,
      resource_type: resourceType,
      max_results: PAGE,
      ...(cursor ? { next_cursor: cursor } : {}),
    })) as { resources: { public_id: string }[]; next_cursor?: string };
    ids.push(...res.resources.map((r) => r.public_id));
    cursor = res.next_cursor;
  } while (cursor);
  return ids;
}

async function main(): Promise<void> {
  const args = parseReconcileArgs(process.argv.slice(2));
  const env = parseEnv();
  if (!env.CLOUDINARY_URL) throw new Error('CLOUDINARY_URL is not set');
  const creds = parseCloudinaryUrl(env.CLOUDINARY_URL);
  const auth = { cloud_name: creds.cloudName, api_key: creds.apiKey, api_secret: creds.apiSecret };
  const pool = createPool(env.DATABASE_URL);
  try {
    const assets = createAssetsRepo(createDb(pool));
    // D388: PDFs are image resources, audio and video are video resources.
    const found = new Map<AssetResourceType, string[]>();
    for (const resourceType of assetResourceTypes) {
      for (const tag of RECONCILE_TAGS) {
        const listed = ownUploads(
          await listTagged(auth, tag, resourceType),
          env.CLOUDINARY_ROOT_FOLDER,
        );
        const recorded = new Set<string>();
        for (let i = 0; i < listed.length; i += PAGE) {
          for (const id of await assets.recordedAmong(listed.slice(i, i + PAGE))) recorded.add(id);
        }
        const missing = unrecorded(listed, recorded);
        console.log(
          `${tag} (${resourceType}): ${listed.length} listed, ${missing.length} without an asset row`,
        );
        found.set(resourceType, [...(found.get(resourceType) ?? []), ...missing]);
      }
    }
    const total = [...found.values()].flat();
    for (const id of total) console.log(`  ${id}`);

    if (!args.delete) {
      console.log(total.length ? 'dry run: pass --delete to remove them' : 'nothing to do');
      return;
    }
    const store = createCloudinaryMediaStore(creds, env.CLOUDINARY_ROOT_FOLDER);
    let failed = 0;
    for (const [resourceType, ids] of found) {
      for (let i = 0; i < ids.length; i += 100) {
        const outcomes = await store.deleteMany(ids.slice(i, i + 100), resourceType);
        failed += [...outcomes.values()].filter((o) => o === 'failed').length;
      }
    }
    console.log(`deleted ${total.length - failed}, failed ${failed}`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
