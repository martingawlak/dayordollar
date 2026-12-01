# The Range Desk (`/desk/` on martingawlakcompany.com)

Martin's private chart page for the $GAWLAK bot work (built 2026-11-30). He draws
range lines on live ETH and BTC candles; the page reads the price levels from the
lines at that moment and lists the buy and sell levels inside the range. Every
number can be typed over. A practice run on the same page trades those levels
with pretend money. It feeds nothing to the bot.

## Where it lives

| Part | File |
|---|---|
| The page (its own page, not the site theme) | `apps/martingawlakcompany/public/desk/index.html`, `desk.js`, `desk.css` (no libraries) |
| The arithmetic: levels, buy and sell ladder, the practice run | `apps/martingawlakcompany/public/desk/desk-core.js` (no page in it; the page and the test load the same file) |
| The lock | `apps/martingawlakcompany/functions/desk/_middleware.ts` |
| The data | `apps/martingawlakcompany/functions/desk/api/[op].ts` |
| Shared rules (who is an admin, what may be stored) | `apps/martingawlakcompany/functions/desk-lib.ts` |
| Tests | `apps/martingawlakcompany/test/desk.test.ts` (the lock and the saving), `test/desk-core.test.ts` (the arithmetic and the practice run); run each with `npx tsx` |

The tests do not cover what the page draws. Look at a change in a browser before
pushing it.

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

The `DESK` KV namespace: `state` is the current drawings and settings;
`logm:<year-month>` is that month's dated copies, at most one every ten minutes
plus one when the page is left. (The first four copies, from 2026-11-30, are one
key each, `log:<unix>`; the log route reads both.) A save is one KV write, or one
read and two writes when a dated copy is written, so a day of drawing stays far
under the free plan's 1,000 writes.

Without the binding the page still works and keeps the lines in that
browser only (it says so in the corner).

The namespace was created on 2026-11-30 (`npx wrangler kv namespace create DESK`) and is
bound in `wrangler.toml`. To correct a saved drawing by hand:
`npx wrangler kv key get state --namespace-id <id> --remote`, change it, `key put`
it back; a read shows the old value for up to a minute. Have Martin refresh the
page before he edits again, or his open tab saves its own copy over yours.

## The practice run

A panel at the bottom of the page: pretend money ($10,000 for each coin) trading
the page's own buy and sell levels over real 5-minute candles since the first
saved drawing. It is worked out in the browser each time the page is opened, from
the dated copies and Coinbase's candles; nothing runs on a schedule and nothing
is stored. At every candle it uses the lines as they were saved at or before that
candle, never a later drawing, so the result cannot be flattered by hindsight.

The rules are Martin's framework of 2026-11-30 and are written out at the top of
`practice()` in `desk-core.js`. Stand-ins of mine are marked there: a break is
three 5-minute closes under the break price; when the price runs over the top
line the sell levels of the range it left still stand. His "hold a breakout and
sell as it cools" and the nested timeframes are not in it yet.

It is a way to see whether the drawn ranges would have made the 0.5% a day he
wants before anything is built for real. It is not a promise of anything.

## Candles

The browser asks Coinbase's public candle feed directly. If it cannot, it asks
`/desk/api/candles`, which fetches the same public feed (ETH-USD and BTC-USD only).
The 4-hour view is built from 1-hour candles.
