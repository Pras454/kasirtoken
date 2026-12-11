"use strict";
const assert = require("assert");
const { TOKENS, FALLBACK, MENU, cartTotals, tokenAmountDue, formatTokenAmount,
  formatIDR, quoteExpired, base58Encode, base58Decode, isValidSolanaAddress,
  isValidSignature, generateReference, buildSolanaPayUrl, parseSignatureStatus,
  qrMatrix, qrDataCapacity, qrCodewords, rsGenerator, rsRemainder } = require("./app.js");

/* tokens: real distinct mints, fallback price for every token */
assert.strictEqual(new Set(TOKENS.map((t) => t.cgId)).size, TOKENS.length);
TOKENS.forEach((t) => {
  assert.ok(FALLBACK[t.cgId] && FALLBACK[t.cgId].idr > 0, t.symbol + " fallback IDR");
  if (t.mint) assert.ok(isValidSolanaAddress(t.mint), t.symbol + " mint 32-byte base58");
});
assert.strictEqual(TOKENS.find((t) => t.symbol === "SOL").mint, null); // native SOL: no spl-token
assert.strictEqual(TOKENS.find((t) => t.symbol === "BONK").decimals, 5);

/* cart math */
const cart = MENU.map((m) => ({ ...m, qty: 0 }));
cart[0].qty = 2; cart[1].qty = 1; // 2×15.000 + 25.000
assert.deepStrictEqual(cartTotals(cart, 0, 0), { subtotal: 55000, discount: 0, total: 55000 });
assert.deepStrictEqual(cartTotals(cart, 5000, 10), { subtotal: 60000, discount: 6000, total: 54000 });
assert.strictEqual(cartTotals(cart, 0, 150).total, 0);          // discount clamped
assert.strictEqual(cartTotals([], -5000, 0).total, 0);          // negative custom clamped
assert.strictEqual(formatIDR(55000), "Rp55.000");
assert.strictEqual(formatIDR(1046910), "Rp1.046.910");

/* token amount: exact, ceil-to-decimals, never underpaid */
let due = tokenAmountDue(18383.88, 18383.88, 6);
assert.strictEqual(due.amountStr, "1"); assert.ok(Math.abs(due.overpayIdr) < 1e-6);
due = tokenAmountDue(55000, FALLBACK["usd-coin"].idr, 6);       // 55000/18383.88 = 2.99175…
assert.strictEqual(due.amountStr, "2.991752");
assert.ok(due.amount * FALLBACK["usd-coin"].idr >= 55000, "merchant never underpaid");
assert.ok(due.overpayIdr < FALLBACK["usd-coin"].idr / 1e6 + 1e-9, "overpay < 1 micro-USDC");
due = tokenAmountDue(55000, FALLBACK["bonk"].idr, 5);           // long-tail micro price
assert.ok(due.amount > 1e6 && !/e/i.test(due.amountStr), "BONK amount plain decimal, no exponent");
assert.strictEqual(tokenAmountDue(0, 100, 6), null);
assert.strictEqual(tokenAmountDue(1000, 0, 6), null);
assert.strictEqual(formatTokenAmount(0.1, 9), "0.1");
assert.strictEqual(formatTokenAmount(2, 6), "2");
/* price halving doubles token amount (monotonic sanity) */
assert.ok(Math.abs(tokenAmountDue(100000, 500, 6).amount - 2 * tokenAmountDue(100000, 1000, 6).amount) < 1e-9);
assert.strictEqual(quoteExpired(0, 121000, 120), true);
assert.strictEqual(quoteExpired(0, 60000, 120), false);

/* base58 round-trip + validation */
const bytes32 = Uint8Array.from({ length: 32 }, (_, i) => (i * 37 + 11) % 256);
assert.deepStrictEqual(Array.from(base58Decode(base58Encode(bytes32))), Array.from(bytes32));
assert.strictEqual(base58Encode(new Uint8Array(32)), "11111111111111111111111111111111");
assert.ok(isValidSolanaAddress("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"));
assert.ok(!isValidSolanaAddress("EPjFWdd5AufqSSqeM2qN1xzybap"));   // too short
assert.ok(!isValidSolanaAddress("0OIl-not-base58"));                                // forbidden chars
assert.ok(!isValidSolanaAddress(""));
const ref = generateReference((n) => Uint8Array.from({ length: n }, (_, i) => i + 1));
assert.ok(isValidSolanaAddress(ref), "reference is 32-byte base58");
assert.ok(isValidSignature(base58Encode(new Uint8Array(64).fill(7))));
assert.ok(!isValidSignature(ref)); // 32-byte reference is not a signature

/* Solana Pay URL shape */
const url = buildSolanaPayUrl({ recipient: "11111111111111111111111111111111", amountStr: "2.991752",
  mint: TOKENS[1].mint, reference: ref, label: "Warung Kopi Senja", message: "KT-ABC Rp55.000", memo: "KT-ABC" });
