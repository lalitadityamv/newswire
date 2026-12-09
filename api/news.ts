/**
 * GET /api/news?category=tech
 *
 * Pulls stories from several news APIs at once, normalises them into one
 * Article shape, removes duplicates and returns them newest first.
 *
 * Runs as a Vercel serverless function in production and as Vite dev
 * middleware locally (see vite.config.ts). Keeping the API calls on the
 * server hides your keys and avoids browser CORS blocks.
 *
 * Every source has its own cache lifetime so free tier daily limits last:
 * GNews allows ~100 requests a day, NewsData ~200, so those refresh slowly.
 */
import type { Article, Category, NewsResponse, ProviderId, SourceStatus } from '../src/types.ts'

type Fetcher = (category: Category, key: string) => Promise<Article[]>

type Provider = {
  id: ProviderId
  name: string
  /** Environment variable holding the key. Undefined means no key needed. */
  env?: string
  /** Fallback key if the env var is empty (Guardian ships a public "test" key). */
  defaultKey?: string
  /** How long a result stays cached, in seconds. */
  ttl: number
  /** Which categories this source can serve. */
  categories: Category[]
  fetch: Fetcher
}

const TIMEOUT_MS = 8000

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'User-Agent': 'newswire/1.0' },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()) as T
}

const clean = (s?: string | null) =>
  s ? s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() || undefined : undefined

/* -------------------------------------------------------------------------- */
/* Providers                                                                  */
/* -------------------------------------------------------------------------- */

// The Guardian Open Platform: https://open-platform.theguardian.com
const guardianSection: Partial<Record<Category, string>> = {
  world: 'section=world',
  india: 'tag=world/india',
  tech: 'section=technology',
  science: 'section=science',
  business: 'section=business',
  sports: 'section=sport',
}

type GuardianRes = {
  response: {
    results: {
      id: string
      webTitle: string
      webUrl: string
      webPublicationDate: string
      fields?: { thumbnail?: string; trailText?: string }
    }[]
  }
}

const guardian: Fetcher = async (category, key) => {
  const filter = guardianSection[category] ?? ''
  const url =
    `https://content.guardianapis.com/search?api-key=${encodeURIComponent(key)}` +
    `&order-by=newest&page-size=30&show-fields=thumbnail,trailText&${filter}`
  const data = await getJson<GuardianRes>(url)
  return data.response.results.map((r) => ({
    id: `guardian:${r.id}`,
    title: r.webTitle,
    url: r.webUrl,
    summary: clean(r.fields?.trailText),
    image: r.fields?.thumbnail,
    outlet: 'The Guardian',
    provider: 'guardian',
    publishedAt: r.webPublicationDate,
  }))
}

// NewsData.io: https://newsdata.io/documentation
const newsdataQuery: Record<Category, string> = {
  top: 'category=top',
  india: 'country=in',
  world: 'category=world',
  tech: 'category=technology',
  science: 'category=science',
  business: 'category=business',
  sports: 'category=sports',
}

type NewsDataRes = {
  status: string
  results?: {
    article_id: string
    title: string
    link: string
    description?: string | null
    pubDate?: string
    image_url?: string | null
    source_name?: string
    source_id?: string
  }[]
  results_message?: string
}

const newsdata: Fetcher = async (category, key) => {
  const url =
    `https://newsdata.io/api/1/latest?apikey=${encodeURIComponent(key)}` +
    `&language=en&${newsdataQuery[category]}`
  const data = await getJson<NewsDataRes>(url)
  if (data.status !== 'success') throw new Error(data.results_message ?? 'API error')
  return (data.results ?? []).map((r) => ({
    id: `newsdata:${r.article_id}`,
    title: r.title,
    url: r.link,
    summary: clean(r.description),
    image: r.image_url ?? undefined,
    outlet: r.source_name ?? r.source_id ?? 'NewsData',
    provider: 'newsdata',
    // NewsData gives "YYYY-MM-DD HH:MM:SS" in UTC
    publishedAt: r.pubDate ? new Date(r.pubDate.replace(' ', 'T') + 'Z').toISOString() : new Date().toISOString(),
  }))
}

// GNews: https://gnews.io/docs/v4
const gnewsQuery: Record<Category, string> = {
  top: 'category=general',
  india: 'category=general&country=in',
  world: 'category=world',
  tech: 'category=technology',
  science: 'category=science',
  business: 'category=business',
  sports: 'category=sports',
}

type GNewsRes = {
  articles?: {
    title: string
    description?: string
    url: string
    image?: string | null
    publishedAt: string
    source?: { name?: string }
  }[]
  errors?: string[] | Record<string, string>
}

const gnews: Fetcher = async (category, key) => {
  const url =
    `https://gnews.io/api/v4/top-headlines?apikey=${encodeURIComponent(key)}` +
    `&lang=en&max=10&${gnewsQuery[category]}`
  const data = await getJson<GNewsRes>(url)
  if (data.errors) throw new Error(Object.values(data.errors).join(', '))
  return (data.articles ?? []).map((a) => ({
    id: `gnews:${a.url}`,
    title: a.title,
    url: a.url,
    summary: clean(a.description),
    image: a.image ?? undefined,
    outlet: a.source?.name ?? 'GNews',
    provider: 'gnews',
    publishedAt: a.publishedAt,
  }))
}

// Hacker News (official Firebase API, no key): https://github.com/HackerNews/API
type HNItem = { id: number; title?: string; url?: string; time: number; score?: number; type?: string }

