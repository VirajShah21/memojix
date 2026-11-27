import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  GeneratedMemoji,
  MemojiFeatures,
  Database,
  Collection,
} from '../src/lib/types';

const directory = mkdtempSync(join(tmpdir(), 'memojix-test-'));
process.env.MEMOJIX_DATA_DIR = directory;
process.env.MEMOJIX_ENCRYPTION_KEY = 'ab'.repeat(32);
let handleRequest: typeof import('../src/lib/server/service').handleRequest;
let get: typeof import('../src/lib/server/store').get;
after(() => rmSync(directory, { recursive: true, force: true }));
const origin = 'http://localhost:3000';
type Generator = (
  key: string,
  features: MemojiFeatures,
) => Promise<GeneratedMemoji>;
async function request(
  path: string,
  method = 'GET',
  input?: unknown,
  credential?: string,
  generator?: Generator,
  customOrigin = origin,
) {
  const headers = new Headers();
  if (credential?.startsWith('mjx_'))
    headers.set('Authorization', `Bearer ${credential}`);
  else if (credential) headers.set('Cookie', credential);
  if (method !== 'GET') headers.set('Origin', customOrigin);
  if (input !== undefined) headers.set('Content-Type', 'application/json');
  return handleRequest(
    new Request(`${origin}${path}`, {
      method,
      headers,
      body: input === undefined ? undefined : JSON.stringify(input),
    }),
    generator,
  );
}
async function data(response: Response) {
  return (await response.json()).data;
}
async function workspace() {
  const response = await request('/api/workspace');
  assert.equal(response.status, 200);
  return response.headers.get('set-cookie')!.split(';')[0];
}
async function createKey(
  cookie: string,
  scope: string,
  resourceId: string | null,
  access = 'write',
) {
  const response = await request(
    '/api/workspace/keys',
    'POST',
    { name: `${scope} test`, scope, resourceId, access },
    cookie,
  );
  assert.equal(response.status, 201);
  return data(response);
}
let cookieA: string, cookieB: string;
let dbA: Database, dbOther: Database, dbB: Database;
let collectionA: Collection,
  collectionSibling: Collection,
  collectionOther: Collection;
before(async () => {
  ({ handleRequest } = await import('../src/lib/server/service'));
  ({ get } = await import('../src/lib/server/store'));
  cookieA = await workspace();
  cookieB = await workspace();
  dbA = await data(
    await request('/api/v1/databases', 'POST', { name: 'A' }, cookieA),
  );
  dbOther = await data(
    await request('/api/v1/databases', 'POST', { name: 'A other' }, cookieA),
  );
  dbB = await data(
    await request('/api/v1/databases', 'POST', { name: 'B' }, cookieB),
  );
  collectionA = await data(
    await request(
      `/api/v1/databases/${dbA.id}/collections`,
      'POST',
      { name: 'Team' },
      cookieA,
    ),
  );
  collectionSibling = await data(
    await request(
      `/api/v1/databases/${dbA.id}/collections`,
      'POST',
      { name: 'Sibling' },
      cookieA,
    ),
  );
  collectionOther = await data(
    await request(
      `/api/v1/databases/${dbOther.id}/collections`,
      'POST',
      { name: 'Other' },
      cookieA,
    ),
  );
});

test('guest workspaces are isolated and bearer failures do not fall back to a cookie', async () => {
  const list = await data(
    await request('/api/v1/databases', 'GET', undefined, cookieB),
  );
  assert.deepEqual(
    list.map((v: { id: string }) => v.id),
    [dbB.id],
  );
  assert.equal(
    (await request(`/api/v1/databases/${dbA.id}`, 'GET', undefined, cookieB))
      .status,
    404,
  );
  assert.equal(
    (
      await request(
        `/api/v1/collections/${collectionA.id}`,
        'GET',
        undefined,
        cookieB,
      )
    ).status,
    404,
  );
  const response = await handleRequest(
    new Request(`${origin}/api/v1/ping`, {
      headers: { Cookie: cookieA, Authorization: 'Bearer invalid' },
    }),
  );
  assert.equal(response.status, 401);
});

