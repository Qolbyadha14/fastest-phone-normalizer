// Fastest Phone Normalizer — make.fun entry.
// main.ts is the one-line shim the bounty rules prescribe for keeping a
// main.mjs (Node strips types from main.ts at every start, at a cost that
// grows with the file); all the work lives here. Node.js standard library
// only, deterministic: no network, no random, no clock.
//
// Method: read the whole input once as bytes and answer every line in a
// single left-to-right pass, allocating nothing per line. Digits are
// collected as ASCII bytes into a reused 64-byte scratch (a line holds at
// most 64 characters); noise bytes are skipped where they stand and the
// one allowed + is validated in place. The first letter or # starts the
// extension tail, which is checked byte by byte against the five markers
// (longest first, so "extension" and "ext." are not misread as "ext" plus
// junk) and dropped. A line that is certainly INVALID — a character that
// is no noise, a second or late +, a tail that is no extension — is
// abandoned at once and the rest of it skipped with a native search for
// the next LF.
//
// The 46 calling codes live in two packed tables, one per code length:
// entry = (national-length mask << 2) | (trunk-0 flag << 1) | Italy flag,
// 0 when the digits name no code of the table. The mask makes the length
// test one shift and one and, which also covers Nigeria's non-contiguous
// 8-or-10. No code of the table begins with another, so trying the
// two-digit table before the three-digit one cannot misread a code; +1 is
// the first-digit branch. Answers are written as bytes into a preallocated
// buffer that doubles only if a test of mostly empty lines outgrows it.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir).find((f) => f.endsWith('.in'));
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

// Packed calling-code tables (see header). Two-digit codes, then
// three-digit codes; +1 is handled by its own branch below. Examples:
// Italy 39 -> lengths 6-11, no trunk, keeps a leading 0: 16129;
// Nigeria 234 -> lengths 8 and 10 (not 9), trunk 0: 5122.
const T2 = new Int32Array(100);
const T3 = new Int32Array(1000);
for (const [code, entry] of [
  [20, 7170], [27, 2050], [30, 4096], [31, 2050], [32, 3074], [33, 2050],
  [34, 2048], [39, 16129], [40, 2050], [41, 2050], [44, 6146], [45, 1024],
  [46, 3586], [47, 1024], [48, 2048], [49, 16130], [51, 3074], [52, 4096],
  [55, 12290], [56, 2048], [60, 7170], [61, 2050], [64, 7170], [65, 1024],
  [66, 3074], [81, 6146], [82, 7170], [84, 6146], [86, 12290], [90, 4098],
  [91, 4098], [92, 6146], [94, 2050],
  [212, 2050], [234, 5122], [254, 2050], [351, 2048], [353, 3586],
  [380, 2050], [420, 2048], [852, 1024], [886, 3074], [966, 2050],
  [971, 3074], [972, 3074],
]) (code < 100 ? T2 : T3)[code] = entry;

let out = Buffer.allocUnsafe(n + 65536);
let o = 0;
const d = new Uint8Array(64); // digit bytes of the current line
let i = 0;

