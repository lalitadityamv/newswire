import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite'
import { getNews, parseCategory } from './api/news.ts'

/**
 * Serves /api/news during `npm run dev` and `npm run preview` using the same
 * code Vercel runs in production, so you don't need the Vercel CLI locally.
 */
function newsApi(env: Record<string, string>): Plugin {
  const handle: Connect.NextHandleFunction = async (req, res, next) => {
    if (!req.url?.startsWith('/api/news')) return next()
    try {
      const url = new URL(req.url, 'http://localhost')
      const body = await getNews(parseCategory(url.searchParams.get('category')), env)
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(body))
    } catch (err) {
      res.statusCode = 500
      res.end(JSON.stringify({ error: String(err) }))
    }
  }
  return {
    name: 'news-api',
    configureServer: (server) => void server.middlewares.use(handle),
    configurePreviewServer: (server) => void server.middlewares.use(handle),
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return { plugins: [react(), newsApi(env)] }
})