test('database and collection scopes filter lists and reject mutations outside their scope', async () => {
  const databaseKey = await createKey(cookieA, 'database', dbA.id);
  const collectionKey = await createKey(cookieA, 'collection', collectionA.id);
  assert.deepEqual(
    (
      await data(
        await request('/api/v1/databases', 'GET', undefined, databaseKey.key),
      )
    ).map((v: { id: string }) => v.id),
    [dbA.id],
  );
  assert.equal(
    (
      await data(
        await request(
          '/api/v1/collections',
          'GET',
          undefined,
          collectionKey.key,
        ),
      )
    ).length,
    1,
  );
  assert.equal(
    (
      await request(
        `/api/v1/collections/${collectionSibling.id}`,
        'GET',
        undefined,
        collectionKey.key,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        `/api/v1/collections/${collectionOther.id}`,
        'GET',
        undefined,
        databaseKey.key,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        '/api/v1/databases',
        'POST',
        { name: 'Denied' },
        databaseKey.key,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        `/api/v1/databases/${dbA.id}`,
        'PATCH',
        { name: 'Denied' },
        collectionKey.key,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        `/api/v1/databases/${dbA.id}/collections`,
        'POST',
        { name: 'Denied' },
        collectionKey.key,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        `/api/v1/collections/${collectionA.id}`,
        'PATCH',
        { name: 'Renamed' },
        collectionKey.key,
      )
    ).status,
    200,
  );
  const ping = await data(
    await request('/api/v1/ping', 'GET', undefined, collectionKey.key),
  );
  assert.equal(ping.scope, 'collection');
  assert.equal(ping.resource.id, collectionA.id);
  assert.equal(ping.access, 'write');
});

test('read-only admin and resource keys cannot write or manage credentials', async () => {
  const readAdmin = await createKey(cookieA, 'admin', null, 'read');
  const readCollection = await createKey(
    cookieA,
    'collection',
    collectionA.id,
    'read',
  );
  assert.equal(
    (
      await request(
        '/api/workspace/keys',
        'POST',
        { name: 'Escalate', scope: 'admin', access: 'write' },
        readAdmin.key,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        '/api/workspace',
        'PATCH',
        { openaiApiKey: 'sk-test-12345678901234567890' },
        readAdmin.key,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        `/api/v1/collections/${collectionA.id}/memojis`,
        'POST',
        {},
        readCollection.key,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        `/api/v1/collections/${collectionA.id}`,
        'PATCH',
        { name: 'Denied' },
        readCollection.key,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        `/api/v1/collections/${collectionA.id}`,
        'GET',
        undefined,
        readCollection.key,
      )
    ).status,
    200,
  );
});

