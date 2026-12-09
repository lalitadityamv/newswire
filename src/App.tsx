import { useMemo, useState } from 'react'
import { CATEGORIES, type Article, type Category, type ProviderId } from './types'
import { timeAgo, useNews, useNow } from './useNews'

export default function App() {
  const [category, setCategory] = useState<Category>('top')
  const [query, setQuery] = useState('')
  const [hidden, setHidden] = useState<Set<ProviderId>>(new Set())
  const news = useNews(category)
  const now = useNow()

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return news.articles.filter(
      (a) =>
        !hidden.has(a.provider) &&
        (!q || a.title.toLowerCase().includes(q) || a.summary?.toLowerCase().includes(q) || a.outlet.toLowerCase().includes(q)),
    )
  }, [news.articles, query, hidden])

  const live = news.sources.filter((s) => s.state === 'ok' || s.state === 'stale').length
  const active = news.sources.filter((s) => s.state !== 'skipped')
  const [lead, ...rest] = visible

  const toggle = (id: ProviderId) =>
    setHidden((h) => {
      const n = new Set(h)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <div className="shell">
      <header className="mast">
        <div className="mast-row">
          <p className="date">{today}</p>
          <p className="status">
            <span className={`dot ${live ? 'on' : ''}`} />
            {news.loading
              ? 'Connecting'
              : `Live · ${live} of ${active.length} sources · updated ${news.updatedAt ? timeAgo(news.updatedAt, now) : ''}`}
          </p>
        </div>
        <h1>Newswire</h1>
        <nav className="cats" aria-label="Categories">
          {CATEGORIES.map((c) => (
            <button key={c.id} className={c.id === category ? 'cat on' : 'cat'} onClick={() => setCategory(c.id)}>
              {c.label}
            </button>
          ))}
        </nav>
      </header>

      <div className="tools">
        <input
          className="search"
          type="search"
          placeholder="Search headlines"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="chips">
          {active.map((s) => (
            <button
              key={s.id}
              className={`chip ${hidden.has(s.id) ? 'off' : ''} st-${s.state}`}
              onClick={() => toggle(s.id)}
              title={s.state === 'nokey' ? `Add a key for ${s.name} in .env` : s.error ?? `${s.count} stories`}
            >
              <span className="chip-dot" />
              {s.name}
              {s.state === 'nokey' && <em> no key</em>}
              {s.state === 'error' && <em> down</em>}
            </button>
          ))}
        </div>
      </div>

      {news.incoming.length > 0 && (
        <button
          className="incoming"
          onClick={() => {
            news.showIncoming()
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
        >
          {news.incoming.length} new {news.incoming.length === 1 ? 'story' : 'stories'}
        </button>
      )}

      <main>
        {news.loading && <Skeleton />}
        {!news.loading && news.error && !news.articles.length && (
          <p className="empty">Couldn't reach the news server ({news.error}). Is it running?</p>
        )}
        {!news.loading && !news.error && !visible.length && (
          <p className="empty">
            {news.articles.length ? 'No stories match your search.' : 'No stories yet. Check that at least one source is live.'}
          </p>
        )}

        {lead && <Lead a={lead} now={now} />}

        {rest.length > 0 && (
          <ul className="grid">
            {rest.map((a) => (
              <Card key={a.id} a={a} now={now} />
            ))}
          </ul>
        )}
      </main>

      <footer className="foot">
        Stories from The Guardian, NewsData.io, GNews, Hacker News and Spaceflight News. Refreshes every minute.
      </footer>
    </div>
  )
}

function Img({ src, className }: { src?: string; className: string }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) return null
  return <img className={className} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
}

function Meta({ a, now }: { a: Article; now: number }) {
  return (
    <p className="meta">
      <span className="outlet">{a.outlet}</span>
      <span>·</span>
      <time dateTime={a.publishedAt}>{timeAgo(a.publishedAt, now)}</time>
    </p>
  )
}

function Lead({ a, now }: { a: Article; now: number }) {
  return (
    <article className="lead">
      <a href={a.url} target="_blank" rel="noreferrer" className="lead-link">
        <Img src={a.image} className="lead-img" />
        <div className="lead-body">
          <Meta a={a} now={now} />
          <h2>{a.title}</h2>
          {a.summary && <p className="sum">{a.summary}</p>}
        </div>
      </a>
    </article>
  )
}

function Card({ a, now }: { a: Article; now: number }) {
  return (
    <li className="card">
      <a href={a.url} target="_blank" rel="noreferrer">
        <Img src={a.image} className="card-img" />
        <Meta a={a} now={now} />
        <h3>{a.title}</h3>
        {a.summary && <p className="sum">{a.summary}</p>}
      </a>
    </li>
  )
}

function Skeleton() {
  return (
    <div className="skel" aria-label="Loading">
      <div className="sk sk-lead" />
      <div className="grid">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="sk sk-card" />
        ))}
      </div>
    </div>
  )
}