while (i < n) {
  if (o + 24 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2);
    out.copy(bigger);
    out = bigger;
  }
  let nd = 0; // digits collected
  let plus = 0;
  let bad = 0;

  // Number part, up to LF, a bad byte, or the extension tail.
  while (i < n) {
    const c = buf[i];
    if (c >= 48 && c <= 57) { d[nd++] = c; i++; }
    else if (c === 10) { i++; break; }
    else if (c === 32 || c === 9 || c === 45 || c === 46 || c === 47 ||
             c === 40 || c === 41) i++; // noise: space tab - . / ( )
    else if (c === 43) { // +
      if (plus || nd) {
        bad = 1;
        const j = buf.indexOf(10, i);
        i = j < 0 ? n : j + 1;
        break;
      }
      plus = 1; i++;
    } else if (c === 13) { // CR, only as half of a CRLF line end
      if (i + 1 >= n || buf[i + 1] === 10) { i += i + 1 < n ? 2 : 1; break; }
      bad = 1;
      const j = buf.indexOf(10, i);
      i = j < 0 ? n : j + 1;
      break;
    } else if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 35) {
      // Extension tail from i to the line end e (CR of CRLF excluded).
      let j = buf.indexOf(10, i);
      if (j < 0) j = n;
      let e = j;
      if (e > i && buf[e - 1] === 13) e--;
      let p = i;
      let ok = 0;
      if (c === 35 || (c | 32) === 120) { p = i + 1; ok = 1; } // # or x
      else if (p + 2 < e && (buf[p] | 32) === 101 && (buf[p + 1] | 32) === 120 &&
               (buf[p + 2] | 32) === 116) { // ext...
        p += 3; ok = 1;
        if (p < e && buf[p] === 46) p++; // ext.
        else if (p + 5 < e && (buf[p] | 32) === 101 && (buf[p + 1] | 32) === 110 &&
                 (buf[p + 2] | 32) === 115 && (buf[p + 3] | 32) === 105 &&
                 (buf[p + 4] | 32) === 111 && (buf[p + 5] | 32) === 110) p += 6; // extension
      }
      if (ok) {
        while (p < e && (buf[p] === 32 || buf[p] === 9)) p++;
        let cnt = 0;
        while (p < e && buf[p] >= 48 && buf[p] <= 57) { p++; cnt++; }
        while (p < e && (buf[p] === 32 || buf[p] === 9)) p++;
        if (cnt < 1 || cnt > 6 || p !== e) ok = 0;
      }
      if (!ok) bad = 1;
      i = j < n ? j + 1 : n;
      break;
    } else {
      bad = 1;
      const j = buf.indexOf(10, i);
      i = j < 0 ? n : j + 1;
      break;
    }
  }

  // Prefix, calling code, trunk, length, first digit — on the scratch.
  let start = -1, codeLen = 0, nat = -1, natLen = 0, valid = 0;
  if (!bad && nd > 0) {
    if (plus) start = 0;
    else if (nd >= 2 && d[0] === 48 && d[1] === 48) start = 2; // 00
    else if (nd >= 3 && d[0] === 48 && d[1] === 49 && d[2] === 49) start = 3; // 011
    else if (d[0] === 48) start = -1; // trunk 0, no country named
    else if (nd === 10 && d[0] >= 50) { // North American national number
      out[o++] = 43; out[o++] = 49;
      for (let k = 0; k < 10; k++) out[o++] = d[k];
      out[o++] = 10;
      continue;
    } else start = 0;

    if (start >= 0 && nd > start) {
      let entry = 0;
      if (d[start] === 49) { entry = 4096; codeLen = 1; } // +1, length 10
      else if (nd - start >= 2 &&
               (entry = T2[(d[start] - 48) * 10 + d[start + 1] - 48])) codeLen = 2;
      else if (nd - start >= 3 &&
               (entry = T3[(d[start] - 48) * 100 + (d[start + 1] - 48) * 10 +
                           d[start + 2] - 48])) codeLen = 3;
      if (entry) {
        nat = start + codeLen;
        natLen = nd - nat;
        if ((entry & 2) && natLen > 0 && d[nat] === 48) { nat++; natLen--; }
        // natLen bound first: JS shift counts wrap modulo 32, and no
        // national number in the table is longer than 11 digits.
        if (natLen > 0 && natLen < 12 && ((entry >> 2) >> natLen) & 1) {
          const f = d[nat];
          if (codeLen === 1 ? f >= 50 : f !== 48 || (entry & 1)) valid = 1;
        }
      }
    }
  }

  if (valid) {
    out[o++] = 43; // +
    for (let k = start; k < start + codeLen; k++) out[o++] = d[k];
    for (let k = nat; k < nd; k++) out[o++] = d[k];
    out[o++] = 10;
  } else {
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10; // INVALID
  }
}

mkdirSync(outDir, { recursive: true });
writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', out.subarray(0, o));