test('keys are shown once, stored as hashes, and stop working immediately after revocation', async () => {
  const key = await createKey(cookieA, 'admin', null);
  const persisted = get('SELECT token_hash FROM api_keys WHERE id=?', key.id)!;
  assert.notEqual(persisted.token_hash, key.key);
  assert.equal(String(persisted.token_hash).length, 64);
  const state = await data(
    await request('/api/workspace', 'GET', undefined, cookieA),
  );
  assert.equal(
    state.keys.some(
      (v: Record<string, unknown>) => 'key' in v || 'token_hash' in v,
    ),
    false,
  );
  assert.equal(
    (
      await request(
        `/api/workspace/keys/${key.id}`,
        'DELETE',
        undefined,
        cookieB,
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await request(
        `/api/workspace/keys/${key.id}`,
        'DELETE',
        undefined,
        cookieA,
      )
    ).status,
    200,
  );
  assert.equal(
    (await request('/api/v1/ping', 'GET', undefined, key.key)).status,
    401,
  );
});

test('browser writes require matching origin, while input validation and body limits are enforced', async () => {
  assert.equal(
    (
      await request(
        '/api/v1/databases',
        'POST',
        { name: 'Denied' },
        cookieA,
        undefined,
        'https://elsewhere.test',
      )
    ).status,
    403,
  );
  assert.equal(
    (await request('/api/v1/databases', 'POST', { name: '' }, cookieA)).status,
    400,
  );
  assert.equal(
    (
      await request(
        '/api/v1/databases',
        'POST',
        { name: 'Name', unknown: true },
        cookieA,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await request(
        '/api/v1/databases',
        'POST',
        { name: 'x'.repeat(17_000) },
        cookieA,
      )
    ).status,
    413,
  );
  assert.equal(
    (
      await request(
        `/api/v1/collections/${collectionA.id}/memojis`,
        'POST',
        {},
        cookieA,
      )
    ).status,
    422,
  );
  const noOrigin = await handleRequest(
    new Request(`${origin}/api/v1/databases`, {
      method: 'POST',
      headers: { Cookie: cookieA, 'Content-Type': 'application/json' },
      body: '{"name":"Denied"}',
    }),
  );
  assert.equal(noOrigin.status, 403);
});

test('OpenAI keys are encrypted at rest and persisted across database connections', async () => {
  const secret = 'sk-test-12345678901234567890';
  assert.equal(
    (
      await request(
        '/api/workspace',
        'PATCH',
        { openaiApiKey: secret },
        cookieA,
      )
    ).status,
    200,
  );
  const row = get(
    'SELECT openai_key FROM workspaces WHERE token_hash=?',
    (await import('../src/lib/server/store')).hash(cookieA.split('=')[1]),
  )!;
  assert.notEqual(row.openai_key, secret);
  assert.equal(String(row.openai_key).includes(secret), false);
  const state = await data(
    await request('/api/workspace', 'GET', undefined, cookieA),
  );
  assert.equal(state.settings.hasOpenAIKey, true);
  assert.equal(JSON.stringify(state).includes(secret), false);
  const freshConnection = new DatabaseSync(join(directory, 'memojix.sqlite'));
  assert.ok(
    freshConnection.prepare('SELECT id FROM databases WHERE id=?').get(dbA.id),
  );
  freshConnection.close();
});

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
  'base64',
);
test('generation stores private PNGs and failed regeneration preserves the last successful version', async () => {
  const success: Generator = async (key, features) => {
    assert.equal(key, 'sk-test-12345678901234567890');
    return { image: png, resolvedFeatures: { ...features, eyeColor: 'brown' } };
  };
  const response = await request(
    `/api/v1/collections/${collectionA.id}/memojis`,
    'POST',
    { features: { name: 'Mira', hairColor: 'black' } },
    cookieA,
    success,
  );
  assert.equal(response.status, 201);
  const generated = await data(response);
  assert.equal(generated.status, 'ready');
  assert.equal(generated.version, 1);
  const image = await request(generated.imageUrl, 'GET', undefined, cookieA);
  assert.equal(image.status, 200);
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  assert.equal(
    (await request(generated.imageUrl, 'GET', undefined, cookieB)).status,
    404,
  );
  const failure: Generator = async () => {
    throw new Error('secret provider body sk-private');
  };
  const failed = await request(
    `/api/v1/memojis/${generated.id}/regenerate`,
    'POST',
    { features: { shirtColor: 'green' } },
    cookieA,
    failure,
  );
  assert.equal(failed.status, 502);
  assert.equal((await failed.text()).includes('sk-private'), false);
  const preserved = await data(
    await request(`/api/v1/memojis/${generated.id}`, 'GET', undefined, cookieA),
  );
  assert.equal(preserved.status, 'ready');
  assert.equal(preserved.version, 1);
  assert.equal(preserved.imageUrl, generated.imageUrl);
  const regenerated = await data(
    await request(
      `/api/v1/memojis/${generated.id}/regenerate`,
      'POST',
      { features: { shirtColor: 'green' } },
      cookieA,
      success,
    ),
  );
  assert.equal(regenerated.version, 2);
  assert.equal(regenerated.features.hairColor, 'black');
  assert.equal(regenerated.features.shirtColor, 'green');
  const failedCreation = await request(
    `/api/v1/collections/${collectionA.id}/memojis`,
    'POST',
    { features: { name: 'Failed' } },
    cookieA,
    failure,
  );
  assert.equal(failedCreation.status, 502);
  const failedRecord = (
    await data(
      await request(
        `/api/v1/collections/${collectionA.id}/memojis`,
        'GET',
        undefined,
        cookieA,
      ),
    )
  ).find((v: { name: string }) => v.name === 'Failed');
  assert.equal(failedRecord.status, 'failed');
  assert.equal(failedRecord.imageUrl, null);
});

test('generation concurrency is enforced per workspace', async () => {
  const cookie = await workspace();
  await request(
    '/api/workspace',
    'PATCH',
    { openaiApiKey: 'sk-test-12345678901234567890' },
    cookie,
  );
  const database = await data(
    await request('/api/v1/databases', 'POST', { name: 'Concurrency' }, cookie),
  );
  const collection = await data(
    await request(
      `/api/v1/databases/${database.id}/collections`,
      'POST',
      { name: 'Test' },
      cookie,
    ),
  );
  let release!: () => void, entered!: () => void;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const pause = new Promise<void>((resolve) => {
    release = resolve;
  });
  const slow: Generator = async () => {
    entered();
    await pause;
    return { image: png, resolvedFeatures: {} };
  };
  const first = request(
    `/api/v1/collections/${collection.id}/memojis`,
    'POST',
    {},
    cookie,
    slow,
  );
  await started;
  assert.equal(
    (
      await request(
        `/api/v1/collections/${collection.id}/memojis`,
        'POST',
        {},
        cookie,
        slow,
      )
    ).status,
    409,
  );
  release();
  assert.equal((await first).status, 201);
});

test('missing Jev configuration produces an actionable503 and persists the failed attempt', async () => {
  const cookie = await workspace();
  await request(
    '/api/workspace',
    'PATCH',
    { openaiApiKey: 'sk-test-12345678901234567890' },
    cookie,
  );
  const database = await data(
    await request(
      '/api/v1/databases',
      'POST',
      { name: 'Jev configuration' },
      cookie,
    ),
  );
  const collection = await data(
    await request(
      `/api/v1/databases/${database.id}/collections`,
      'POST',
      { name: 'Test' },
      cookie,
    ),
  );
  const { JevConfigurationError } = await import('../src/lib/server/jev');
  const missingConfig: Generator = async () => {
    throw new JevConfigurationError();
  };
  const response = await request(
    `/api/v1/collections/${collection.id}/memojis`,
    'POST',
    {},
    cookie,
    missingConfig,
  );
  assert.equal(response.status, 503);
  const error = (await response.json()).error;
  assert.equal(error.code, 'jev_not_configured');
  assert.match(error.message, /TYPESAFE_API_KEY/);
  const attempts = await data(
    await request(
      `/api/v1/collections/${collection.id}/memojis`,
      'GET',
      undefined,
      cookie,
    ),
  );
  assert.equal(attempts[0].status, 'failed');
  assert.equal(attempts[0].version, 0);
  assert.equal(attempts[0].imageUrl, null);
});

test('workspace bootstrap rejects cross-site requests and HTTPS cookies are secure', async () => {
  const crossSite = await handleRequest(
    new Request(`${origin}/api/workspace`, {
      headers: { 'Sec-Fetch-Site': 'cross-site' },
    }),
  );
  assert.equal(crossSite.status, 403);
  assert.equal(crossSite.headers.get('set-cookie'), null);
  const secure = await handleRequest(
    new Request('https://example.test/api/workspace'),
  );
  assert.match(secure.headers.get('set-cookie')!, /; Secure/);
  assert.match(secure.headers.get('set-cookie')!, /HttpOnly; SameSite=Lax/);
});

test('API rate limits are enforced with Retry-After and remain independent by workspace', async () => {
  const cookie = await workspace();
  for (let index = 0; index < 119; index++)
    assert.equal(
      (await request('/api/v1/ping', 'GET', undefined, cookie)).status,
      200,
    );
  const limited = await request('/api/v1/ping', 'GET', undefined, cookie);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '60');
  assert.equal(
    (await request('/api/v1/ping', 'GET', undefined, cookieB)).status,
    200,
  );
});

