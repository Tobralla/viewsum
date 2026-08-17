# ViewSum

ViewSum computes the **total lifetime views** of a public TikTok account: the plain arithmetic sum
of every publicly visible video's current play count.

- Auto mode: enters a TikTok username (any of `6foot4bp`, `@6foot4bp`,
  `https://www.tiktok.com/@6foot4bp`) and fetches **every public video** server-side, page by page,
  until TikTok reports no more.
- Manual mode: paste view counts or upload a CSV/TXT file (`12,345,678`, `450K`, `2.1M`, `987,654`,
  multi-column CSVs with the view column detected automatically).
- Exact total, compact total (`128.4M`), videos counted, average views per video, highest-viewed
  video, and the exact date/time of the check.
- Honest completeness: if a fetch is interrupted or limited, the result is labeled
  **“Partial total”** with the exact number of videos counted — never an invented estimate.
- Copy the exact report or download a CSV report of the calculation.
- **Deleted, private, region-restricted, and age-restricted videos cannot be counted** and are
  never part of the total. A warning explains any gap between the account's reported video count
  and the number of videos that could actually be observed.

## Stack

- Next.js 14 (App Router) + React 18 + TypeScript, strict mode.
- TikTok requests happen **only** in server-side API routes (`src/app/api/tiktok/route.ts`). The
  visitor's browser never talks to TikTok during a lookup.
- Server-side robustness: cursor-driven pagination, an overall job deadline, concurrent-job and
  per-IP limits, video de-duplication, and graceful partial results on interruption.

## Direct scraper (temporary testing mode)

ViewSum currently uses no third-party data provider and needs no API key. It resolves the public
profile and walks TikTok's creator-history endpoint backward by timestamp until no older page
remains. This is intended as a self-contained testing implementation while the product is being
validated.

| Variable | Purpose |
| --- | --- |
| `TIKTOK_JOB_TIMEOUT_MS` | Optional overall deadline for one lookup, default `120000`. |

## Running

```bash
npm install
npm run dev        # http://localhost:3000
```

Production:

```bash
npm run build
npm start
```

## Privacy

- TikTok profile requests originate from the server and use no account credentials.
- Pasted/uploaded counts stay in the browser (manual mode never touches the network).
- No accounts, usernames, or counts are stored in any database; results exist only in memory for
  the duration of the request and are dropped afterwards.

## Limitations

- The scraper depends on TikTok's public website and may need maintenance when TikTok changes its
  page structure or displays an anti-bot verification challenge.
- Videos that are deleted, private, region-restricted, age-restricted, or otherwise unavailable
  cannot be observed and are excluded — with a visible warning.
- ViewSum is independent software, not affiliated with or endorsed by TikTok Inc.
