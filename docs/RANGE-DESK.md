# The Range Desk (`/desk/` on martingawlakcompany.com)

Martin's private chart page for the $GAWLAK bot work (built 2026-11-30). He draws
range lines on live ETH and BTC candles; the page reads the price levels from the
lines at that moment and lists the buy and sell levels inside the range. Every
number can be typed over. It feeds nothing to the bot yet; the dated copies are
there so a practice run can later use what he drew each day.

## Where it lives

| Part | File |
|---|---|
| The page (its own page, not the site theme) | `apps/martingawlakcompany/public/desk/index.html`, `desk.js`, `desk.css` (no libraries) |
| The lock | `apps/martingawlakcompany/functions/desk/_middleware.ts` |
| The data | `apps/martingawlakcompany/functions/desk/api/[op].ts` |
| Shared rules (who is an admin, what may be stored) | `apps/martingawlakcompany/functions/desk-lib.ts` |
| Test | `apps/martingawlakcompany/test/desk.test.ts` (`npx tsx test/desk.test.ts`) |

## Who gets in

Only a member signed in through the shared accounts service whose proven email is
listed in the `DESK_ADMINS` variable (`wrangler.toml`, comma-separated). The
middleware covers everything under `/desk/`, the page's own files included:

- not signed in: sent to `/auth/login` and brought straight back;
- signed in, not listed: "Not found";
- `DESK_ADMINS` not set: closed to everybody.

Nothing under `/desk/` is cached or indexed, and it is not in the sitemap or
`llms.txt`. Keep it that way.

## Where the drawings are kept

The `DESK` KV namespace: `state` is the current drawings and settings; `log:<unix>`
is a dated copy, at most one every ten minutes plus one when the page is left,
kept 400 days. A save is one KV write (two when a dated copy is written), so a
day of drawing stays far under the free plan's 1,000 writes.

Without the binding the page still works and keeps the lines in that
browser only (it says so in the corner).

The namespace was created on 2026-11-30 (`npx wrangler kv namespace create DESK`) and is
bound in `wrangler.toml`.

## Candles

The browser asks Coinbase's public candle feed directly. If it cannot, it asks
`/desk/api/candles`, which fetches the same public feed (ETH-USD and BTC-USD only).
The 4-hour view is built from 1-hour candles.