const hackernews: Fetcher = async () => {
  const ids = await getJson<number[]>('https://hacker-news.firebaseio.com/v0/topstories.json')
  const items = await Promise.all(
    ids.slice(0, 30).map((id) =>
      getJson<HNItem>(`https://hacker-news.firebaseio.com/v0/item/${id}.json`).catch(() => null),
    ),
  )
  return items
    .filter((i): i is HNItem => !!i && !!i.title && i.type === 'story')
    .map((i) => ({
      id: `hn:${i.id}`,
      title: i.title!,
      url: i.url ?? `https://news.ycombinator.com/item?id=${i.id}`,
      summary: i.score ? `${i.score} points on Hacker News` : undefined,
      outlet: i.url ? new URL(i.url).hostname.replace(/^www\./, '') : 'Hacker News',
      provider: 'hackernews',
      publishedAt: new Date(i.time * 1000).toISOString(),
    }))
}

// Spaceflight News API (no key): https://api.spaceflightnewsapi.net/v4/docs
type SpaceRes = {
  results: {
    id: number
    title: string
    url: string
    image_url?: string
    news_site: string
    summary?: string
    published_at: string
  }[]
}

const spaceflight: Fetcher = async () => {
  const data = await getJson<SpaceRes>('https://api.spaceflightnewsapi.net/v4/articles/?limit=20')
  return data.results.map((r) => ({
    id: `space:${r.id}`,
    title: r.title,
    url: r.url,
    summary: clean(r.summary),
    image: r.image_url,
    outlet: r.news_site,
    provider: 'spaceflight',
    publishedAt: r.published_at,
  }))
}

const ALL: Category[] = ['top', 'india', 'world', 'tech', 'science', 'business', 'sports']

export const PROVIDERS: Provider[] = [
  { id: 'guardian', name: 'The Guardian', env: 'GUARDIAN_API_KEY', defaultKey: 'test', ttl: 60, categories: ALL, fetch: guardian },
  { id: 'newsdata', name: 'NewsData.io', env: 'NEWSDATA_API_KEY', ttl: 600, categories: ALL, fetch: newsdata },
  { id: 'gnews', name: 'GNews', env: 'GNEWS_API_KEY', ttl: 900, categories: ALL, fetch: gnews },
  { id: 'hackernews', name: 'Hacker News', ttl: 60, categories: ['tech'], fetch: hackernews },
  { id: 'spaceflight', name: 'Spaceflight News', ttl: 300, categories: ['science'], fetch: spaceflight },
]

/* -------------------------------------------------------------------------- */
/* Cache + aggregation                                                        */
/* -------------------------------------------------------------------------- */

type Entry = { at: number; articles: Article[]; error?: string; pending?: Promise<void> }
const cache = new Map<string, Entry>()

async function load(p: Provider, category: Category, key: string): Promise<SourceStatus> {
  const k = `${p.id}:${category}`
  let e = cache.get(k)
  const fresh = e && !e.error && Date.now() - e.at < p.ttl * 1000

  if (!fresh) {
    // Share one in-flight request between concurrent callers.
    if (!e?.pending) {
      const pending = p
        .fetch(category, key)
        .then((articles) => {
          cache.set(k, { at: Date.now(), articles })
        })
        .catch((err: unknown) => {
          const prev = cache.get(k)
          cache.set(k, {
            at: Date.now(),
            articles: prev?.articles ?? [],
            error: err instanceof Error ? err.message : String(err),
          })
        })
      cache.set(k, { ...(e ?? { at: 0, articles: [] }), pending })
    }
    await cache.get(k)!.pending
    e = cache.get(k)!
  }

  const entry = e!
  return {
    id: p.id,
    name: p.name,
    state: entry.error ? (entry.articles.length ? 'stale' : 'error') : 'ok',
    count: entry.articles.length,
    error: entry.error,
  }
}

const normTitle = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 70)

export async function getNews(category: Category, env: Record<string, string | undefined>): Promise<NewsResponse> {
  const statuses = await Promise.all(
    PROVIDERS.map(async (p): Promise<SourceStatus> => {
      if (!p.categories.includes(category)) return { id: p.id, name: p.name, state: 'skipped', count: 0 }
      const key = p.env ? env[p.env] || p.defaultKey : ''
      if (p.env && !key) return { id: p.id, name: p.name, state: 'nokey', count: 0 }
      return load(p, category, key ?? '')
    }),
  )

  // Merge and dedupe by title, keeping the version that has an image.
  const byTitle = new Map<string, Article>()
  for (const p of PROVIDERS) {
    for (const a of cache.get(`${p.id}:${category}`)?.articles ?? []) {
      if (statuses.find((s) => s.id === p.id)?.state === 'skipped') continue
      const t = normTitle(a.title)
      if (!t) continue
      const existing = byTitle.get(t)
      if (!existing || (!existing.image && a.image)) byTitle.set(t, a)
    }
  }

  const articles = [...byTitle.values()]
    .filter((a) => !Number.isNaN(Date.parse(a.publishedAt)))
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, 80)

  return { category, articles, sources: statuses, updatedAt: new Date().toISOString() }
}

export function parseCategory(raw: string | null): Category {
  return ALL.includes(raw as Category) ? (raw as Category) : 'top'
}

/* -------------------------------------------------------------------------- */
/* Vercel handler                                                             */
/* -------------------------------------------------------------------------- */

export async function GET(request: Request): Promise<Response> {
  const category = parseCategory(new URL(request.url).searchParams.get('category'))
  const body = await getNews(category, process.env)
  return new Response(JSON.stringify(body), {
    headers: {
      'Content-Type': 'application/json',
      // Let Vercel's edge cache absorb bursts of visitors for 30s.
      'Cache-Control': 's-maxage=30, stale-while-revalidate=60',
    },
  })
}
