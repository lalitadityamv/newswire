import { useCallback, useEffect, useRef, useState } from 'react'
import type { Article, Category, NewsResponse, SourceStatus } from './types'

const POLL_MS = 60_000

type State = {
  articles: Article[]
  /** Stories that arrived since the reader last looked, waiting to be shown. */
  incoming: Article[]
  sources: SourceStatus[]
  updatedAt?: string
  loading: boolean
  error?: string
}

/**
 * Fetches /api/news for a category, then polls every minute. New stories are
 * held in `incoming` so the page doesn't jump while someone is reading; call
 * `showIncoming` to merge them in.
 */
export function useNews(category: Category) {
  const [state, setState] = useState<State>({ articles: [], incoming: [], sources: [], loading: true })
  const seen = useRef(new Set<string>())

  const load = useCallback(
    async (initial: boolean) => {
      try {
        const res = await fetch(`/api/news?category=${category}`)
        if (!res.ok) throw new Error(`Server returned ${res.status}`)
        const data = (await res.json()) as NewsResponse
        if (data.category !== category) return

        setState((s) => {
          if (initial) {
            seen.current = new Set(data.articles.map((a) => a.id))
            return { articles: data.articles, incoming: [], sources: data.sources, updatedAt: data.updatedAt, loading: false }
          }
          const fresh = data.articles.filter((a) => !seen.current.has(a.id))
          fresh.forEach((a) => seen.current.add(a.id))
          return {
            ...s,
            incoming: [...fresh, ...s.incoming],
            sources: data.sources,
            updatedAt: data.updatedAt,
            loading: false,
            error: undefined,
          }
        })
      } catch (err) {
        setState((s) => ({ ...s, loading: false, error: err instanceof Error ? err.message : String(err) }))
      }
    },
    [category],
  )

  useEffect(() => {
    setState({ articles: [], incoming: [], sources: [], loading: true })
    void load(true)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load(false)
    }, POLL_MS)
    const onVisible = () => document.visibilityState === 'visible' && void load(false)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])

  const showIncoming = useCallback(() => {
    setState((s) => ({
      ...s,
      articles: [...s.incoming, ...s.articles]
        .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
        .slice(0, 120),
      incoming: [],
    }))
  }, [])

  return { ...state, showIncoming, refresh: () => load(false) }
}

/** Re-renders every `ms` so relative times ("3m ago") stay current. */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

export function timeAgo(iso: string, now: number) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000))
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.round(h / 24)}d ago`
}
