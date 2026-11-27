<p align="center">
  <img src="docs/banner.svg" alt="memojix. A memoji API with a workspace to manage it." width="100%" />
</p>

<p align="center">
  <a href="https://github.com/VirajShah21/memojix/actions/workflows/ci.yml"><img src="https://github.com/VirajShah21/memojix/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-7956CD" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/Node.js-24%2B-397C60" alt="Node.js 24 or newer" />
  <img src="https://img.shields.io/badge/Next.js-16-302348" alt="Next.js 16" />
</p>

# Memojix

Memojix is a self-hosted API for generating and organizing memoji-style avatars.
OpenAI generates the images. Jev fills in missing characteristics based on the
features you provide. A Next.js management UI lets you configure your OpenAI key,
create scoped API keys, and browse your databases, collections, and memojis.

You can use the UI without creating an account. Each browser gets its own guest
workspace, backed by persistent server-side storage.

## What it includes

- **An API for software.** Generate, retrieve, and regenerate avatars with JSON requests.
- **Optional appearance controls.** Supply as much or as little detail as you need.
- **Scoped API keys.** Grant read or read/write access to a database, a collection, or the whole workspace.
- **A management UI.** Browse resources, preview images, and manage credentials without a login.
- **Private image storage.** PNG downloads require an authorized API key or workspace session.
- **Persistent data.** SQLite stores workspace data; images live in a private directory on disk.

## Run locally

