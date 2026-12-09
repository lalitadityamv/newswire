// Shared between the server (api/news.ts) and the React app.

export type Category = 'top' | 'india' | 'world' | 'tech' | 'science' | 'business' | 'sports'

export type ProviderId = 'guardian' | 'newsdata' | 'gnews' | 'hackernews' | 'spaceflight'

export type Article = {
  id: string
  title: string
  url: string
  summary?: string
  image?: string
  /** Publisher shown to the reader, e.g. "BBC News" or "The Guardian" */
  outlet: string
  provider: ProviderId
  /** ISO 8601 timestamp */
  publishedAt: string
}

export type SourceStatus = {
  id: ProviderId
  name: string
  state: 'ok' | 'stale' | 'error' | 'nokey' | 'skipped'
  count: number
  error?: string
}

export type NewsResponse = {
  category: Category
  articles: Article[]
  sources: SourceStatus[]
  updatedAt: string
}

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'top', label: 'Top' },
  { id: 'india', label: 'India' },
  { id: 'world', label: 'World' },
  { id: 'tech', label: 'Tech' },
  { id: 'science', label: 'Science' },
  { id: 'business', label: 'Business' },
  { id: 'sports', label: 'Sports' },
]
