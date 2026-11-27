import { randomBytes, randomUUID } from 'node:crypto';
import { all, consumeRate, get, hash, run, type Row } from './store';
import { fail, requestOrigin } from './http';
import type { Access, Scope } from '../types';
export interface Principal {
  workspaceId: string;
  scope: Scope;
  resourceId: string | null;
  access: Access;
  keyId: string | null;
  cookie?: string;
}
export const sessionCookie = 'memojix_workspace';
export function authenticate(request: Request, bootstrap = false): Principal {
  const authorization = request.headers.get('authorization');
  let principal: Principal | undefined;
  if (authorization) {
    const match = /^Bearer (mjx_[a-zA-Z0-9_-]{43})$/.exec(authorization);
    const key =
      match && get('SELECT * FROM api_keys WHERE token_hash=?', hash(match[1]));
    if (!key)
      fail(
        401,
        'invalid_api_key',
        'The API key is invalid or has been revoked.',
      );
    principal = {
      workspaceId: String(key.workspace_id),
      scope: key.scope as Scope,
      resourceId: key.resource_id as string | null,
      access: key.access as Access,
      keyId: String(key.id),
    };
    run(
      'UPDATE api_keys SET last_used_at=? WHERE id=?',
      new Date().toISOString(),
      principal.keyId,
    );
  } else {
    const externalOrigin = requestOrigin(request);
    if (
      bootstrap &&
      (request.headers.get('sec-fetch-site') === 'cross-site' ||
        (request.headers.has('origin') &&
          request.headers.get('origin') !== externalOrigin))
    ) {
      fail(
        403,
        'invalid_origin',
        'Open the dashboard directly to create a workspace.',
      );
    }
    const token = request.headers
      .get('cookie')
      ?.split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith(`${sessionCookie}=`))
      ?.slice(sessionCookie.length + 1);
    const workspace =
      token &&
      /^[a-zA-Z0-9_-]{43}$/.test(token) &&
      get('SELECT id FROM workspaces WHERE token_hash=?', hash(token));
    if (workspace)
      principal = {
        workspaceId: String(workspace.id),
        scope: 'admin',
        resourceId: null,
        access: 'write',
        keyId: null,
      };
    if (!principal && bootstrap) {
      if (!consumeRate('guest-bootstrap', 300))
        fail(
          429,
          'rate_limit',
          'Too many guest workspaces were created. Try again in a minute.',
        );
      const token = randomBytes(32).toString('base64url'),
        id = randomUUID();
      run(
        'INSERT INTO workspaces(id,token_hash,created_at) VALUES(?,?,?)',
        id,
        hash(token),
        new Date().toISOString(),
      );
      principal = {
        workspaceId: id,
        scope: 'admin',
        resourceId: null,
        access: 'write',
        keyId: null,
        cookie: `${sessionCookie}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${externalOrigin.startsWith('https:') ? '; Secure' : ''}`,
      };
    }
    if (!principal)
      fail(
        401,
        'workspace_required',
        'Open the dashboard to create a guest workspace, or send a Bearer API key.',
      );
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const origin = request.headers.get('origin');
      if (origin !== externalOrigin)
        fail(
          403,
          'invalid_origin',
          'Browser changes must come from the same origin.',
        );
    }
  }
  if (!consumeRate(`api:${principal.keyId || principal.workspaceId}`, 120))
    fail(429, 'rate_limit', 'Too many requests. Try again in a minute.');
  return principal;
}
export function requireAdmin(principal: Principal, write = false) {
  if (principal.scope !== 'admin' || (write && principal.access !== 'write'))
    fail(403, 'forbidden', 'An admin key with the required access is needed.');
}
export function workspaceDatabase(principal: Principal, id: string): Row {
  const row = get(
    'SELECT * FROM databases WHERE id=? AND workspace_id=?',
    id,
    principal.workspaceId,
  );
  if (!row) fail(404, 'not_found', 'Database not found.');
  return row;
}
export function workspaceCollection(principal: Principal, id: string): Row {
  const row = get(
    'SELECT c.* FROM collections c JOIN databases d ON d.id=c.database_id WHERE c.id=? AND d.workspace_id=?',
    id,
    principal.workspaceId,
  );
  if (!row) fail(404, 'not_found', 'Collection not found.');
  return row;
}
export function databaseAccess(
  principal: Principal,
  id: string,
  write = false,
): Row {
  const row = workspaceDatabase(principal, id);
  const allowed =
    principal.scope === 'admin' ||
    (principal.scope === 'database' && principal.resourceId === id) ||
    (!write &&
      principal.scope === 'collection' &&
      workspaceCollection(principal, principal.resourceId!).database_id === id);
  if (!allowed || (write && principal.access !== 'write'))
    fail(
      403,
      'forbidden',
      'This key does not have the required database access.',
    );
  return row;
}
export function collectionAccess(
  principal: Principal,
  id: string,
  write = false,
): Row {
  const row = workspaceCollection(principal, id);
  const allowed =
    principal.scope === 'admin' ||
    (principal.scope === 'database' &&
      principal.resourceId === row.database_id) ||
    (principal.scope === 'collection' && principal.resourceId === id);
  if (!allowed || (write && principal.access !== 'write'))
    fail(
      403,
      'forbidden',
      'This key does not have the required collection access.',
    );
  return row;
}
export function visibleDatabases(principal: Principal): Row[] {
  const rows = all(
    'SELECT * FROM databases WHERE workspace_id=? ORDER BY created_at DESC',
    principal.workspaceId,
  );
  if (principal.scope === 'admin') return rows;
  if (principal.scope === 'database')
    return rows.filter((row) => row.id === principal.resourceId);
  const collection = workspaceCollection(principal, principal.resourceId!);
  return rows.filter((row) => row.id === collection.database_id);
}
export function visibleCollections(
  principal: Principal,
  databaseId?: string,
): Row[] {
  const rows = all(
    `SELECT c.* FROM collections c JOIN databases d ON d.id=c.database_id WHERE d.workspace_id=?${databaseId ? ' AND d.id=?' : ''} ORDER BY c.created_at DESC`,
    ...[principal.workspaceId, ...(databaseId ? [databaseId] : [])],
  );
  return rows.filter(
    (row) =>
      principal.scope === 'admin' ||
      (principal.scope === 'database' &&
        row.database_id === principal.resourceId) ||
      (principal.scope === 'collection' && row.id === principal.resourceId),
  );
}