assert.ok(url.startsWith("solana:11111111111111111111111111111111?amount=2.991752&spl-token=EPjFWdd5"));
assert.ok(url.includes("&reference=" + ref) && url.includes("label=Warung%20Kopi%20Senja") && url.endsWith("memo=KT-ABC"));
const solUrl = buildSolanaPayUrl({ recipient: "11111111111111111111111111111111", amountStr: "0.052536", mint: null, reference: ref });
assert.ok(!solUrl.includes("spl-token"), "native SOL omits spl-token");
assert.throws(() => buildSolanaPayUrl({ recipient: "bad", amountStr: "1" }), /Recipient/);
assert.throws(() => buildSolanaPayUrl({ recipient: "11111111111111111111111111111111", amountStr: "1e-3" }), /Amount/);
assert.throws(() => buildSolanaPayUrl({ recipient: "11111111111111111111111111111111", amountStr: "0" }), /Amount/);

/* getSignatureStatuses interpretation (real response shapes) */
assert.strictEqual(parseSignatureStatus({ context: { slot: 480298412 }, value: [null] }).state, "not-found");
const fin = parseSignatureStatus({ context: { slot: 100 }, value: [{ slot: 99, confirmations: null, err: null, confirmationStatus: "finalized" }] });
assert.strictEqual(fin.state, "finalized"); assert.ok(fin.detail.includes("slot 99"));
assert.strictEqual(parseSignatureStatus({ context: { slot: 1 }, value: [{ slot: 1, confirmations: 3, err: null, confirmationStatus: "confirmed" }] }).state, "confirmed");
assert.strictEqual(parseSignatureStatus({ context: { slot: 1 }, value: [{ slot: 1, err: { InstructionError: [0, "Custom"] } }] }).state, "failed");
assert.strictEqual(parseSignatureStatus({}).state, "error");

/* QR: structure, format bits, full decode round-trip, RS syndromes */
function decodeQr(text) {
  const { version, size, mask, modules, functionModules } = qrMatrix(text);
  // finder pattern corners + timing + dark module
  assert.strictEqual(modules[0][0], 1); assert.strictEqual(modules[0][size - 1], 1); assert.strictEqual(modules[size - 1][0], 1);
  assert.strictEqual(modules[6][8], 1); assert.strictEqual(modules[6][9], 0);
  assert.strictEqual(modules[size - 8][8], 1);
  const maskBit = (x, y) => [ (x + y) % 2 === 0, y % 2 === 0, x % 3 === 0, (x + y) % 3 === 0,
    (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (x * y) % 2 + (x * y) % 3 === 0,
    ((x * y) % 2 + (x * y) % 3) % 2 === 0, ((x + y) % 2 + (x * y) % 3) % 2 === 0 ][mask];
  const bits = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, upward = ((right + 1) & 2) === 0, y = upward ? size - 1 - vert : vert;
      if (!functionModules[y][x]) bits.push(modules[y][x] ^ (maskBit(x, y) ? 1 : 0));
    }
  }
  const cw = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) cw.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  return { version, size, codewords: cw };
}
for (const payload of ["HELLO", url, solUrl, "KasirToken Rp55.000 — kopi tubruk ☕"]) {
  const { version, codewords } = decodeQr(payload);
  const bytes = Array.from(new TextEncoder().encode(payload));
  assert.deepStrictEqual(codewords, qrCodewords(bytes, version), "matrix carries exact codewords v" + version);
  // deinterleave and check payload + zero RS syndrome per block
  const cap = qrDataCapacity(version);
  const eccPerBlock = { 1:10,2:16,3:26,4:18,5:24,6:16,7:18,8:22,9:22,10:26,11:30,12:22,13:22,14:24,15:24,16:28,17:28,18:26,19:26,20:26 }[version];
  const numBlocks = Math.round((codewords.length - cap) / eccPerBlock);
  const shortLen = Math.floor(cap / numBlocks), longBlocks = cap % numBlocks;
  const blocks = Array.from({ length: numBlocks }, (_, i) => ({ data: [], ecc: [],
    len: shortLen + (i >= numBlocks - longBlocks ? 1 : 0) }));
  let k = 0;
  for (let i = 0; i < Math.max(...blocks.map((b) => b.len)); i++)
    blocks.forEach((b) => { if (i < b.len) b.data.push(codewords[k++]); });
  for (let i = 0; i < eccPerBlock; i++) blocks.forEach((b) => b.ecc.push(codewords[k++]));
  const gen = rsGenerator(eccPerBlock);
  blocks.forEach((b) => assert.deepStrictEqual(rsRemainder([...b.data, ...b.ecc], gen),
    new Array(eccPerBlock).fill(0), "RS syndrome zero"));
  const data = blocks.flatMap((b) => b.data);
  const bitStr = data.map((b) => b.toString(2).padStart(8, "0")).join("");
  assert.strictEqual(bitStr.slice(0, 4), "0100", "byte mode");
  const lenBits = version < 10 ? 8 : 16;
  assert.strictEqual(parseInt(bitStr.slice(4, 4 + lenBits), 2), bytes.length);
  const got = [];
  for (let i = 0; i < bytes.length; i++) got.push(parseInt(bitStr.slice(4 + lenBits + i * 8, 12 + lenBits + i * 8), 2));
  assert.deepStrictEqual(got, bytes, "payload round-trips");
}
assert.throws(() => qrMatrix("x".repeat(2000)), /too long/);

console.log("ALL TESTS PASS — cart, ceil token math, base58, Solana Pay URL,",
  "signature-status parsing, QR round-trip + RS syndromes (payload URL " + url.length + " chars, QR v" + qrMatrix(url).version + ")");
