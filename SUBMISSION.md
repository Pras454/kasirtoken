# Long Tail track 4 submission package — KasirToken (Consumer Apps)

Status: BUILT + TESTED 12 Dec 2026, NOT yet submitted.
Deadline: 16 Dec 2026 06:59 WIB. Prizes Consumer Apps track:
1st $3,000 / 2nd $2,000 / 3rd $1,250 USDC. Results 22 Dec 2026.

Blocked only on live-browser steps (generic subagent cannot operate the browser —
parent to do these):
1. Verify the live Consumer Apps listing on Superteam Earn (exact URL/slug + open
   status + submit button) — do not reuse another track's listing URL. Confirm the
   "different project per track" rule wording on this listing before submitting.
2. Create public GitHub repo `Pras454/kasirtoken`, push this folder, enable
   GitHub Pages → https://pras454.github.io/kasirtoken/
3. Produce + upload demo video ≤3 min (full English narration/text) to YouTube
   unlisted, AI-use label as required. Suggested flow: cart Rp55.000 → refresh
   live CoinGecko IDR prices → pick USDC/BONK → show formula → create QR →
   scan explanation → verify a signature → receipt history.
4. Submit on the Consumer Apps listing from the existing account; verify the
   button becomes "Edit Submission" and fields reopen saved. Stop and report if
   a personal wallet signature/payment is demanded.

## Form fields (ready to paste)

- Project name: KasirToken
- One-line pitch: A Rupiah cashier for Indonesian small merchants — price in IDR, let the customer pay in any Solana token, with live CoinGecko IDR prices, a Solana Pay QR generated locally, and on-chain signature verification before the goods leave the counter.
- Track: Consumer Apps
- Live demo: https://pras454.github.io/kasirtoken/
- GitHub repository: https://github.com/Pras454/kasirtoken
- Demo video (≤3 min): <YouTube unlisted URL after upload>
- Role of the CoinGecko API: CoinGecko is the price core. One simple/price call with vs_currencies=idr prices SOL, USDC, USDT, BONK, JUP, PYTH, WIF and POPCAT directly in Rupiah with 24h change; the token amount due is the Rupiah cart total divided by that IDR price, rounded up to the token's decimals so the merchant is never underpaid. Pricing in IDR removes the stale USD/IDR cross-rate error an Indonesian merchant would otherwise eat. Every price screen credits "Data by CoinGecko API", the API key is pasted at runtime, kept only in the tab, and never committed; if a live refresh fails, a dated snapshot is shown clearly labelled FALLBACK.
- How the project uses Solana: Payments are Solana Pay transfer requests — recipient, decimal amount, spl-token mint (omitted for native SOL), a fresh 32-byte reference per order, shop label, order message and memo — rendered as a QR code by a local canvas encoder (no external service). After the customer pays from their own wallet, the merchant verifies settlement with Solana JSON-RPC getSignatureStatuses (searchTransactionHistory) and the receipt is stored with its status. The app never connects a wallet, never signs, and never custodies funds.
- Team X handle: @NeuralFox17

## What the app does (for judges)

Cart in Rupiah (menu, custom amount, discount) → pick any of 8 Solana tokens
priced live in IDR by CoinGecko → exact amount due with visible formula and
120s quote lock → Solana Pay QR (local encoder, fresh reference, memo = order
ID) → customer pays from their own wallet → merchant verifies the signature
via getSignatureStatuses → receipt history with status, JSON export.

## Evidence already gathered

- Unit tests pass: `node test.js` — cart/discount math, ceil-to-decimals token
  amounts (Rp55.000 ÷ Rp18.383,88 = 2.991752 USDC, overpay < 1 micro-USDC;
  BONK micro-price amount stays plain decimal), base58 round-trip and
  32/64-byte validation, Solana Pay URL shape (spl-token omitted for SOL,
  exponent amounts rejected), getSignatureStatuses parsing for
  not-found/confirmed/finalized/failed, and full QR decode round-trip:
  matrix → codewords → deinterleave → zero Reed–Solomon syndromes → exact
  payload bytes (230-char payment URL = QR version 11-M, 61×61 modules).
- CoinGecko live 12 Dec 2026 (keyless, from CLI): simple/price IDR returned
  SOL Rp1.046.910, USDC Rp18.383,88, BONK Rp0,03473974, JUP Rp3.535,03,
  PYTH Rp771,05, WIF Rp2.153,7, POPCAT Rp456,35 with 24h changes. CORS
  preflight for the x-cg-demo-api-key header verified (allow-origin *,
  allow-headers echoes the key header), so browser key use works.
- Solana mainnet RPC live 12 Dec 2026: getTokenSupply verified decimals for
  USDC/USDT/JUP/PYTH/WIF (6), BONK (5), POPCAT (9) at slot ≈480,298,454–560;
  getSignatureStatuses returned context slot 480,298,412 with value [null]
  for an unknown signature — the exact shape the parser handles.
- Local demo verified: `python3 -m http.server` → HTTP 200 for /, /app.js,
  /styles.css; screenshots screenshots/desktop.png + screenshots/mobile.png
  (FALLBACK labelled — headless capture could not reach the API through the
  VM proxy; live endpoint verified via CLI above).
- Secret scan clean: no API key, seed, or private key anywhere in the folder;
  `.env.example` placeholders only. Demo recipient is the system program
  address, labelled do-not-pay.

## Distinctness vs the other Long Tail entries

- vs LongTail Lens (Analytics, submitted): consumer point-of-sale vs one-mint
  authority risk lookup; CoinGecko simple/price in IDR vs token price;
  Solana Pay + getSignatureStatuses vs mint/freeze authority. No shared code.
- vs PoolCompass (Trading, submitted): merchant checkout vs LP fee-vs-IL
  position sizing; no pools endpoint, no IL math, no position inputs.
- vs TailSentinel (AI Agents, submitted): human-operated cashier with cart,
  QR and receipts vs autonomous watchlist agent with anomaly scores and
  briefs; different CoinGecko endpoint, different Solana reads, no agent loop.
- Rule basis: one project per track, different projects per track allowed
  (parent to re-verify the same wording on the Consumer Apps listing).
