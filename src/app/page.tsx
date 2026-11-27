'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';
import {
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Database as DatabaseIcon,
  Download,
  ExternalLink,
  Folder,
  KeyRound,
  Layers3,
  LoaderCircle,
  Menu,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Smile,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Avatar } from '@/components/avatar';
import { Modal } from '@/components/modal';
import {
  featureNames,
  type ApiKey,
  type Collection,
  type Database,
  type Memoji,
  type MemojiFeatures,
  type Scope,
  type WorkspaceState,
} from '@/lib/types';

type Tab = 'databases' | 'keys' | 'docs' | 'settings';
type Dialog =
  | { kind: 'database'; edit?: Database }
  | { kind: 'collection'; edit?: Collection }
  | { kind: 'generate'; memoji?: Memoji }
  | { kind: 'details'; memoji: Memoji }
  | { kind: 'key' }
  | { kind: 'secret'; key: string }
  | { kind: 'revoke'; key: ApiKey }
  | null;
const nav = [
  { id: 'databases', label: 'Databases', icon: DatabaseIcon },
  { id: 'keys', label: 'API keys', icon: KeyRound },
  { id: 'docs', label: 'API reference', icon: Code2 },
  { id: 'settings', label: 'Settings', icon: Settings2 },
] as const;
const featureLabels: Record<string, string> = {
  name: 'Name',
  skinTone: 'Skin tone',
  hairColor: 'Hair color',
  hairStyle: 'Hair style',
  eyeColor: 'Eye color',
  eyeStyle: 'Eye style',
  eyeSize: 'Eye size',
  eyeMakeup: 'Eye makeup',
  eyebrowColor: 'Eyebrow color',
  eyebrowStyle: 'Eyebrow style',
  eyewear: 'Eyewear',
  accessories: 'Accessories',
  neckwear: 'Neckwear',
  shirtColor: 'Shirt color',
  facialHair: 'Facial hair',
  expression: 'Expression',
  ageRange: 'Age range',
  genderPresentation: 'Gender presentation',
  background: 'Background',
  additionalDetails: 'Additional details',
};
const placeholders: Record<string, string> = {
  name: 'e.g. Alex Chen',
  skinTone: 'e.g. warm medium brown',
  hairColor: 'e.g. dark brown',
  hairStyle: 'e.g. short and curly',
  eyeColor: 'e.g. hazel',
  eyeStyle: 'e.g. almond',
  eyeSize: 'e.g. large',
  eyeMakeup: 'e.g. subtle eyeliner',
  eyebrowColor: 'e.g. dark brown',
  eyebrowStyle: 'e.g. full, gently arched',
  eyewear: 'e.g. round glasses',
  accessories: 'e.g. silver earrings',
  neckwear: 'e.g. a linen scarf',
  shirtColor: 'e.g. lavender',
  facialHair: 'e.g. a short beard',
  expression: 'e.g. a warm smile',
  ageRange: 'e.g. adult',
  genderPresentation: 'e.g. androgynous',
  background: 'e.g. transparent',
  additionalDetails: 'Anything else you want to include',
};
async function api<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers:
      body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      result.error?.message || `Request failed (${response.status}).`,
    );
  return result.data;
}
function date(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
function Busy({ label = 'Saving' }: { label?: string }) {
  return (
    <>
      <LoaderCircle size={16} className="spin" />
      {label}…
    </>
  );
}

export default function Home() {
  const [state, setState] = useState<WorkspaceState | null>(null);
  const [tab, setTab] = useState<Tab>('databases');
  const [databaseId, setDatabaseId] = useState<string | null>(null);
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<Scope>('admin');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openaiKey, setOpenaiKey] = useState('');
  const refresh = useCallback(async () => {
    const data = await api<WorkspaceState>('/api/workspace');
    setState(data);
    return data;
  }, []);
  useEffect(() => {
    refresh().catch((e: Error) => setError(e.message));
  }, [refresh]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  const database = state?.databases.find((item) => item.id === databaseId);
  const collection = state?.collections.find(
    (item) => item.id === collectionId,
  );
  const collections = useMemo(
    () =>
      state?.collections.filter((item) => item.databaseId === databaseId) || [],
    [state, databaseId],
  );
  const memojis = useMemo(
    () =>
      state?.memojis.filter((item) => item.collectionId === collectionId) || [],
    [state, collectionId],
  );
  const selectTab = (next: Tab) => {
    setTab(next);
    setSearch('');
    setMobileOpen(false);
  };
  const goDatabase = (id: string | null) => {
    setDatabaseId(id);
    setCollectionId(null);
    setSearch('');
    selectTab('databases');
  };
  const openDialog = (value: Dialog) => {
    setError('');
    setScope('admin');
    setDialog(value);
  };
  async function action(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Something went wrong. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice('Copied to clipboard.');
    } catch {
      setError(
        'Clipboard access is unavailable. Select and copy the text instead.',
      );
    }
  }
  async function saveEntity(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const current = dialog;
    if (current?.kind !== 'database' && current?.kind !== 'collection') return;
    await action(async () => {
      const payload = {
        name: String(form.get('name')),
        description: String(form.get('description')),
      };
      const entity = await api<Database | Collection>(
        current.kind === 'database'
          ? `/api/v1/databases${current.edit ? `/${current.edit.id}` : ''}`
          : current.edit
            ? `/api/v1/collections/${current.edit.id}`
            : `/api/v1/databases/${databaseId}/collections`,
        current.edit ? 'PATCH' : 'POST',
        payload,
      );
      await refresh();
      setDialog(null);
      setNotice(
        current.edit
          ? 'Changes saved.'
          : `${current.kind === 'database' ? 'Database' : 'Collection'} created.`,
      );
      if (current.kind === 'database' && !current.edit) goDatabase(entity.id);
      if (current.kind === 'collection' && !current.edit)
        setCollectionId(entity.id);
    });
  }
  async function createKey(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    await action(async () => {
      const created = await api<ApiKey & { key: string }>(
        '/api/workspace/keys',
        'POST',
        {
          name: String(form.get('name')),
          scope,
          resourceId: scope === 'admin' ? null : String(form.get('resourceId')),
          access: String(form.get('access')),
        },
      );
      await refresh();
      setDialog({ kind: 'secret', key: created.key });
    });
  }
  async function generate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const features: MemojiFeatures = {};
    for (const name of featureNames) {
      const value = String(form.get(name) || '').trim();
      if (value) features[name] = value;
    }
    const current = dialog;
    if (current?.kind !== 'generate') return;
    setGenerating(true);
    await action(async () => {
      await api<Memoji>(
        current.memoji
          ? `/api/v1/memojis/${current.memoji.id}/regenerate`
          : `/api/v1/collections/${collectionId}/memojis`,
        'POST',
        { features },
      );
      await refresh();
      setDialog(null);
      setNotice(current.memoji ? 'Memoji regenerated.' : 'Memoji generated.');
    });
    await refresh().catch(() => {});
    setGenerating(false);
  }
  async function saveSettings(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await action(async () => {
      await api('/api/workspace', 'PATCH', { openaiApiKey: openaiKey });
      setOpenaiKey('');
      await refresh();
      setNotice('OpenAI API key saved.');
    });
  }
  const filtered = <T extends { name: string }>(items: T[]) =>
    items.filter((item) =>
      item.name.toLowerCase().includes(search.toLowerCase()),
    );
  const title =
    tab === 'databases'
      ? collection?.name || database?.name || 'Databases'
      : nav.find((item) => item.id === tab)?.label;
  const subtitle =
    tab === 'databases'
      ? collection
        ? 'Generate memojis and manage the details.'
        : database
          ? 'Organize your memojis into collections.'
          : 'Organize your collections in one place.'
      : tab === 'keys'
        ? 'Give your applications the access they need.'
        : tab === 'settings'
          ? 'Manage the OpenAI connection for this workspace.'
          : 'Everything you need to use the memojix API.';
  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      {mobileOpen && (
        <button
          className="mobile-scrim"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
        <a className="brand" href="/" aria-label="memojix home">
          <span className="brand-mark">
            <Smile size={25} strokeWidth={2} />
          </span>
          memojix<span className="brand-dot">.</span>
        </a>
        <div className="workspace-label">
          <span className="workspace-avatar">M</span>
          <span>
            <strong>My workspace</strong>
            <small>Guest workspace</small>
          </span>
          <ChevronDown size={15} />
        </div>
        <nav aria-label="Main navigation">
          {nav.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-item ${tab === id ? 'nav-active' : ''}`}
              onClick={() => selectTab(id)}
              aria-current={tab === id ? 'page' : undefined}
            >
              <Icon size={19} />
              <span>{label}</span>
              {id === 'databases' && state && (
                <span className="nav-count">{state.databases.length}</span>
              )}
            </button>
          ))}
        </nav>
        {state && state.databases.length > 0 && (
          <div className="sidebar-databases">
            <div className="sidebar-section-title">
              Your databases
              <button
                className="icon-button"
                aria-label="Create database"
                onClick={() => openDialog({ kind: 'database' })}
              >
                <Plus size={15} />
              </button>
            </div>
            {state.databases.map((item) => (
              <button
                key={item.id}
                onClick={() => goDatabase(item.id)}
                className={`database-nav ${tab === 'databases' && databaseId === item.id ? 'selected' : ''}`}
              >
                <span className="little-square" />
                {item.name}
              </button>
            ))}
          </div>
        )}
        <div className="sidebar-bottom">
          <div className="guest-note">
            <ShieldCheck size={19} />
            <div>
              <strong>No account needed</strong>
              <p>This browser holds the access to your workspace.</p>
            </div>
          </div>
          <a
            className="sidebar-link"
            href="https://github.com/VirajShah21/memojix"
            target="_blank"
            rel="noreferrer"
          >
            <Code2 size={16} />
            View on GitHub
            <ExternalLink size={13} />
          </a>
          <div className="sidebar-footer">
            <span>memojix</span>
            <span>v0.1.0</span>
          </div>
        </div>
      </aside>
      <div className="main-wrap">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-menu"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={22} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>{nav.find((item) => item.id === tab)?.label}</strong>
          </div>
          <button
            className={`connection-status ${state?.settings.hasOpenAIKey ? 'connected' : ''}`}
            onClick={() => selectTab('settings')}
          >
            <span className="status-dot" />
            {state?.settings.hasOpenAIKey
              ? 'OpenAI connected'
              : 'Connect OpenAI'}
          </button>
        </header>
        <main id="main-content">
          {(notice || (error && !dialog)) && (
            <div
              className={`message ${error && !dialog ? 'message-error' : 'message-success'}`}
              role={error && !dialog ? 'alert' : 'status'}
            >
              {error && !dialog ? (
                <span>{error}</span>
              ) : (
                <>
                  <CheckCircle2 size={17} />
                  <span>{notice}</span>
                </>
              )}
              <button
                className="icon-button"
                aria-label="Dismiss message"
                onClick={() => {
                  setNotice('');
                  setError('');
                }}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {!state ? (
            <div className="page-loading">
              {error ? (
                <>
                  <p>We couldn’t open this workspace.</p>
                  <button
                    className="button primary"
                    onClick={() =>
                      refresh().catch((e: Error) => setError(e.message))
                    }
                  >
                    Try again
                  </button>
                </>
              ) : (
                <>
                  <LoaderCircle className="spin" size={24} />
                  <p>Opening your workspace…</p>
                </>
              )}
            </div>
          ) : (
            <>
              {tab === 'databases' && database && (
                <div className="breadcrumbs">
                  <button onClick={() => goDatabase(null)}>Databases</button>
                  <ChevronRight size={13} />
                  {collection ? (
                    <>
                      <button onClick={() => setCollectionId(null)}>
                        {database.name}
                      </button>
                      <ChevronRight size={13} />
                      <span>{collection.name}</span>
                    </>
                  ) : (
                    <span>{database.name}</span>
                  )}
                </div>
              )}
              <div className="page-heading">
                <div>
                  <h1>{title}</h1>
                  <p>{subtitle}</p>
                </div>
                {tab === 'databases' ? (
                  <button
                    className="button primary"
                    onClick={() =>
                      collection
                        ? state.settings.hasOpenAIKey &&
                          state.settings.hasJevKey
                          ? openDialog({ kind: 'generate' })
                          : selectTab('settings')
                        : openDialog({
                            kind: database ? 'collection' : 'database',
                          })
                    }
                    disabled={generating}
                  >
                    <Plus size={17} />
                    {collection
                      ? 'Generate memoji'
                      : database
                        ? 'New collection'
                        : 'New database'}
                  </button>
                ) : tab === 'keys' ? (
                  <button
                    className="button primary"
                    onClick={() => openDialog({ kind: 'key' })}
                  >
                    <Plus size={17} />
                    Create API key
                  </button>
                ) : tab === 'docs' ? (
                  <a
                    className="button secondary"
                    href="/openapi.json"
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Download size={16} />
                    OpenAPI spec
                  </a>
                ) : null}
              </div>
              {generating && (
                <div className="generation-banner" role="status">
                  <LoaderCircle className="spin" size={19} />
                  <div>
                    <strong>Generating your memoji</strong>
                    <span>
                      This can take a few minutes. Keep this page open.
                    </span>
                  </div>
                </div>
              )}
              {tab === 'databases' && (
                <>
                  {!database && (
                    <section className="welcome-panel">
                      <div className="welcome-copy">
                        <span className="small-label">
                          <Sparkles size={15} />
                          OpenAI images. Jev feature completion.
                        </span>
                        <h2>Your memoji workspace</h2>
                        <p>
                          Generate avatars, keep them organized, and bring them
                          into your applications.
                        </p>
                        <button
                          className="button welcome-button"
                          onClick={() =>
                            state.settings.hasOpenAIKey
                              ? openDialog({ kind: 'database' })
                              : selectTab('settings')
                          }
                        >
                          {state.settings.hasOpenAIKey ? (
                            <>
                              <Plus size={16} />
                              Create a database
                            </>
                          ) : (
                            <>
                              <KeyRound size={16} />
                              Add your OpenAI key
                            </>
                          )}
                        </button>
                        <span className="welcome-footnote">
                          Your key. Your collections. No sign-up.
                        </span>
                      </div>
                      <div
                        className="avatar-showcase"
                        aria-label="Example avatar illustrations"
                      >
                        <div className="avatar-orbit orbit-one" />
                        <div className="avatar-orbit orbit-two" />
                        <div className="sample-avatar sample-one">
                          <Avatar variant={1} />
                        </div>
                        <div className="sample-avatar sample-two">
                          <Avatar variant={0} />
                        </div>
                        <div className="sample-avatar sample-three">
                          <Avatar variant={2} />
                        </div>
                        <span className="example-caption">
                          Example illustrations
                        </span>
                      </div>
                    </section>
                  )}
                  <div className="resource-toolbar">
                    <div className="resource-count">
                      {collection
                        ? 'Memojis'
                        : database
                          ? 'Collections'
                          : 'Your databases'}
                      <span>
                        {collection
                          ? memojis.length
                          : database
                            ? collections.length
                            : state.databases.length}
                      </span>
                    </div>
                    <label className="search-box">
                      <Search size={16} />
                      <input
                        aria-label={`Search ${collection ? 'memojis' : database ? 'collections' : 'databases'}`}
                        placeholder={`Search ${collection ? 'memojis' : database ? 'collections' : 'databases'}…`}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                      {search && (
                        <button
                          className="icon-button"
                          onClick={() => setSearch('')}
                          aria-label="Clear search"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </label>
                  </div>
                  {collection ? (
                    filtered(memojis).length ? (
                      <div className="memoji-grid">
                        {filtered(memojis).map((item) => (
                          <button
                            className="memoji-card"
                            key={item.id}
                            onClick={() =>
                              openDialog({ kind: 'details', memoji: item })
                            }
                          >
                            <div className="memoji-image">
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.name || 'Generated memoji'}
                                />
                              ) : item.status === 'generating' ? (
                                <LoaderCircle size={28} className="spin" />
                              ) : (
                                <Smile size={48} strokeWidth={1} />
                              )}
                              <span className={`status-pill ${item.status}`}>
                                {item.status}
                              </span>
                            </div>
                            <div className="memoji-card-copy">
                              <strong>{item.name || 'Untitled memoji'}</strong>
                              <span>
                                Version {item.version}
                                <span>{date(item.updatedAt)}</span>
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <Empty
                        icon="memoji"
                        title={
                          search
                            ? 'No matching memojis'
                            : 'Create your first memoji'
                        }
                        description={
                          search
                            ? 'Try another name.'
                            : 'Choose a few details, or leave them open for Jev to fill in.'
                        }
                        button={
                          search
                            ? undefined
                            : state.settings.hasOpenAIKey &&
                                state.settings.hasJevKey
                              ? 'Generate memoji'
                              : 'Configure generation'
                        }
                        onClick={() =>
                          state.settings.hasOpenAIKey &&
                          state.settings.hasJevKey
                            ? openDialog({ kind: 'generate' })
                            : selectTab('settings')
                        }
                      />
                    )
                  ) : database ? (
                    filtered(collections).length ? (
                      <div className="resource-grid">
                        {filtered(collections).map((item, i) => (
                          <div className="resource-card" key={item.id}>
                            <button
                              className="resource-card-main"
                              onClick={() => {
                                setCollectionId(item.id);
                                setSearch('');
                              }}
                            >
                              <span className={`resource-icon tone-${i % 3}`}>
                                <Folder size={24} strokeWidth={1.6} />
                              </span>
                              <h3>{item.name}</h3>
                              <p>{item.description || 'No description'}</p>
                              <div className="resource-meta">
                                <span>
                                  <Smile size={14} />
                                  {
                                    state.memojis.filter(
                                      (memoji) =>
                                        memoji.collectionId === item.id,
                                    ).length
                                  }{' '}
                                  memojis
                                </span>
                                <ChevronRight size={17} />
                              </div>
                            </button>
                            <button
                              className="card-edit icon-button"
                              onClick={() =>
                                openDialog({ kind: 'collection', edit: item })
                              }
                              aria-label={`Edit ${item.name}`}
                            >
                              <Pencil size={15} />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <Empty
                        icon="collection"
                        title={
                          search
                            ? 'No matching collections'
                            : 'Add your first collection'
                        }
                        description={
                          search
                            ? 'Try another name.'
                            : 'Keep a team, a project, or a set of characters together.'
                        }
                        button={search ? undefined : 'New collection'}
                        onClick={() => openDialog({ kind: 'collection' })}
                      />
                    )
                  ) : filtered(state.databases).length ? (
                    <div className="resource-grid">
                      {filtered(state.databases).map((item, i) => (
                        <div className="resource-card" key={item.id}>
                          <button
                            className="resource-card-main"
                            onClick={() => goDatabase(item.id)}
                          >
                            <span className={`resource-icon tone-${i % 3}`}>
                              <DatabaseIcon size={24} strokeWidth={1.6} />
                            </span>
                            <h3>{item.name}</h3>
                            <p>{item.description || 'No description'}</p>
                            <div className="resource-meta">
                              <span>
                                <Layers3 size={14} />
                                {
                                  state.collections.filter(
                                    (col) => col.databaseId === item.id,
                                  ).length
                                }{' '}
                                collections
                              </span>
                              <ChevronRight size={17} />
                            </div>
                          </button>
                          <button
                            className="card-edit icon-button"
                            onClick={() =>
                              openDialog({ kind: 'database', edit: item })
                            }
                            aria-label={`Edit ${item.name}`}
                          >
                            <Pencil size={15} />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <Empty
                      icon="database"
                      title={
                        search
                          ? 'No matching databases'
                          : 'Start with a database'
                      }
                      description={
                        search
                          ? 'Try another name.'
                          : 'A database holds your collections. Create one to start organizing your memojis.'
                      }
                      button={search ? undefined : 'Create database'}
                      onClick={() => openDialog({ kind: 'database' })}
                    />
                  )}
                  <div className="bottom-help">
                    <Code2 size={17} />
                    <span>
                      Building an integration? All of this works through the
                      API, too.
                    </span>
                    <button onClick={() => selectTab('docs')}>
                      Read the API reference
                      <ArrowUpRight size={15} />
                    </button>
                  </div>
                </>
              )}
              {tab === 'keys' && (
                <>
                  <div className="info-strip">
                    <ShieldCheck size={20} />
                    <p>
                      Keys can access your whole workspace, a database, or a
                      single collection. Give each integration only the access
                      it needs.
                    </p>
                  </div>
                  {state.keys.length ? (
                    <div className="table-scroll">
                      <table className="key-table">
                        <thead>
                          <tr>
                            <th>Name</th>
                            <th>Scope / resource</th>
                            <th>Access</th>
                            <th>Last used</th>
                            <th>
                              <span className="sr-only">Actions</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {state.keys.map((key) => (
                            <tr key={key.id}>
                              <td>
                                <strong>{key.name}</strong>
                                <code>{key.prefix}••••••••</code>
                              </td>
                              <td>
                                <span className="scope-label">{key.scope}</span>
                                <small>
                                  {key.scope === 'admin'
                                    ? 'Entire workspace'
                                    : state.databases.find(
                                        (item) => item.id === key.resourceId,
                                      )?.name ||
                                      state.collections.find(
                                        (item) => item.id === key.resourceId,
                                      )?.name ||
                                      key.resourceId}
                                </small>
                              </td>
                              <td>
                                <span className={`access-pill ${key.access}`}>
                                  {key.access === 'write'
                                    ? 'Read & write'
                                    : 'Read only'}
                                </span>
                              </td>
                              <td>
                                {key.lastUsedAt
                                  ? date(key.lastUsedAt)
                                  : 'Never'}
                              </td>
                              <td>
                                <button
                                  className="icon-button danger-icon"
                                  aria-label={`Revoke ${key.name}`}
                                  onClick={() =>
                                    openDialog({ kind: 'revoke', key })
                                  }
                                >
                                  <Trash2 size={17} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <Empty
                      icon="key"
                      title="Create an API key"
                      description="Connect an application to this workspace. The full key is shown only once."
                      button="Create API key"
                      onClick={() => openDialog({ kind: 'key' })}
                    />
                  )}
                </>
              )}
              {tab === 'settings' && (
                <div className="settings-stack">
                  <section className="settings-panel">
                    <div className="settings-panel-title">
                      <span className="resource-icon tone-1">
                        <KeyRound size={23} />
                      </span>
                      <div>
                        <h2>OpenAI connection</h2>
                        <p>Use your own OpenAI API key for generation.</p>
                      </div>
                      {state.settings.hasOpenAIKey && (
                        <span className="connected-label">
                          <CheckCircle2 size={15} />
                          Connected
                        </span>
                      )}
                    </div>
                    <form onSubmit={saveSettings}>
                      <label htmlFor="openai-key">OpenAI API key</label>
                      {state.settings.keyHint && (
                        <p className="field-hint">
                          Saved key: <code>{state.settings.keyHint}</code>
                        </p>
                      )}
                      <input
                        id="openai-key"
                        type="password"
                        placeholder="sk-…"
                        value={openaiKey}
                        onChange={(e) => setOpenaiKey(e.target.value)}
                        required
                        minLength={10}
                        autoComplete="off"
                        spellCheck={false}
                      />
                      <p className="field-hint">
                        Stored encrypted on the server. OpenAI bills generation
                        to your account.
                      </p>
                      <div className="form-buttons">
                        {state.settings.hasOpenAIKey && (
                          <button
                            className="button text-danger"
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              action(async () => {
                                await api('/api/workspace', 'PATCH', {
                                  openaiApiKey: null,
                                });
                                await refresh();
                                setNotice('OpenAI API key removed.');
                              })
                            }
                          >
                            Remove key
                          </button>
                        )}
                        <button
                          className="button primary"
                          type="submit"
                          disabled={busy || !openaiKey.trim()}
                        >
                          {busy ? <Busy /> : 'Save key'}
                        </button>
                      </div>
                    </form>
                    <a
                      className="inline-link"
                      href="https://platform.openai.com/api-keys"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Get an OpenAI API key
                      <ExternalLink size={14} />
                    </a>
                  </section>
                  <section className="settings-panel">
                    <div className="setup-item">
                      <Sparkles size={24} />
                      <div>
                        <h2>Jev feature completion</h2>
                        <p>Jev fills in avatar details you leave blank.</p>
                        {state.settings.hasJevKey ? (
                          <p className="connected-label">
                            <CheckCircle2 size={15} />
                            Configured on this server
                          </p>
                        ) : (
                          <p className="setup-warning">
                            Set <code>TYPESAFE_API_KEY</code> in{' '}
                            <code>.env.local</code> and restart the server.
                          </p>
                        )}
                      </div>
                    </div>
                  </section>
                  <section className="settings-panel workspace-info">
                    <div>
                      <h2>Guest workspace</h2>
                      <p>
                        No account is needed. A secure cookie in this browser
                        gives you access to your workspace.
                      </p>
                      <p>
                        Clearing this browser’s cookies removes dashboard
                        access. Keep an admin API key somewhere safe if you want
                        to continue accessing your data through the API.
                      </p>
                    </div>
                    <ShieldCheck size={32} strokeWidth={1.4} />
                  </section>
                </div>
              )}
              {tab === 'docs' && (
                <ApiDocs
                  collectionId={collectionId || state.collections[0]?.id}
                  onCopy={copy}
                />
              )}
            </>
          )}
        </main>
        <footer className="page-footer">
          <span>Memoji generation with OpenAI and Jev</span>
        </footer>
      </div>
      {dialog && (
        <Modal
          key={dialog.kind + ('edit' in dialog ? dialog.edit?.id || '' : '')}
          title={
            dialog.kind === 'database'
              ? `${dialog.edit ? 'Edit' : 'New'} database`
              : dialog.kind === 'collection'
                ? `${dialog.edit ? 'Edit' : 'New'} collection`
                : dialog.kind === 'generate'
                  ? dialog.memoji
                    ? 'Regenerate memoji'
                    : 'Generate a memoji'
                  : dialog.kind === 'details'
                    ? dialog.memoji.name || 'Memoji details'
                    : dialog.kind === 'key'
                      ? 'Create API key'
                      : dialog.kind === 'secret'
                        ? 'Your API key is ready'
                        : 'Revoke API key'
          }
          description={
            dialog.kind === 'generate'
              ? 'Every field is optional. Provided details stay in place; Jev fills in the rest.'
              : dialog.kind === 'secret'
                ? 'Copy this key now. It won’t be shown again.'
                : undefined
          }
          wide={dialog.kind === 'generate' || dialog.kind === 'details'}
          onClose={() => setDialog(null)}
        >
          {error && (
            <div role="alert" className="form-error">
              {error}
            </div>
          )}
          {(dialog.kind === 'database' || dialog.kind === 'collection') && (
            <form onSubmit={saveEntity}>
              <label htmlFor="entity-name">Name</label>
              <input
                id="entity-name"
                name="name"
                required
                maxLength={100}
                placeholder={
                  dialog.kind === 'database'
                    ? 'e.g. My application'
                    : 'e.g. Team avatars'
                }
                defaultValue={dialog.edit?.name}
              />
              <label htmlFor="entity-description">
                Description <span className="optional">optional</span>
              </label>
              <textarea
                id="entity-description"
                name="description"
                maxLength={500}
                placeholder="What will you keep here?"
                rows={3}
                defaultValue={dialog.edit?.description}
              />
              <div className="form-buttons">
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => setDialog(null)}
                >
                  Cancel
                </button>
                <button
                  className="button primary"
                  type="submit"
                  disabled={busy}
                >
                  {busy ? (
                    <Busy />
                  ) : dialog.edit ? (
                    'Save changes'
                  ) : (
                    `Create ${dialog.kind}`
                  )}
                </button>
              </div>
            </form>
          )}
          {dialog.kind === 'key' && (
            <form onSubmit={createKey}>
              <label htmlFor="key-name">Key name</label>
              <input
                id="key-name"
                name="name"
                placeholder="e.g. Development app"
                required
                maxLength={100}
              />
              <div className="form-grid">
                <div>
                  <label htmlFor="key-scope">Scope</label>
                  <select
                    id="key-scope"
                    value={scope}
                    onChange={(e) => setScope(e.target.value as Scope)}
                  >
                    <option value="admin">Admin · entire workspace</option>
                    <option value="database">Database</option>
                    <option value="collection">Collection</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="key-access">Access</label>
                  <select id="key-access" name="access" defaultValue="read">
                    <option value="read">Read only</option>
                    <option value="write">Read & write</option>
                  </select>
                </div>
              </div>
              {scope !== 'admin' && (
                <>
                  <label htmlFor="key-resource">
                    {scope === 'database' ? 'Database' : 'Collection'}
                  </label>
                  <select id="key-resource" name="resourceId" required>
                    <option value="">Choose a {scope}</option>
                    {(scope === 'database'
                      ? state?.databases
                      : state?.collections
                    )?.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                        {'databaseId' in item
                          ? ` (${state?.databases.find((db) => db.id === item.databaseId)?.name})`
                          : ''}
                      </option>
                    ))}
                  </select>
                  {!(scope === 'database'
                    ? state?.databases.length
                    : state?.collections.length) && (
                    <p className="field-hint">
                      Create a {scope} first to use this scope.
                    </p>
                  )}
                </>
              )}
              <p className="field-hint">
                Read & write admin keys can manage other API keys and your
                OpenAI connection.
              </p>
              <div className="form-buttons">
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => setDialog(null)}
                >
                  Cancel
                </button>
                <button
                  className="button primary"
                  type="submit"
                  disabled={busy}
                >
                  {busy ? <Busy label="Creating" /> : 'Create key'}
                </button>
              </div>
            </form>
          )}
          {dialog.kind === 'secret' && (
            <>
              <div className="secret-box">
                <code>{dialog.key}</code>
                <button
                  className="button secondary"
                  onClick={() => copy(dialog.key)}
                >
                  <Copy size={16} />
                  Copy key
                </button>
              </div>
              <div className="info-strip compact">
                <KeyRound size={18} />
                <p>
                  Keep it private. Anyone with this key can access the resources
                  you selected.
                </p>
              </div>
              <div className="form-buttons">
                <button
                  className="button primary"
                  onClick={() => setDialog(null)}
                >
                  Done
                </button>
              </div>
            </>
          )}
          {dialog.kind === 'revoke' && (
            <>
              <p>
                Revoke <strong>{dialog.key.name}</strong>? Applications using
                this key will lose access immediately.
              </p>
              <div className="form-buttons">
                <button
                  className="button secondary"
                  onClick={() => setDialog(null)}
                >
                  Cancel
                </button>
                <button
                  className="button danger"
                  disabled={busy}
                  onClick={() =>
                    action(async () => {
                      await api(
                        `/api/workspace/keys/${dialog.key.id}`,
                        'DELETE',
                      );
                      await refresh();
                      setDialog(null);
                      setNotice('API key revoked.');
                    })
                  }
                >
                  {busy ? <Busy label="Revoking" /> : 'Revoke key'}
                </button>
              </div>
            </>
          )}
          {dialog.kind === 'generate' && (
            <form onSubmit={generate}>
              <div className="generation-note">
                <Sparkles size={17} />
                <p>
                  Jev fills in the fields you leave blank. OpenAI generates the
                  image. This creates a fictional avatar, not a verified
                  likeness.
                </p>
              </div>
              <div className="feature-fields">
                {featureNames.map((name) => (
                  <div
                    className={name === 'additionalDetails' ? 'full-width' : ''}
                    key={name}
                  >
                    <label htmlFor={`feature-${name}`}>
                      {featureLabels[name]}
                    </label>
                    <input
                      id={`feature-${name}`}
                      name={name}
                      placeholder={placeholders[name]}
                      maxLength={name === 'additionalDetails' ? 1000 : 200}
                      defaultValue={dialog.memoji?.features[name] || ''}
                    />
                  </div>
                ))}
              </div>
              <p className="field-hint">
                Generation uses your saved OpenAI key and may take a few
                minutes. OpenAI usage charges apply.
              </p>
              <div className="form-buttons">
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => setDialog(null)}
                >
                  {busy ? 'Close' : 'Cancel'}
                </button>
                <button
                  className="button primary"
                  type="submit"
                  disabled={busy || generating}
                >
                  {busy ? (
                    <Busy label="Generating" />
                  ) : (
                    <>
                      <Sparkles size={16} />
                      {dialog.memoji ? 'Regenerate memoji' : 'Generate memoji'}
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
          {dialog.kind === 'details' && (
            <>
              <div className="memoji-detail">
                <div className="detail-image">
                  {dialog.memoji.imageUrl ? (
                    <img
                      src={dialog.memoji.imageUrl}
                      alt={dialog.memoji.name || 'Generated memoji'}
                    />
                  ) : (
                    <Smile size={72} strokeWidth={1} />
                  )}
                </div>
                <div className="detail-copy">
                  <span className={`status-pill ${dialog.memoji.status}`}>
                    {dialog.memoji.status}
                  </span>
                  <p className="field-hint">
                    Version {dialog.memoji.version} ·{' '}
                    {date(dialog.memoji.updatedAt)}
                  </p>
                  {dialog.memoji.error && (
                    <p className="form-error">{dialog.memoji.error}</p>
                  )}
                  <dl>
                    {Object.entries(dialog.memoji.resolvedFeatures).map(
                      ([name, value]) => (
                        <div key={name}>
                          <dt>{featureLabels[name] || name}</dt>
                          <dd>{value}</dd>
                        </div>
                      ),
                    )}
                  </dl>
                </div>
              </div>
              <div className="id-line">
                <code>{dialog.memoji.id}</code>
                <button
                  className="icon-button"
                  aria-label="Copy memoji ID"
                  onClick={() => copy(dialog.memoji.id)}
                >
                  <Copy size={15} />
                </button>
              </div>
              <div className="form-buttons">
                {dialog.memoji.imageUrl && (
                  <a
                    className="button secondary"
                    href={dialog.memoji.imageUrl}
                    download={`${dialog.memoji.name || 'memoji'}.png`}
                  >
                    <Download size={16} />
                    Download PNG
                  </a>
                )}
                <button
                  className="button primary"
                  disabled={
                    generating ||
                    !state?.settings.hasOpenAIKey ||
                    !state?.settings.hasJevKey
                  }
                  onClick={() =>
                    setDialog({ kind: 'generate', memoji: dialog.memoji })
                  }
                >
                  <RefreshCw size={16} />
                  Regenerate
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}

function Empty({
  icon,
  title,
  description,
  button,
  onClick,
}: {
  icon: 'database' | 'collection' | 'memoji' | 'key';
  title: string;
  description: string;
  button?: string;
  onClick: () => void;
}) {
  const Icon =
    icon === 'database'
      ? DatabaseIcon
      : icon === 'collection'
        ? Folder
        : icon === 'key'
          ? KeyRound
          : Smile;
  return (
    <div className="empty-state">
      <span className="empty-symbol">
        <Icon size={31} strokeWidth={1.5} />
        <span className="empty-plus">
          <Plus size={11} />
        </span>
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {button && (
        <button className="button secondary" onClick={onClick}>
          <Plus size={16} />
          {button}
        </button>
      )}
    </div>
  );
}
function ApiDocs({
  collectionId,
  onCopy,
}: {
  collectionId?: string | null;
  onCopy: (value: string) => void;
}) {
  const base =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'http://localhost:3000';
  const example = `curl -X POST '${base}/api/v1/collections/${collectionId || 'COLLECTION_ID'}/memojis' \\\n  -H 'Authorization: Bearer YOUR_MEMOJIX_KEY' \\\n  -H 'Content-Type: application/json' \\\n  -d '{"features":{"name":"Alex","hairStyle":"curly","shirtColor":"lavender"}}'`;
  const endpoints = [
    ['GET', '/ping', 'Test a key and inspect its scope, resource, and access.'],
    ['GET', '/databases', 'List accessible databases.'],
    ['POST', '/databases', 'Create a database (admin write).'],
    ['GET / PATCH', '/databases/{id}', 'Read or update a database.'],
    [
      'GET / POST',
      '/databases/{id}/collections',
      'List or create collections.',
    ],
    ['GET / PATCH', '/collections/{id}', 'Read or update a collection.'],
    [
      'GET / POST',
      '/collections/{id}/memojis',
      'List memojis or generate a new one.',
    ],
    ['GET', '/memojis/{id}', 'Read a memoji and its resolved features.'],
    [
      'POST',
      '/memojis/{id}/regenerate',
      'Generate a new version with optional feature overrides.',
    ],
    ['GET', '/memojis/{id}/image', 'Download the authenticated PNG.'],
  ];
  return (
    <div className="docs-layout">
      <section className="docs-intro">
        <div>
          <h2>Start with an API key</h2>
          <p>
            Send your memojix key in the <code>Authorization</code> header. All
            endpoints below use <code>/api/v1</code>.
          </p>
          <p>
            Successful requests return <code>{'{ "data": … }'}</code>. Errors
            return <code>{'{ "error": { "code", "message" } }'}</code> with an
            HTTP error status.
          </p>
        </div>
        <BookOpen size={37} strokeWidth={1.2} />
      </section>
      <section className="code-section">
        <div className="code-heading">
          <span>Generate a memoji</span>
          <button className="code-copy" onClick={() => onCopy(example)}>
            <Copy size={14} />
            Copy
          </button>
        </div>
        <pre>
          <code>{example}</code>
        </pre>
        <p>
          Every feature is optional. Generation returns a saved memoji with an
          image URL. Send the same API key when requesting the image.
        </p>
      </section>
      <section>
        <h2 className="section-title">Endpoints</h2>
        <div className="endpoint-list">
          {endpoints.map(([method, path, description]) => (
            <div className="endpoint" key={path + method}>
              <div>
                <span
                  className={`http-method ${method.includes('POST') ? 'method-post' : ''}`}
                >
                  {method}
                </span>
                <code>{path}</code>
              </div>
              <p>{description}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="docs-two-column">
        <div>
          <h3>Scoped access</h3>
          <p>
            Admin keys can access the workspace. Database keys are limited to
            one database and its collections. Collection keys are limited to one
            collection.
          </p>
          <p>
            Read keys can browse and download. Write keys can also create,
            update, generate, and regenerate within their scope.
          </p>
        </div>
        <div>
          <h3>Custom features</h3>
          <p>
            Set a name, skin tone, hair, eyes, makeup, eyebrows, eyewear,
            accessories, neckwear, shirt color, facial hair, expression, age
            range, gender presentation, background, and additional details.
          </p>
          <p>
            Provided fields are preserved. Jev fills the gaps and returns the
            resolved features.
          </p>
        </div>
      </section>
    </div>
  );
}
