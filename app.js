"use strict";
/* KasirToken — Rupiah cashier, paid in any Solana token.
   CoinGecko API (simple/price, vs_currencies=idr) is the price core.
   Solana is the payment rail: Solana Pay transfer-request URL + local QR,
   verification via JSON-RPC getSignatureStatuses. No wallet connect, no signing.
   API key is runtime-only (tab memory), never stored or committed. */

const TOKENS = [
  { symbol: "SOL",    name: "Solana",      cgId: "solana",                    mint: null,                                            decimals: 9 },
  { symbol: "USDC",   name: "USD Coin",    cgId: "usd-coin",                  mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6 },
  { symbol: "USDT",   name: "Tether",      cgId: "tether",                    mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", decimals: 6 },
  { symbol: "BONK",   name: "Bonk",        cgId: "bonk",                      mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", decimals: 5 },
  { symbol: "JUP",    name: "Jupiter",     cgId: "jupiter-exchange-solana",   mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",  decimals: 6 },
  { symbol: "PYTH",   name: "Pyth Network",cgId: "pyth-network",              mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", decimals: 6 },
  { symbol: "WIF",    name: "dogwifhat",   cgId: "dogwifcoin",                mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", decimals: 6 },
  { symbol: "POPCAT", name: "Popcat",      cgId: "popcat",                    mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", decimals: 9 },
];

/* FALLBACK snapshot: fetched live from CoinGecko simple/price on 12 Dec 2026,
   used ONLY when a live refresh fails, and always labelled FALLBACK in the UI.
   Mint decimals verified on Solana mainnet getTokenSupply the same day
   (slot ~480,298,454+). Never present these numbers as live. */
const FALLBACK = {
  "solana":                  { idr: 1046910,  idr_24h_change: -3.97 },
  "usd-coin":                { idr: 18383.88, idr_24h_change: -0.00 },
  "tether":                  { idr: 18379.45, idr_24h_change: -0.01 },
  "bonk":                    { idr: 0.03473974, idr_24h_change: 0.88 },
  "jupiter-exchange-solana": { idr: 3535.03,  idr_24h_change: -3.18 },
  "pyth-network":            { idr: 771.05,   idr_24h_change: -0.99 },
  "dogwifcoin":              { idr: 2153.7,   idr_24h_change: -0.70 },
  "popcat":                  { idr: 456.35,   idr_24h_change: 1.85 },
};
const FALLBACK_LABEL = "FALLBACK snapshot 12 Dec 2026 — not live";

const MENU = [
  { id: "kopi",  name: "Kopi Tubruk",  priceIdr: 15000 },
  { id: "nasi",  name: "Nasi Ayam",    priceIdr: 25000 },
  { id: "teh",   name: "Es Teh Manis", priceIdr: 8000 },
  { id: "roti",  name: "Roti Bakar",   priceIdr: 18000 },
  { id: "mie",   name: "Mie Goreng",   priceIdr: 22000 },
  { id: "jus",   name: "Jus Alpukat",  priceIdr: 20000 },
];

const DEMO_RECIPIENT = "11111111111111111111111111111111"; // system program; demo only, do not pay
const QUOTE_TTL_SEC = 120;

/* ---------- money math (unit-tested in test.js) ---------- */
function cartTotals(items, customIdr, discountPct) {
  const subtotal = items.reduce((s, it) => s + it.priceIdr * it.qty, 0) + Math.max(0, customIdr || 0);
  const pct = Math.min(100, Math.max(0, discountPct || 0));
  const discount = Math.round(subtotal * pct / 100);
  return { subtotal, discount, total: subtotal - discount };
}
/* Token amount due, rounded UP to the token's decimals so the merchant is
   never underpaid by rounding. Returns {amount, amountStr, exact, overpayIdr}. */
function tokenAmountDue(totalIdr, priceIdr, decimals) {
  if (!(totalIdr > 0) || !(priceIdr > 0)) return null;
  const exact = totalIdr / priceIdr;
  const scale = Math.pow(10, decimals);
  const units = Math.ceil(exact * scale - 1e-9); // epsilon guards float dust on exact values
  const amount = units / scale;
  return { amount, amountStr: formatTokenAmount(amount, decimals), exact,
           overpayIdr: amount * priceIdr - totalIdr, units };
}
function formatTokenAmount(amount, decimals) {
  let s = amount.toFixed(decimals);
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  return s === "" ? "0" : s; // plain decimal, no exponent — Solana Pay requirement
}
function formatIDR(n) {
  const neg = n < 0; const v = Math.round(Math.abs(n));
  return (neg ? "−Rp" : "Rp") + String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}
function formatPriceIDR(p) {
  if (p >= 1000) return formatIDR(p);
  if (p >= 1) return "Rp" + p.toFixed(2).replace(".", ",");
  return "Rp" + p.toPrecision(3).replace(".", ",");
}
function quoteAgeSec(quotedAtMs, nowMs) { return Math.max(0, Math.floor((nowMs - quotedAtMs) / 1000)); }
function quoteExpired(quotedAtMs, nowMs, ttlSec) { return quoteAgeSec(quotedAtMs, nowMs) > (ttlSec || QUOTE_TTL_SEC); }

/* ---------- base58 (Bitcoin/Solana alphabet) ---------- */
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58Encode(bytes) {
  let zeros = 0; while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const digits = [0];
  for (let i = zeros; i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j++) { carry += digits[j] << 8; digits[j] = carry % 58; carry = (carry / 58) | 0; }
    while (carry) { digits.push(carry % 58); carry = (carry / 58) | 0; }
  }
  let out = "1".repeat(zeros);
  if (!(bytes.length === zeros)) for (let i = digits.length - 1; i >= 0; i--) out += B58[digits[i]];
  return out;
}
function base58Decode(str) {
  if (typeof str !== "string" || !str.length) return null;
  let zeros = 0; while (zeros < str.length && str[zeros] === "1") zeros++;
  const bytes = [0];
  for (let i = zeros; i < str.length; i++) {
    const v = B58.indexOf(str[i]); if (v < 0) return null;
    let carry = v;
    for (let j = 0; j < bytes.length; j++) { carry += bytes[j] * 58; bytes[j] = carry & 0xff; carry >>= 8; }
    while (carry) { bytes.push(carry & 0xff); carry >>= 8; }
  }
  const body = (str.length === zeros) ? [] : bytes.reverse();
  return new Uint8Array([...new Array(zeros).fill(0), ...body]);
}
function isValidSolanaAddress(str) { const b = base58Decode((str || "").trim()); return !!b && b.length === 32; }
function isValidSignature(str) { const b = base58Decode((str || "").trim()); return !!b && b.length === 64; }
function generateReference(randomBytes) {
  const bytes = randomBytes ? randomBytes(32)
    : (typeof crypto !== "undefined" && crypto.getRandomValues)
      ? crypto.getRandomValues(new Uint8Array(32))
      : Uint8Array.from({ length: 32 }, () => Math.floor(Math.random() * 256));
  return base58Encode(bytes); // 32-byte base58, per Solana Pay spec
}

/* ---------- Solana Pay transfer-request URL ---------- */
function buildSolanaPayUrl({ recipient, amountStr, mint, reference, label, message, memo }) {
  if (!isValidSolanaAddress(recipient)) throw new Error("Recipient is not a valid 32-byte base58 Solana address");
  if (!/^\d+(\.\d+)?$/.test(amountStr || "") || Number(amountStr) <= 0)
    throw new Error("Amount must be a positive plain decimal (no exponent)");
  const q = ["amount=" + amountStr];
  if (mint) { // omit spl-token for native SOL
    if (!isValidSolanaAddress(mint)) throw new Error("SPL mint is not a valid base58 address");
    q.push("spl-token=" + mint);
  }
  if (reference) {
    if (!isValidSolanaAddress(reference)) throw new Error("Reference must be 32-byte base58");
    q.push("reference=" + reference);
  }
  if (label) q.push("label=" + encodeURIComponent(label));
  if (message) q.push("message=" + encodeURIComponent(message));
  if (memo) q.push("memo=" + encodeURIComponent(memo));
  return "solana:" + recipient.trim() + "?" + q.join("&");
}

/* ---------- getSignatureStatuses interpretation ---------- */
function parseSignatureStatus(rpcResult) {
  const v = rpcResult && Array.isArray(rpcResult.value) ? rpcResult.value[0] : undefined;
  const slot = rpcResult && rpcResult.context ? rpcResult.context.slot : null;
  if (v === undefined) return { state: "error", slot, detail: "Unexpected RPC response shape" };
  if (v === null) return { state: "not-found", slot, detail: "Signature not found on-chain (not landed yet, or wrong signature/network)" };
  if (v.err) return { state: "failed", slot, detail: "Transaction failed on-chain: " + JSON.stringify(v.err), status: v };
  const cs = v.confirmationStatus || (v.confirmations === null ? "finalized" : "confirmed");
  return { state: cs === "finalized" ? "finalized" : cs, slot, status: v,
           detail: "Landed at slot " + v.slot + ", confirmationStatus=" + cs +
                   (v.confirmations != null ? ", confirmations=" + v.confirmations : "") };
}

/* ---------- Local QR encoder (byte mode, ECC level M, versions 1–20) ----------
   Written for this project so the payment QR is drawn on a local canvas with
   no CDN or external service. Fixed mask (any mask is spec-valid; penalty
   scoring is only an optimisation). Matrix round-trip + Reed–Solomon syndrome
   checks are in test.js. */
const QR_EC_M = [null, // [ecc codewords per block, number of blocks] per version
  [10,1],[16,1],[26,1],[18,2],[24,2],[16,4],[18,4],[22,4],[22,5],[26,5],
  [30,5],[22,8],[22,9],[24,9],[24,10],[28,10],[28,11],[26,13],[26,14],[26,16]];
const QR_ALIGN = [null, [], [6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],
  [6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70],
  [6,26,50,74],[6,30,54,78],[6,30,56,82],[6,30,58,86],[6,34,62,90]];
function qrRawDataModules(ver) {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const numAlign = Math.floor(ver / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (ver >= 7) result -= 36;
  }
  return result;
}
function qrDataCapacity(ver) { const [ecc, blocks] = QR_EC_M[ver]; return Math.floor(qrRawDataModules(ver) / 8) - ecc * blocks; }
const GF_EXP = new Array(512), GF_LOG = new Array(256);
(function initGf() { let x = 1; for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]; })();
function gfMul(a, b) { return a && b ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0; }
function rsGenerator(deg) {
  let poly = [1];
  for (let i = 0; i < deg; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) { next[j] ^= gfMul(poly[j], GF_EXP[i]); next[j + 1] ^= poly[j]; }
    poly = next;
  }
  return poly; // coefficients low-to-high, leading coefficient last (=1)
}
function rsRemainder(data, gen) {
  const deg = gen.length - 1, res = new Array(deg).fill(0);
  for (const b of data) {
    const factor = b ^ res.shift(); res.push(0);
    for (let i = 0; i < deg; i++) res[i] ^= gfMul(gen[deg - 1 - i], factor);
  }
  return res;
}
function qrCodewords(bytes, ver) {
  const cap = qrDataCapacity(ver), [eccPerBlock, numBlocks] = QR_EC_M[ver];
  const bits = [];
  const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  push(0b0100, 4); push(bytes.length, ver < 10 ? 8 : 16);
  bytes.forEach((b) => push(b, 8));
  push(0, Math.min(4, cap * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0xec; data.length < cap; pad ^= 0xec ^ 0x11) data.push(pad);
  // split into group1/group2 blocks, add ECC, interleave
  const shortLen = Math.floor(cap / numBlocks), longBlocks = cap % numBlocks;
  const blocks = [], gen = rsGenerator(eccPerBlock);
  let k = 0;
  for (let i = 0; i < numBlocks; i++) {
    const len = shortLen + (i >= numBlocks - longBlocks ? 1 : 0);
    const block = data.slice(k, k + len); k += len;
    blocks.push({ data: block, ecc: rsRemainder(block, gen) });
  }
  const out = [];
  const maxData = Math.max(...blocks.map((b) => b.data.length));
  for (let i = 0; i < maxData; i++) blocks.forEach((b) => { if (i < b.data.length) out.push(b.data[i]); });
  for (let i = 0; i < eccPerBlock; i++) blocks.forEach((b) => out.push(b.ecc[i]));
  return out;
}
function qrMatrix(text, mask) {
  const bytes = Array.from(new TextEncoder().encode(text));
  let ver = 0;
  for (let v = 1; v <= 20; v++) {
    if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= qrDataCapacity(v) * 8) { ver = v; break; }
  }
  if (!ver) throw new Error("Text too long for QR version 20-M (" + bytes.length + " bytes)");
  mask = mask == null ? 2 : mask;
  const size = ver * 4 + 17;
  const mod = Array.from({ length: size }, () => new Array(size).fill(-1)); // -1 unknown, 0 light, 1 dark
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const setFn = (x, y, dark) => { if (0 <= x && x < size && 0 <= y && y < size) { mod[y][x] = dark ? 1 : 0; fn[y][x] = true; } };
  // timing
  for (let i = 0; i < size; i++) { setFn(i, 6, i % 2 === 0); setFn(6, i, i % 2 === 0); }
  // finder patterns + separators
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      setFn(cx + dx, cy + dy, d !== 2 && d !== 4);
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  // alignment patterns
  const align = QR_ALIGN[ver];
  for (const cy of align) for (const cx of align) {
    if ((cx === align[0] && cy === align[0]) || (cx === align[0] && cy === align[align.length - 1]) ||
        (cx === align[align.length - 1] && cy === align[0])) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++)
      setFn(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  // reserve format info + dark module
  for (let i = 0; i < 9; i++) { if (!fn[8][i]) setFn(i, 8, false); if (!fn[i][8]) setFn(8, i, false); }
  for (let i = 0; i < 8; i++) { setFn(size - 1 - i, 8, false); setFn(8, size - 1 - i, false); }
  setFn(8, size - 8, true);
  // version info
  if (ver >= 7) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (ver << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      setFn(size - 11 + (i % 3), Math.floor(i / 3), dark);
      setFn(Math.floor(i / 3), size - 11 + (i % 3), dark);
    }
  }
  // data placement, zigzag from bottom-right, skipping column 6
  const codewords = qrCodewords(bytes, ver);
  const totalBits = codewords.length * 8;
  let bitIdx = 0;
  const maskBit = (x, y) => {
    switch (mask) {
      case 0: return (x + y) % 2 === 0; case 1: return y % 2 === 0;
      case 2: return x % 3 === 0; case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
      case 5: return (x * y) % 2 + (x * y) % 3 === 0;
      case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
      default: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
    }
  };
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!fn[y][x]) {
          let dark = false;
          if (bitIdx < totalBits) dark = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx++;
          mod[y][x] = (dark !== maskBit(x, y)) ? 1 : 0;
        }
      }
    }
  }
  // format info (ECC M = 00)
  const data5 = mask; // (00 << 3) | mask
  let rem = data5;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const fmt = ((data5 << 10) | rem) ^ 0x5412;
  const bit = (i) => ((fmt >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) setFn(8, i, bit(i));
  setFn(8, 7, bit(6)); setFn(8, 8, bit(7)); setFn(7, 8, bit(8));
  for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, bit(i));
  setFn(8, size - 8, true);
  return { version: ver, size, mask, modules: mod, functionModules: fn };
}
function drawQr(canvas, text) {
  const { size, modules } = qrMatrix(text);
  const quiet = 4, scale = Math.max(1, Math.floor(canvas.width / (size + quiet * 2)));
  const drawn = (size + quiet * 2) * scale, off = Math.floor((canvas.width - drawn) / 2);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#101418";
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++)
    if (modules[y][x]) ctx.fillRect(off + (x + quiet) * scale, off + (y + quiet) * scale, scale, scale);
  return { size, scale };
}