Requires **Node.js 24 or newer**, an OpenAI API key with image generation access,
and a [TypeSafe API key](https://console.typesafe.ai/) for Jev.

```bash
git clone https://github.com/VirajShah21/memojix.git
cd memojix
npm ci
cp .env.example .env.local
```

Set `TYPESAFE_API_KEY` in `.env.local`, then start the app:

```bash
npm run dev
```

Open [localhost:3000](http://localhost:3000). In **Settings**, save your OpenAI API
key. Create a database, add a collection, and generate a memoji. In **API keys**,
create a key for your software. Copy it immediately; it is shown only once.

> Keep your workspace cookie. Clearing browser data or switching browsers creates
> a new workspace. Save an admin API key if you need continued API access to your
> resources. Memojix does not provide account recovery or cross-device login.

## Make your first API request

All API routes use `/api/v1`. Authenticate with a Memojix key, not your OpenAI key.

```bash
export MEMOJIX_URL=http://localhost:3000
export MEMOJIX_API_KEY=mjx_your_key

curl "$MEMOJIX_URL/api/v1/ping" \
  -H "Authorization: Bearer $MEMOJIX_API_KEY"
```

Create a database using an admin key with write access:

```bash
curl "$MEMOJIX_URL/api/v1/databases" \
  -H "Authorization: Bearer $MEMOJIX_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name":"My app","description":"Avatars for my application"}'
```

Use the returned database ID to create a collection:

```bash
curl "$MEMOJIX_URL/api/v1/databases/DATABASE_ID/collections" \
  -H "Authorization: Bearer $MEMOJIX_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name":"People"}'
```

Generate an avatar using the returned collection ID:

```bash
curl "$MEMOJIX_URL/api/v1/collections/COLLECTION_ID/memojis" \
  -H "Authorization: Bearer $MEMOJIX_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"features":{"name":"Alex","hairColor":"black","shirtColor":"violet"}}'
```

The response includes the memoji ID, requested features, resolved features, status,
and a private image URL. Download the PNG with the same authorization header:

```bash
curl "$MEMOJIX_URL/api/v1/memojis/MEMOJI_ID/image" \
  -H "Authorization: Bearer $MEMOJIX_API_KEY" \
  -o memoji.png
```

Generation is synchronous and can take several minutes. Set an appropriate client
timeout. Memojix disables automatic provider retries to avoid duplicate image
charges. Check a failed request before explicitly retrying it.

## API reference

The [OpenAPI specification](public/openapi.json) includes request and response
schemas. It is also served at `/openapi.json`. The management UI includes a short
API reference with examples.

| Method         | Endpoint                            | Purpose                                                     |
| -------------- | ----------------------------------- | ----------------------------------------------------------- |
| `GET`          | `/api/v1/ping`                      | Validate a key and inspect its scope, resource, and access  |
| `GET`, `POST`  | `/api/v1/databases`                 | List or create databases                                    |
| `GET`, `PATCH` | `/api/v1/databases/:id`             | Read or update a database                                   |
| `GET`, `POST`  | `/api/v1/databases/:id/collections` | List or create collections in a database                    |
| `GET`, `POST`  | `/api/v1/collections`               | List accessible collections or create one with `databaseId` |
| `GET`, `PATCH` | `/api/v1/collections/:id`           | Read or update a collection                                 |
| `GET`, `POST`  | `/api/v1/collections/:id/memojis`   | List memojis or generate one                                |
| `GET`          | `/api/v1/memojis`                   | List accessible memojis                                     |
| `GET`          | `/api/v1/memojis/:id`               | Read a memoji and its resolved features                     |
| `GET`          | `/api/v1/memojis/:id/image`         | Download its PNG                                            |
| `POST`         | `/api/v1/memojis/:id/regenerate`    | Generate a new version with optional feature overrides      |

Success responses use `{ "data": ... }`. Lists return an array in `data`.
Errors use `{ "error": { "code": "...", "message": "..." } }`.

Regeneration accepts the same `{ "features": { ... } }` body as generation and
merges overrides with the original requested features. A successful regeneration
increments the version. If it fails, the previous image remains available.

### Key permissions

A key belongs to one workspace. Its resource scope and access level both apply.

| Scope        | Access to resources                                                        |
| ------------ | -------------------------------------------------------------------------- |
| `admin`      | All databases, collections, and memojis in its workspace                   |
| `database`   | One database and its collections and memojis                               |
| `collection` | One collection and its memojis; its parent database is visible for context |

`read` allows retrieval. `write` includes read access and allows mutations within
the key's scope. Creating databases requires an admin key with write access.
Creating collections requires admin or database write access. API key and OpenAI
credential management happen in the browser console.

The ping response returns `scope`, `resource` (the database or collection, or
`null` for admin), and `access`. Invalid or revoked keys return `401`.

### Appearance options

Every field is optional. Use ordinary descriptions such as `black`, `short and
curly`, or `round glasses`. The API accepts these fields inside `features`:

| Feature                         | JSON fields                                     |
| ------------------------------- | ----------------------------------------------- |
| Identity and overall appearance | `name`, `ageRange`, `genderPresentation`        |
| Skin                            | `skinTone`                                      |
| Hair                            | `hairColor`, `hairStyle`, `facialHair`          |
| Eyes                            | `eyeColor`, `eyeStyle`, `eyeSize`, `eyeMakeup`  |
| Eyebrows                        | `eyebrowColor`, `eyebrowStyle`                  |
| Accessories                     | `eyewear`, `accessories`, `neckwear`            |
| Clothing                        | `shirtColor`                                    |
| Other details                   | `expression`, `background`, `additionalDetails` |

Jev selects omitted visual traits from a defined set of choices using the supplied
features as context. Related choices can depend on earlier decisions; for example,
eyebrow color can follow hair color. Explicit values always take precedence,
including values outside those default choices. The requested features and
resolved features are stored separately so you can inspect what was filled in.

Names provide creative context for fictional avatars. They do not establish a
real person's ethnicity or identity. With little input, the system chooses a
coherent design rather than claiming to reconstruct a real person.

Images are 1024 × 1024 PNGs with a transparent background by default. Set
`background` to a description if you want an opaque background.

### Request limits

Names accept up to 100 characters and descriptions accept 500. Feature fields
accept up to 200 characters, except `additionalDetails`, which accepts 1,000.
JSON bodies are limited to 16 KiB.

Each key or browser session allows 120 requests per minute. Each workspace allows
five generation attempts per minute and one active generation at a time. Rate
limits return `429` with `Retry-After`; concurrent generation returns `409`.

## Configuration

| Variable                 | Purpose                                                                         |
| ------------------------ | ------------------------------------------------------------------------------- |
| `TYPESAFE_API_KEY`       | Server-side Jev credential for completing omitted characteristics               |
| `JEV_MODEL`              | Jev model; defaults to `jev-1.14.0`                                             |
| `OPENAI_IMAGE_MODEL`     | Image model; defaults to `gpt-image-2.6-flare`                                  |
| `MEMOJIX_ORIGIN`         | Browser-facing origin for session checks, such as `https://memojix.example.com` |
| `MEMOJIX_DATA_DIR`       | Persistent storage directory; defaults to `.data` in the project                |
| `MEMOJIX_ENCRYPTION_KEY` | 32-byte encryption key encoded as 64 hexadecimal characters                     |

OpenAI credentials are configured per workspace through the UI. They are encrypted
with AES-256-GCM. Memojix stores only hashes of its own API keys.

If `MEMOJIX_ENCRYPTION_KEY` is unset, Memojix creates a local encryption key in the
data directory. Back up this key with the data. Losing it prevents decryption of
saved OpenAI credentials. For a deployed server, set a stable encryption key:

```bash
openssl rand -hex 32
```

The Jev credential belongs to the server operator. Workspaces share that provider
configuration; each workspace supplies its own OpenAI key. Provider usage is billed
to the respective credentials. Saving a key does not trigger an image generation.

## Production

```bash
npm ci
npm run build
npm start
```

The server binds to `127.0.0.1` by default. Put it behind an HTTPS reverse proxy for
remote access, or choose an explicit interface with `npx next start --hostname 0.0.0.0`.
Set `MEMOJIX_ORIGIN` to the browser-facing HTTPS origin. Configure the proxy to
preserve the `Host` header, set `X-Forwarded-Proto` correctly, and allow long
image-generation requests. Without `MEMOJIX_ORIGIN`, Memojix derives the origin
from these headers. Use one trusted origin for the application.

Use **one Node.js instance with a persistent writable volume** for
`MEMOJIX_DATA_DIR`. Back up the complete directory, including the SQLite database,
images, and local encryption key. Take consistent SQLite backups or stop the
server before copying its database files.

This storage setup is intended for a single server. Ephemeral serverless
filesystems and horizontally scaled instances require a shared database and object
storage implementation first. Guest workspaces are separate, but this app has no
account system, usage billing, or operator abuse dashboard. If you expose it
publicly, apply request and workspace-creation limits at your reverse proxy as
well as the application's per-workspace limits.

## Development

```bash
npm run typecheck
npm test
npm run build
```

`npm run check` runs all three. Tests mock provider responses and do not spend
OpenAI or Jev credits. CI runs the same checks on Node.js 24.

The application uses the Next.js App Router, TypeScript, SQLite through
`node:sqlite`, and the OpenAI Node SDK. The browser console and public API share
the same authorization and storage logic.

| Path                  | Contents                                              |
| --------------------- | ----------------------------------------------------- |
| `src/app`             | Management UI and route handlers                      |
| `src/components`      | UI components                                         |
| `src/lib/types.ts`    | Shared resource and feature types                     |
| `src/lib/server`      | Persistence, authorization, and provider integrations |
| `public/openapi.json` | API contract                                          |
| `tests`               | Provider and API behavior tests                       |

Provider references: [OpenAI image generation](https://developers.openai.com/api/docs/guides/image-generation),
[TypeSafe System One API](https://docs.typesafe.ai/api/system-one), and
[Jev choice questions](https://docs.typesafe.ai/primitives/choice).

## License

[MIT](LICENSE). Memojix creates original memoji-style artwork and is not affiliated
with Apple.
