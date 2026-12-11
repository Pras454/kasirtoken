# KasirToken

A Rupiah cashier for Indonesian UMKM (small merchants), paid in any Solana
token. Built for the **Long Tail: a CoinGecko API Hackathon on Solana**
(Superteam × CoinGecko API), **Consumer Apps** track.

The merchant prices everything in Rupiah — kopi tubruk Rp15.000, nasi ayam
Rp25.000. The customer wants to pay in SOL, USDC, BONK, JUP, or any other
Solana token. KasirToken bridges the two:

1. **Cashier** — menu + custom amount + discount, total in IDR.
2. **Live IDR price** — CoinGecko API `simple/price` with
   `vs_currencies=idr` prices 8 Solana tokens (SOL, USDC, USDT, BONK, JUP,
   PYTH, WIF, POPCAT) directly in Rupiah, with 24h change.
3. **Exact token amount** — `total IDR ÷ price IDR`, rounded **up** to the
   token's decimals so the merchant is never underpaid by rounding; the
   formula and overpay are shown on screen. Quote lock timer: 120s.
4. **Solana Pay QR** — a spec-shaped transfer-request URL
   (`solana:<recipient>?amount=…&spl-token=…&reference=…&label=…&message=…&memo=…`,
   `spl-token` omitted for native SOL) rendered as a QR code on a local
   canvas by an encoder written for this project — no CDN, no external
   service, works offline once prices are quoted. Each order gets a fresh
   32-byte base58 reference.
5. **Verify on Solana** — paste the customer's transaction signature; the app
   calls Solana JSON-RPC `getSignatureStatuses`
   (`searchTransactionHistory:true`) and reports not-found / processed /
   confirmed / finalized / failed with slot and confirmations.
6. **Receipt history** — every QR and its verification status is kept in the
   browser (localStorage), exportable as JSON for the shop's books.

No wallet connection, no signing, no custody: the customer's own wallet
builds the transfer from the QR, funds go straight to the merchant's wallet.

Data by CoinGecko API

## Why this is a different project

KasirToken is a consumer point-of-sale app for a real shop counter. It shares
no code, screens, or workflow with the team's other Long Tail entries: the
Analytics entry (LongTail Lens) is a one-mint risk screener, the Trading
entry (PoolCompass) is an LP fee-vs-impermanent-loss planner, the AI Agents
entry (TailSentinel) is an autonomous anomaly-monitoring agent. Different
user (a merchant at a till, not an analyst/trader/agent operator), different
question ("how many tokens is Rp55.000 right now, and did the payment land?"),
different CoinGecko endpoint (`simple/price` in IDR vs onchain token/pool
endpoints), different Solana use (Solana Pay payment requests +
`getSignatureStatuses` settlement checks vs supply/holder reads), and
different core logic (cart + ceil-to-decimals conversion + QR + receipts).

## Run it

Static site, no build step:

```bash
python3 -m http.server 8000
# open http://localhost:8000
node test.js   # money math, base58, Solana Pay URL, QR round-trip tests
```

Live prices work keyless at a low rate limit. For higher limits, paste a
CoinGecko Demo API key into the page — it is kept only in the tab's memory,
sent only as the `x-cg-demo-api-key` header, and never stored or committed.
**Never commit a real key** — leaked keys disqualify Long Tail entries.
See `.env.example`.

If a live refresh fails, the app shows a clearly labelled **FALLBACK**
snapshot (fetched live from CoinGecko on 12 Dec 2026) and warns not to accept
payment on fallback prices without a live quote. Fallback numbers are never
presented as live.

## How CoinGecko API is used

- `GET /api/v3/simple/price?ids=solana,usd-coin,tether,bonk,jupiter-exchange-solana,pyth-network,dogwifcoin,popcat&vs_currencies=idr,usd&include_24hr_change=true&include_last_updated_at=true`
- The `idr` price is the conversion core: token due = Rupiah total ÷ IDR
  price. Pricing directly in IDR avoids a manual USD/IDR cross-rate and its
  stale-rate error — the exact problem an Indonesian merchant has.
- 24h IDR change is shown per token so the merchant can see volatility
  before accepting a long-tail token.
- Every price screen credits "Data by CoinGecko API".

## How Solana is used

- **Solana Pay transfer requests**: recipient, decimal token amount,
  `spl-token` mint (omitted for native SOL), fresh 32-byte `reference`,
  `label` (shop name), `message` (order + Rupiah total), `memo` (order ID).
- **Local QR encoding**: byte mode, ECC level M, versions 1–20, drawn on
  canvas. Unit tests decode the matrix back, deinterleave the blocks, check
  Reed–Solomon syndromes are zero, and round-trip the exact URL payload.
- **Settlement verification**: JSON-RPC `getSignatureStatuses` against
  mainnet-beta (publicnode selectable). Mint decimals for all 7 SPL tokens
  were verified on mainnet via `getTokenSupply` on 12 Dec 2026
  (slot ≈ 480,298,454+; BONK 5, POPCAT 9, others 6).

## Honesty notes

- The demo recipient pre-filled on load is the Solana system program
  address, labelled "do not pay" — replace it with the merchant's wallet.
- A finalized signature proves the transaction landed; for high-value sales
  the merchant should also confirm amount/recipient in the receipt. The app
  says so in the UI.
- Token prices move; the 120-second quote lock tells the merchant to
  re-quote rather than accept a stale amount.
- Not financial advice. Never enter a seed phrase or private key — the app
  never asks for one.

## Screenshots

See `screenshots/` — desktop + mobile cashier with Solana Pay QR; prices
labelled FALLBACK because the headless capture environment could not reach
the API (live endpoint verified separately, see SUBMISSION.md).

## License

MIT
