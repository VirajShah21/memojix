import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import {
  featureNames,
  type GeneratedMemoji,
  type MemojiFeatures,
} from '../types';
import { generateMemoji } from './generator';
import { JevConfigurationError } from './jev';
import {
  authenticate,
  collectionAccess,
  databaseAccess,
  requireAdmin,
  visibleCollections,
  visibleDatabases,
  workspaceCollection,
  workspaceDatabase,
  type Principal,
} from './auth';
import {
  acquireGeneration,
  all,
  apiKey,
  collection,
  consumeRate,
  database,
  decrypt,
  encrypt,
  get,
  hash,
  imageDir,
  memoji,
  recoverAbandonedGenerations,
  releaseGeneration,
  run,
  type Row,
} from './store';
import { body, errorResponse, fail, json } from './http';

const resourceSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().max(500).optional(),
  })
  .strict();
const updateSchema = resourceSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Provide a name or description.');
const featuresSchema = z
  .object(
    Object.fromEntries(
      featureNames.map((name) => [
        name,
        z
          .string()
          .trim()
          .min(1)
          .max(name === 'additionalDetails' ? 1000 : 200)
          .optional(),
      ]),
    ) as Record<(typeof featureNames)[number], z.ZodOptional<z.ZodString>>,
  )
  .strict();
const generationSchema = z
  .object({ features: featuresSchema.optional() })
  .strict();
const keySchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    scope: z.enum(['admin', 'database', 'collection']),
    resourceId: z.uuid().nullable().optional(),
    access: z.enum(['read', 'write']),
  })
  .strict()
  .refine(
    (v) => (v.scope === 'admin' ? !v.resourceId : Boolean(v.resourceId)),
    'Use no resource for admin keys, and a resource ID for scoped keys.',
  );
const settingsSchema = z
  .object({
    openaiApiKey: z
      .string()
      .trim()
      .min(20)
      .max(512)
      .startsWith('sk-')
      .nullable(),
  })
  .strict();
type Generator = (
  key: string,
  features: MemojiFeatures,
) => Promise<GeneratedMemoji>;
const now = () => new Date().toISOString();

function findMemoji(principal: Principal, id: string, write = false): Row {
  const row = get(
    'SELECT m.* FROM memojis m JOIN collections c ON c.id=m.collection_id JOIN databases d ON d.id=c.database_id WHERE m.id=? AND d.workspace_id=?',
    id,
    principal.workspaceId,
  );
  if (!row) fail(404, 'not_found', 'Memoji not found.');
  collectionAccess(principal, String(row.collection_id), write);
  return row;
}
function listMemojis(principal: Principal, collectionId?: string) {
  const permitted = new Set(visibleCollections(principal).map((row) => row.id));
  return all(
    `SELECT m.* FROM memojis m JOIN collections c ON c.id=m.collection_id JOIN databases d ON d.id=c.database_id WHERE d.workspace_id=?${collectionId ? ' AND c.id=?' : ''} ORDER BY m.created_at DESC`,
    ...[principal.workspaceId, ...(collectionId ? [collectionId] : [])],
  )
    .filter((row) => permitted.has(row.collection_id))
    .map(memoji);
}
async function generate(
  principal: Principal,
  collectionId: string,
  features: MemojiFeatures,
  generator: Generator,
  previous?: Row,
): Promise<Response> {
  collectionAccess(principal, collectionId, true);
  const workspace = get(
    'SELECT openai_key FROM workspaces WHERE id=?',
    principal.workspaceId,
  );
  if (!workspace?.openai_key)
    fail(
      422,
      'provider_not_configured',
      'Add an OpenAI API key in Settings before generating a memoji.',
    );
  if (!consumeRate(`generation:${principal.workspaceId}`, 5))
    fail(
      429,
      'generation_rate_limit',
      'Generation is limited to five requests per minute per workspace.',
    );
  if (!acquireGeneration(principal.workspaceId))
    fail(
      409,
      'generation_in_progress',
      'Another memoji is being generated in this workspace. Try again after it finishes.',
    );
  const id = previous ? String(previous.id) : randomUUID();
  const timestamp = now();
  const merged: MemojiFeatures = previous
    ? { ...JSON.parse(String(previous.features)), ...features }
    : features;
  const version = previous ? Number(previous.version) + 1 : 1;
  let output: string | undefined;
  let succeeded = false;
  try {
    if (!previous)
      run(
        'INSERT INTO memojis(id,collection_id,name,features,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',
        id,
        collectionId,
        features.name || 'Untitled memoji',
        JSON.stringify(features),
        'generating',
        timestamp,
        timestamp,
      );
    const result = await generator(
      decrypt(String(workspace.openai_key)),
      merged,
    );
    if (
      !Buffer.isBuffer(result.image) ||
      result.image.length < 8 ||
      !result.image
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    )
      throw new Error('Invalid image output');
    output = `${id}.${version}.${randomBytes(6).toString('hex')}.png`;
    const path = join(imageDir, output),
      temp = `${path}.tmp`;
    writeFileSync(temp, result.image, { mode: 0o600 });
    renameSync(temp, path);
    run(
      `UPDATE memojis SET name=?, features=?, resolved_features=?, status='ready', error=NULL, image_file=?, version=?, updated_at=? WHERE id=?`,
      merged.name || result.resolvedFeatures.name || 'Untitled memoji',
      JSON.stringify(merged),
      JSON.stringify(result.resolvedFeatures),
      output,
      version,
      now(),
      id,
    );
    succeeded = true;
    if (previous?.image_file) {
      try {
        unlinkSync(join(imageDir, String(previous.image_file)));
      } catch {
        /* Old image cleanup is best effort. */
      }
    }
    return json(
      memoji(get('SELECT * FROM memojis WHERE id=?', id)!),
      previous ? 200 : 201,
    );
  } catch (error) {
    if (!succeeded && output) {
      try {
        unlinkSync(join(imageDir, output));
      } catch {
        /* A failed write may leave no file. */
      }
    }
    const configurationError = error instanceof JevConfigurationError;
    const message = configurationError
      ? 'Set TYPESAFE_API_KEY on the server to fill in missing avatar features.'
      : 'Generation failed. Check your provider keys, model access, and billing, then try again.';
    if (previous)
      run(
        'UPDATE memojis SET error=?, updated_at=? WHERE id=?',
        message,
        now(),
        id,
      );
    else
      run(
        "UPDATE memojis SET status='failed', error=?, updated_at=? WHERE id=?",
        message,
        now(),
        id,
      );
    fail(
      configurationError ? 503 : 502,
      configurationError ? 'jev_not_configured' : 'generation_failed',
      message,
    );
  } finally {
    releaseGeneration(principal.workspaceId);
  }
}