test('interrupted generation records become retryable after their lease expires', async () => {
  const { run, acquireGeneration, releaseGeneration } =
    await import('../src/lib/server/store');
  const cookie = await workspace();
  const database = await data(
    await request('/api/v1/databases', 'POST', { name: 'Interrupted' }, cookie),
  );
  const collection = await data(
    await request(
      `/api/v1/databases/${database.id}/collections`,
      'POST',
      { name: 'Test' },
      cookie,
    ),
  );
  const workspaceId = String(
    get('SELECT workspace_id FROM databases WHERE id=?', database.id)!
      .workspace_id,
  );
  const id = 'interrupted-record';
  run(
    'INSERT INTO memojis(id,collection_id,name,features,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',
    id,
    collection.id,
    'Interrupted',
    '{}',
    'generating',
    new Date().toISOString(),
    new Date().toISOString(),
  );
  assert.equal(acquireGeneration(workspaceId), true);
  const active = await data(
    await request(`/api/v1/memojis/${id}`, 'GET', undefined, cookie),
  );
  assert.equal(active.status, 'generating');
  releaseGeneration(workspaceId);
  const recovered = await data(
    await request(`/api/v1/memojis/${id}`, 'GET', undefined, cookie),
  );
  assert.equal(recovered.status, 'failed');
  assert.match(recovered.error, /interrupted/);
});

