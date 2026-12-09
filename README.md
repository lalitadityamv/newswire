# Newswire

Live news site built with React, TypeScript and Vite. Pulls headlines from five APIs, merges them, removes duplicates and refreshes every minute.

| Source | Key needed | Categories | Free limit |
|---|---|---|---|
| The Guardian | optional (uses public `test` key) | all | generous |
| NewsData.io | yes | all | ~200 req/day |
| GNews | yes | all | 100 req/day |
| Hacker News | no | Tech | none |
| Spaceflight News | no | Science | none |

## Run locally

```bash
npm install
cp .env.example .env   # add any keys you have
npm run dev            # http://localhost:5173
```

It works with zero keys (Guardian test key + Hacker News + Spaceflight News). Each extra key adds more outlets.

## Deploy on Vercel

1. Push this folder to GitHub.
2. Import it on vercel.com (framework is detected as Vite).
3. In Project Settings > Environment Variables, add `GUARDIAN_API_KEY`, `NEWSDATA_API_KEY`, `GNEWS_API_KEY`.
4. Deploy. `api/news.ts` becomes the `/api/news` serverless function automatically.

## How it fits together

```
browser ──every 60s──▶ /api/news?category=tech
                           │
                           ├─▶ Guardian      (cached 1 min)
                           ├─▶ NewsData.io   (cached 10 min)
                           ├─▶ GNews         (cached 15 min)
                           ├─▶ Hacker News   (cached 1 min, tech only)
                           └─▶ Spaceflight   (cached 5 min, science only)
                           │
                     normalise → dedupe by title → sort newest first
```

- `api/news.ts`: every API call, the cache and merging. Add a new source by writing one fetcher and adding it to `PROVIDERS`.
- `vite.config.ts`: runs that same file as middleware in dev, so no Vercel CLI needed.
- `src/useNews.ts`: polling hook. New stories wait behind a "N new stories" button so the page never jumps while you read.
- `src/App.tsx`: the page: masthead, categories, search, source toggles, lead story and grid.
- `src/types.ts`: shared `Article` type used by both server and client.