export async function handleRequest(
  request: Request,
  generator: Generator = generateMemoji,
): Promise<Response> {
  try {
    const url = new URL(request.url),
      path = url.pathname.replace(/\/$/, ''),
      method = request.method;
    const principal = authenticate(
      request,
      path === '/api/workspace' && method === 'GET',
    );
    recoverAbandonedGenerations(principal.workspaceId);
    if (path.startsWith('/api/workspace')) {
      requireAdmin(principal, method !== 'GET');
      if (path === '/api/workspace' && method === 'GET') {
        const workspace = get(
          'SELECT openai_key,key_hint FROM workspaces WHERE id=?',
          principal.workspaceId,
        )!;
        return json(
          {
            databases: visibleDatabases(principal).map(database),
            collections: visibleCollections(principal).map(collection),
            memojis: listMemojis(principal),
            keys: all(
              'SELECT * FROM api_keys WHERE workspace_id=? ORDER BY created_at DESC',
              principal.workspaceId,
            ).map(apiKey),
            settings: {
              hasOpenAIKey: Boolean(workspace.openai_key),
              hasJevKey: Boolean(process.env.TYPESAFE_API_KEY),
              keyHint: workspace.key_hint,
            },
          },
          200,
          principal.cookie ? { 'Set-Cookie': principal.cookie } : undefined,
        );
      }
      if (path === '/api/workspace' && method === 'PATCH') {
        const settings = await body(request, settingsSchema);
        run(
          'UPDATE workspaces SET openai_key=?,key_hint=? WHERE id=?',
          settings.openaiApiKey ? encrypt(settings.openaiApiKey) : null,
          settings.openaiApiKey
            ? `••••${settings.openaiApiKey.slice(-4)}`
            : null,
          principal.workspaceId,
        );
        return json({
          hasOpenAIKey: Boolean(settings.openaiApiKey),
          keyHint: settings.openaiApiKey
            ? `••••${settings.openaiApiKey.slice(-4)}`
            : null,
        });
      }
      if (path === '/api/workspace/keys' && method === 'POST') {
        const input = await body(request, keySchema);
        if (input.scope === 'database')
          workspaceDatabase(principal, input.resourceId!);
        if (input.scope === 'collection')
          workspaceCollection(principal, input.resourceId!);
        const token = `mjx_${randomBytes(32).toString('base64url')}`,
          id = randomUUID();
        run(
          'INSERT INTO api_keys(id,workspace_id,name,token_hash,prefix,scope,resource_id,access,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
          id,
          principal.workspaceId,
          input.name,
          hash(token),
          token.slice(0, 11),
          input.scope,
          input.resourceId || null,
          input.access,
          now(),
        );
        return json(
          {
            ...apiKey(get('SELECT * FROM api_keys WHERE id=?', id)!),
            key: token,
          },
          201,
        );
      }
      const match = /^\/api\/workspace\/keys\/([^/]+)$/.exec(path);
      if (match && method === 'DELETE') {
        if (
          !run(
            'DELETE FROM api_keys WHERE id=? AND workspace_id=?',
            match[1],
            principal.workspaceId,
          ).changes
        )
          fail(404, 'not_found', 'API key not found.');
        return json({ revoked: true });
      }
      fail(404, 'not_found', 'Endpoint not found.');
    }
    if (path === '/api/v1/ping' && method === 'GET') {
      const resource =
        principal.scope === 'database'
          ? database(workspaceDatabase(principal, principal.resourceId!))
          : principal.scope === 'collection'
            ? collection(workspaceCollection(principal, principal.resourceId!))
            : null;
      return json({
        scope: principal.scope,
        resource,
        access: principal.access,
      });
    }
    if (path === '/api/v1/databases') {
      if (method === 'GET')
        return json(visibleDatabases(principal).map(database));
      if (method === 'POST') {
        requireAdmin(principal, true);
        const input = await body(request, resourceSchema),
          id = randomUUID();
        run(
          'INSERT INTO databases(id,workspace_id,name,description,created_at) VALUES(?,?,?,?,?)',
          id,
          principal.workspaceId,
          input.name,
          input.description || '',
          now(),
        );
        return json(database(workspaceDatabase(principal, id)), 201);
      }
    }
    let match = /^\/api\/v1\/databases\/([^/]+)$/.exec(path);
    if (match) {
      const row = databaseAccess(principal, match[1], method === 'PATCH');
      if (method === 'GET') return json(database(row));
      if (method === 'PATCH') {
        const input = await body(request, updateSchema);
        run(
          'UPDATE databases SET name=?,description=? WHERE id=?',
          input.name ?? row.name,
          input.description ?? row.description,
          match[1],
        );
        return json(database(workspaceDatabase(principal, match[1])));
      }
    }
    match = /^\/api\/v1\/databases\/([^/]+)\/collections$/.exec(path);
    if (match) {
      databaseAccess(principal, match[1], method === 'POST');
      if (method === 'GET')
        return json(visibleCollections(principal, match[1]).map(collection));
      if (method === 'POST') {
        const input = await body(request, resourceSchema),
          id = randomUUID();
        run(
          'INSERT INTO collections(id,database_id,name,description,created_at) VALUES(?,?,?,?,?)',
          id,
          match[1],
          input.name,
          input.description || '',
          now(),
        );
        return json(collection(workspaceCollection(principal, id)), 201);
      }
    }
    if (path === '/api/v1/collections' && method === 'GET')
      return json(visibleCollections(principal).map(collection));
    if (path === '/api/v1/collections' && method === 'POST') {
      const input = await body(
        request,
        resourceSchema.extend({ databaseId: z.uuid() }),
      );
      databaseAccess(principal, input.databaseId, true);
      const id = randomUUID();
      run(
        'INSERT INTO collections(id,database_id,name,description,created_at) VALUES(?,?,?,?,?)',
        id,
        input.databaseId,
        input.name,
        input.description || '',
        now(),
      );
      return json(collection(workspaceCollection(principal, id)), 201);
    }
    match = /^\/api\/v1\/collections\/([^/]+)$/.exec(path);
    if (match) {
      const row = collectionAccess(principal, match[1], method === 'PATCH');
      if (method === 'GET') return json(collection(row));
      if (method === 'PATCH') {
        const input = await body(request, updateSchema);
        run(
          'UPDATE collections SET name=?,description=? WHERE id=?',
          input.name ?? row.name,
          input.description ?? row.description,
          match[1],
        );
        return json(collection(workspaceCollection(principal, match[1])));
      }
    }
    if (path === '/api/v1/memojis' && method === 'GET')
      return json(listMemojis(principal));
    match = /^\/api\/v1\/collections\/([^/]+)\/memojis$/.exec(path);
    if (match) {
      collectionAccess(principal, match[1], method === 'POST');
      if (method === 'GET') return json(listMemojis(principal, match[1]));
      if (method === 'POST')
        return await generate(
          principal,
          match[1],
          (await body(request, generationSchema)).features || {},
          generator,
        );
    }
    match = /^\/api\/v1\/memojis\/([^/]+)\/regenerate$/.exec(path);
    if (match && method === 'POST') {
      const input = await body(request, generationSchema);
      const previous = findMemoji(principal, match[1], true);
      return await generate(
        principal,
        String(previous.collection_id),
        input.features || {},
        generator,
        previous,
      );
    }
    match = /^\/api\/v1\/memojis\/([^/]+)\/image$/.exec(path);
    if (match && method === 'GET') {
      const row = findMemoji(principal, match[1]);
      if (!row.image_file)
        fail(404, 'image_not_found', 'This memoji does not have an image yet.');
      try {
        return new Response(
          new Uint8Array(readFileSync(join(imageDir, String(row.image_file)))),
          {
            headers: {
              'Content-Type': 'image/png',
              'Cache-Control': 'private, no-store',
              'X-Content-Type-Options': 'nosniff',
            },
          },
        );
      } catch {
        fail(404, 'image_not_found', 'The image file could not be found.');
      }
    }
    match = /^\/api\/v1\/memojis\/([^/]+)$/.exec(path);
    if (match && method === 'GET')
      return json(memoji(findMemoji(principal, match[1])));
    fail(404, 'not_found', 'Endpoint not found.');
  } catch (error) {
    return errorResponse(error);
  }
}