test('browser origin uses the request Host when Next rewrites the internal URL', async () => {
  const internal = 'http://localhost:3018';
  const external = 'http://127.0.0.1:3018';
  const bootstrap = await handleRequest(
    new Request(`${internal}/api/workspace`, {
      headers: { Host: '127.0.0.1:3018', Origin: external },
    }),
  );
  assert.equal(bootstrap.status, 200);
  const cookie = bootstrap.headers.get('set-cookie')!.split(';')[0];
  const mutate = (requestOrigin: string) =>
    handleRequest(
      new Request(`${internal}/api/v1/databases`, {
        method: 'POST',
        headers: {
          Host: '127.0.0.1:3018',
          Origin: requestOrigin,
          Cookie: cookie,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Host regression' }),
      }),
    );
  assert.equal((await mutate(external)).status, 201);
  assert.equal((await mutate(internal)).status, 403);
  assert.equal((await mutate('https://elsewhere.test')).status, 403);
});

test('HTTPS proxy protocol sets secure cookies and enforces the external origin', async () => {
  const internal = 'http://localhost:3018';
  const headers = {
    Host: 'memojix.example',
    'X-Forwarded-Proto': 'https',
    Origin: 'https://memojix.example',
  };
  const bootstrap = await handleRequest(
    new Request(`${internal}/api/workspace`, { headers }),
  );
  assert.equal(bootstrap.status, 200);
  assert.match(bootstrap.headers.get('set-cookie')!, /; Secure/);
  const cookie = bootstrap.headers.get('set-cookie')!.split(';')[0];
  const response = await handleRequest(
    new Request(`${internal}/api/v1/databases`, {
      method: 'POST',
      headers: {
        ...headers,
        Cookie: cookie,
        'Content-Type': 'application/json',
      },
      body: '{"name":"Proxy"}',
    }),
  );
  assert.equal(response.status, 201);
  const mismatched = await handleRequest(
    new Request(`${internal}/api/workspace`, {
      headers: { ...headers, Origin: 'http://memojix.example' },
    }),
  );
  assert.equal(mismatched.status, 403);
});

test('MEMOJIX_ORIGIN overrides proxy headers and rejects foreign browser origins', async () => {
  const previous = process.env.MEMOJIX_ORIGIN;
  process.env.MEMOJIX_ORIGIN = 'https://canonical.example';
  try {
    const bootstrap = await handleRequest(
      new Request('http://localhost:3018/api/workspace', {
        headers: {
          Host: 'internal-service:3018',
          Origin: 'https://canonical.example',
        },
      }),
    );
    assert.equal(bootstrap.status, 200);
    assert.match(bootstrap.headers.get('set-cookie')!, /; Secure/);
    const rejected = await handleRequest(
      new Request('http://localhost:3018/api/workspace', {
        headers: {
          Host: 'attacker.example',
          Origin: 'https://attacker.example',
          'X-Forwarded-Proto': 'https',
        },
      }),
    );
    assert.equal(rejected.status, 403);
  } finally {
    if (previous === undefined) delete process.env.MEMOJIX_ORIGIN;
    else process.env.MEMOJIX_ORIGIN = previous;
  }
});
