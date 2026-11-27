import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import type { ApiKey, Collection, Database, Memoji } from '../types';

export const dataDir = resolve(
  /* turbopackIgnore: true */ process.env.MEMOJIX_DATA_DIR || '.data',
);
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
export const imageDir = join(dataDir, 'images');
mkdirSync(imageDir, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(join(dataDir, 'memojix.sqlite'));
db.exec(
  'PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;',
);
db.exec(`
 CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, openai_key TEXT, key_hint TEXT, created_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS databases (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS collections (
  id TEXT PRIMARY KEY, database_id TEXT NOT NULL REFERENCES databases(id), name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS memojis (
  id TEXT PRIMARY KEY, collection_id TEXT NOT NULL REFERENCES collections(id), name TEXT NOT NULL,
  features TEXT NOT NULL, resolved_features TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL,
  error TEXT, version INTEGER NOT NULL DEFAULT 0, image_file TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE, prefix TEXT NOT NULL, scope TEXT NOT NULL,
  resource_id TEXT, access TEXT NOT NULL, created_at TEXT NOT NULL, last_used_at TEXT
 );
 CREATE TABLE IF NOT EXISTS rate_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS generation_locks (workspace_id TEXT PRIMARY KEY, expires INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS db_workspace ON databases(workspace_id);
 CREATE INDEX IF NOT EXISTS collection_database ON collections(database_id);
 CREATE INDEX IF NOT EXISTS memoji_collection ON memojis(collection_id);
 PRAGMA user_version=1;
`);

export type Row = Record<string, string | number | null>;
export function get(
  sql: string,
  ...args: (string | number | null)[]
): Row | undefined {
  return db.prepare(sql).get(...args) as Row | undefined;
}
export function all(sql: string, ...args: (string | number | null)[]): Row[] {
  return db.prepare(sql).all(...args) as Row[];
}
export function run(sql: string, ...args: (string | number | null)[]) {
  return db.prepare(sql).run(...args);
}
export function hash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}
function encryptionKey(): Buffer {
  const configured = process.env.MEMOJIX_ENCRYPTION_KEY;
  if (configured) {
    if (!/^[0-9a-fA-F]{64}$/.test(configured))
      throw new Error(
        'MEMOJIX_ENCRYPTION_KEY must be 64 hexadecimal characters.',
      );
    return Buffer.from(configured, 'hex');
  }
  const file = join(dataDir, 'encryption.key');
  try {
    return readFileSync(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    try {
      writeFileSync(file, randomBytes(32), { flag: 'wx', mode: 0o600 });
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code !== 'EEXIST') throw cause;
    }
    return readFileSync(file);
  }
}
export function encrypt(value: string): string {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(value, 'utf8'),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), ciphertext]
    .map((v) => v.toString('base64'))
    .join('.');
}
export function decrypt(value: string): string {
  const [iv, tag, ciphertext] = value
    .split('.')
    .map((v) => Buffer.from(v, 'base64'));
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString('utf8');
}
export function database(row: Row): Database {
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description),
    createdAt: String(row.created_at),
  };
}
export function collection(row: Row): Collection {
  return {
    id: String(row.id),
    databaseId: String(row.database_id),
    name: String(row.name),
    description: String(row.description),
    createdAt: String(row.created_at),
  };
}
export function apiKey(row: Row): ApiKey {
  return {
    id: String(row.id),
    name: String(row.name),
    prefix: String(row.prefix),
    scope: row.scope as ApiKey['scope'],
    resourceId: row.resource_id as string | null,
    access: row.access as ApiKey['access'],
    createdAt: String(row.created_at),
    lastUsedAt: row.last_used_at as string | null,
  };
}
export function memoji(row: Row): Memoji {
  return {
    id: String(row.id),
    collectionId: String(row.collection_id),
    name: String(row.name),
    features: JSON.parse(String(row.features)),
    resolvedFeatures: JSON.parse(String(row.resolved_features)),
    imageUrl: row.image_file
      ? `/api/v1/memojis/${row.id}/image?v=${row.version}`
      : null,
    status: row.status as Memoji['status'],
    error: row.error as string | null,
    version: Number(row.version),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}
export function consumeRate(
  bucket: string,
  limit: number,
  period = 60_000,
): boolean {
  const now = Date.now();
  const row = get(
    `INSERT INTO rate_limits(bucket,count,expires) VALUES(?,1,?)
 ON CONFLICT(bucket) DO UPDATE SET count=CASE WHEN expires < ? THEN 1 ELSE count+1 END,
 expires=CASE WHEN expires < ? THEN excluded.expires ELSE expires END RETURNING count`,
    bucket,
    now + period,
    now,
    now,
  );
  if (Math.random() < 0.01)
    run('DELETE FROM rate_limits WHERE expires < ?', now);
  return Number(row?.count) <= limit;
}
export function acquireGeneration(workspaceId: string): boolean {
  const now = Date.now();
  return (
    run(
      `INSERT INTO generation_locks(workspace_id,expires) VALUES(?,?)
 ON CONFLICT(workspace_id) DO UPDATE SET expires=excluded.expires WHERE generation_locks.expires < ?`,
      workspaceId,
      now + 300_000,
      now,
    ).changes > 0
  );
}
export function releaseGeneration(workspaceId: string) {
  run('DELETE FROM generation_locks WHERE workspace_id=?', workspaceId);
}

/** A terminated process cannot release its generation lease or update its pending record. */
export function recoverAbandonedGenerations(workspaceId: string) {
  run(
    `UPDATE memojis SET status='failed', error='Generation was interrupted. Regenerate to try again.', updated_at=?
 WHERE status='generating' AND collection_id IN (
  SELECT c.id FROM collections c JOIN databases d ON d.id=c.database_id WHERE d.workspace_id=?
 ) AND NOT EXISTS(SELECT 1 FROM generation_locks WHERE workspace_id=? AND expires>?)`,
    new Date().toISOString(),
    workspaceId,
    workspaceId,
    Date.now(),
  );
}