/* ---------- browser UI (skipped under Node tests) ---------- */
if (typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);
  const state = {
    cart: MENU.map((m) => ({ ...m, qty: m.id === "kopi" ? 2 : m.id === "nasi" ? 1 : 0 })),
    prices: JSON.parse(JSON.stringify(FALLBACK)), source: "fallback", quotedAt: null,
    token: TOKENS[1], // USDC default: stable for a cashier
    reference: null, orderId: null, currentReceipt: null, timer: null,
  };
  const newOrder = () => { state.orderId = "KT-" + Date.now().toString(36).toUpperCase().slice(-6); $("orderId").value = state.orderId; };
  const totals = () => cartTotals(state.cart, Number($("customIdr").value) || 0, Number($("discountPct").value) || 0);

  function renderMenu() {
    $("menu").innerHTML = state.cart.map((it, i) =>
      `<div class="menu-item"><div><strong>${it.name}</strong><span>${formatIDR(it.priceIdr)}</span></div>
       <div class="qty"><button data-dec="${i}" aria-label="less">−</button><b>${it.qty}</b><button data-inc="${i}" aria-label="more">+</button></div></div>`).join("");
    $("menu").querySelectorAll("[data-inc]").forEach((b) => b.onclick = () => { state.cart[+b.dataset.inc].qty++; renderAll(); });
    $("menu").querySelectorAll("[data-dec]").forEach((b) => b.onclick = () => { const it = state.cart[+b.dataset.dec]; it.qty = Math.max(0, it.qty - 1); renderAll(); });
  }
  function renderTokens() {
    $("tokens").innerHTML = TOKENS.map((t) => {
      const p = state.prices[t.cgId];
      const chg = p && p.idr_24h_change != null ? (p.idr_24h_change >= 0 ? "▲" : "▼") + Math.abs(p.idr_24h_change).toFixed(2) + "%" : "";
      return `<button class="token ${t.symbol === state.token.symbol ? "sel" : ""}" data-sym="${t.symbol}">
        <strong>${t.symbol}</strong><span>${t.name}</span>
        <em>${p ? formatPriceIDR(p.idr) : "—"}</em><small>${chg} 24h</small></button>`;
    }).join("");
    $("tokens").querySelectorAll("[data-sym]").forEach((b) => b.onclick = () => {
      state.token = TOKENS.find((t) => t.symbol === b.dataset.sym); renderAll();
    });
  }
  function renderQuote() {
    const { total } = totals(), p = state.prices[state.token.cgId];
    const due = p ? tokenAmountDue(total, p.idr, state.token.decimals) : null;
    $("quoteBox").innerHTML = !due
      ? `<p>Add items to the cart — total must be above Rp0.</p>`
      : `<p class="formula">${formatIDR(total)} ÷ ${formatPriceIDR(p.idr)}/${state.token.symbol}
           = <strong>${due.amountStr} ${state.token.symbol}</strong>
           <span class="hint">(rounded up to ${state.token.decimals} decimals; overpay ${formatIDR(due.overpayIdr)})</span></p>
         <p class="hint">Price source: ${state.source === "live" ? "CoinGecko API (live)" : FALLBACK_LABEL}
           ${state.quotedAt ? "· quoted " + new Date(state.quotedAt).toLocaleTimeString() : ""} · Data by CoinGecko API</p>`;
    return due;
  }
  function renderAll() {
    renderMenu(); renderTokens();
    const t = totals();
    $("subtotal").textContent = formatIDR(t.subtotal);
    $("discountAmt").textContent = "−" + formatIDR(t.discount);
    $("totalIdr").textContent = formatIDR(t.total);
    renderQuote();
  }

  async function refreshPrices() {
    const key = $("apiKey").value.trim(); // runtime only; never persisted
    const ids = TOKENS.map((t) => t.cgId).join(",");
    const url = "https://api.coingecko.com/api/v3/simple/price?ids=" + ids +
      "&vs_currencies=idr,usd&include_24hr_change=true&include_last_updated_at=true";
    $("priceStatus").textContent = "Fetching live IDR prices from CoinGecko API…";
    try {
      const headers = key ? { "x-cg-demo-api-key": key } : {};
      const res = await fetch(url, { headers });
      if (!res.ok) throw new Error("HTTP " + res.status + (res.status === 429 ? " (rate limited — paste a Demo key or wait)" : ""));
      const json = await res.json();
      let ok = 0;
      TOKENS.forEach((t) => { const v = json[t.cgId]; if (v && v.idr > 0) { state.prices[t.cgId] = v; ok++; } });
      if (!ok) throw new Error("No IDR prices in response");
      state.source = "live"; state.quotedAt = Date.now();
      $("sourceBadge").textContent = "LIVE CoinGecko IDR prices";
      $("sourceBadge").className = "badge live";
      $("priceStatus").textContent = "Live: " + ok + "/" + TOKENS.length + " tokens priced in IDR by CoinGecko API at " +
        new Date(state.quotedAt).toLocaleTimeString() + ". Data by CoinGecko API.";
    } catch (e) {
      state.source = "fallback";
      $("sourceBadge").textContent = "FALLBACK prices — not live";
      $("sourceBadge").className = "badge fallback";
      $("priceStatus").textContent = "Live refresh failed (" + e.message + "). Showing " + FALLBACK_LABEL +
        " — do not accept payment on fallback prices without checking a live quote.";
    }
    renderAll();
  }

  function loadReceipts() { try { return JSON.parse(localStorage.getItem("kasirtoken.receipts") || "[]"); } catch { return []; } }
  function saveReceipt(r) {
    const all = loadReceipts();
    const i = all.findIndex((x) => x.orderId === r.orderId);
    if (i >= 0) all[i] = r; else all.unshift(r);
    localStorage.setItem("kasirtoken.receipts", JSON.stringify(all.slice(0, 50)));
    renderReceipts();
  }
  function renderReceipts() {
    const all = loadReceipts();
    $("receipts").innerHTML = all.length ? all.map((r) =>
      `<div class="receipt"><strong>${r.orderId}</strong> · ${formatIDR(r.totalIdr)} → ${r.amountStr} ${r.symbol}
       <span class="badge ${r.status === "finalized" ? "live" : "soft"}">${r.status}</span>
       <span class="hint">${r.source} · ${new Date(r.createdAt).toLocaleString()}</span>
       ${r.signature ? `<div class="mono small">sig ${r.signature}</div>` : ""}</div>`).join("")
      : `<p class="hint">No receipts yet — create a payment QR.</p>`;
  }

  function createQr() {
    const { total } = totals(), p = state.prices[state.token.cgId];
    const due = p ? tokenAmountDue(total, p.idr, state.token.decimals) : null;
    const recipient = $("recipient").value.trim();
    try {
      if (!due) throw new Error("Total is Rp0 — add items first");
      state.reference = generateReference();
      const url = buildSolanaPayUrl({
        recipient, amountStr: due.amountStr, mint: state.token.mint,
        reference: state.reference,
        label: ($("shopName").value.trim() || "KasirToken").slice(0, 24),
        message: state.orderId + " " + formatIDR(total),
        memo: state.orderId,
      });
      const { size } = drawQr($("qrCanvas"), url);
      $("payUrl").value = url;
      $("qrAmount").textContent = due.amountStr + " " + state.token.symbol + "  ·  " + formatIDR(total);
      $("qrRef").textContent = "reference: " + state.reference;
      $("qrStatus").textContent = "QR ready (" + size + "×" + size + " modules, generated locally). " +
        (recipient === DEMO_RECIPIENT ? "⚠ Demo recipient — do not pay this QR. " : "") +
        "Customer scans with a Solana wallet; the app does not sign anything.";
      state.currentReceipt = { orderId: state.orderId, totalIdr: total, amountStr: due.amountStr,
        symbol: state.token.symbol, mint: state.token.mint, recipient, reference: state.reference,
        source: state.source === "live" ? "CoinGecko live" : "FALLBACK", status: "awaiting payment",
        createdAt: Date.now(), signature: null };
      saveReceipt(state.currentReceipt);
      const started = Date.now();
      clearInterval(state.timer);
      const tick = () => {
        const left = QUOTE_TTL_SEC - quoteAgeSec(started, Date.now());
        $("quoteTimer").textContent = left > 0
          ? "Quote lock: " + left + "s left — re-create QR after expiry if prices moved."
          : "⚠ Quote expired — refresh prices and create a new QR before accepting payment.";
      };
      tick(); state.timer = setInterval(tick, 1000);
      newOrder();
    } catch (e) { $("qrStatus").textContent = "⚠ " + e.message; }
  }

  async function verifySignature() {
    const sig = $("signature").value.trim(), box = $("verifyResult");
    if (!isValidSignature(sig)) { box.innerHTML = `<p class="bad">⚠ Not a valid 64-byte base58 signature.</p>`; return; }
    box.innerHTML = "<p>Calling getSignatureStatuses…</p>";
    try {
      const res = await fetch($("rpcUrl").value, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSignatureStatuses",
          params: [[sig], { searchTransactionHistory: true }] }),
      });
      const json = await res.json();
      if (json.error) throw new Error("RPC error " + json.error.code + ": " + json.error.message);
      const r = parseSignatureStatus(json.result);
      const good = r.state === "finalized" || r.state === "confirmed";
      box.innerHTML = `<p class="${good ? "good" : r.state === "failed" ? "bad" : "warn"}">
        ${r.state === "finalized" ? "✅ FINALIZED" : r.state.toUpperCase()} — ${r.detail}
        ${r.slot != null ? "· RPC slot " + r.slot : ""}</p>`;
      if (state.currentReceipt && good) {
        state.currentReceipt.status = r.state; state.currentReceipt.signature = sig;
        saveReceipt(state.currentReceipt);
      }
    } catch (e) { box.innerHTML = `<p class="bad">⚠ Verification failed: ${e.message}. Try the other RPC endpoint.</p>`; }
  }

  $("customIdr").oninput = renderAll; $("discountPct").oninput = renderAll;
  $("clearCart").onclick = () => { state.cart.forEach((i) => i.qty = 0); $("customIdr").value = 0; renderAll(); };
  $("refreshPrices").onclick = refreshPrices;
  $("createQr").onclick = createQr;
  $("verifySig").onclick = verifySignature;
  $("demoRecipient").onclick = () => { $("recipient").value = DEMO_RECIPIENT; };
  $("copyUrl").onclick = async () => { if ($("payUrl").value) { await navigator.clipboard.writeText($("payUrl").value); $("qrStatus").textContent = "Solana Pay URL copied."; } };
  $("clearReceipts").onclick = () => { localStorage.removeItem("kasirtoken.receipts"); renderReceipts(); };
  $("exportReceipts").onclick = () => {
    const blob = new Blob([JSON.stringify(loadReceipts(), null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = "kasirtoken-receipts.json"; a.click(); URL.revokeObjectURL(a.href);
  };

  newOrder(); renderAll(); renderReceipts();
  // Demo-ready first paint: demo recipient + QR on labelled fallback prices,
  // then try a live CoinGecko refresh (failure keeps the FALLBACK label).
  $("recipient").value = DEMO_RECIPIENT;
  createQr();
  refreshPrices();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { TOKENS, FALLBACK, MENU, DEMO_RECIPIENT, QUOTE_TTL_SEC,
    cartTotals, tokenAmountDue, formatTokenAmount, formatIDR, formatPriceIDR,
    quoteAgeSec, quoteExpired, base58Encode, base58Decode, isValidSolanaAddress,
    isValidSignature, generateReference, buildSolanaPayUrl, parseSignatureStatus,
    qrMatrix, qrDataCapacity, qrCodewords, rsGenerator, rsRemainder, gfMul };
}
