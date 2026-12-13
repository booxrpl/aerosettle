import crypto from "crypto";

const XRPL_ALPHABET =
  "rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz";
const XRPL_ED25519_SEED_PREFIX = Buffer.from([0x01, 0xe1, 0x4b]);
const XRPL_ACCOUNT_ID_PREFIX = Buffer.from([0x00]);
const ED25519_PKCS8_PREFIX = Buffer.from(
  "302e020100300506032b657004220420",
  "hex"
);

export interface GeneratedXrplWallet {
  familySeed: string;
  classicAddress: string;
  publicKey: string;
  algorithm: "ed25519";
}

function sha256(data: Buffer): Buffer {
  return crypto.createHash("sha256").update(data).digest();
}

function doubleSha256(data: Buffer): Buffer {
  return sha256(sha256(data));
}

function rotl32(x: number, n: number): number {
  return ((x << n) | (x >>> (32 - n))) >>> 0;
}

/**
 * Pure-TypeScript RIPEMD-160 implementation so XRPL account ID derivation
 * never fails on OpenSSL 3 runtimes where legacy ripemd160 may be disabled.
 */
export function ripemd160(data: Buffer): Buffer {
  const r1 = [
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 7, 4, 13, 1, 10, 6,
    15, 3, 12, 0, 9, 5, 2, 14, 11, 8, 3, 10, 14, 4, 9, 15, 8, 1, 2, 7, 0, 6,
    13, 11, 5, 12, 1, 9, 11, 10, 0, 8, 12, 4, 13, 3, 7, 15, 14, 5, 6, 2, 4, 0,
    5, 9, 7, 12, 2, 10, 14, 1, 3, 8, 11, 6, 15, 13,
  ];
  const r2 = [
    5, 14, 7, 0, 9, 2, 11, 4, 13, 6, 15, 8, 1, 10, 3, 12, 6, 11, 3, 7, 0, 13,
    5, 10, 14, 15, 8, 12, 4, 9, 1, 2, 15, 5, 1, 3, 7, 14, 6, 9, 11, 8, 12, 2,
    10, 0, 4, 13, 8, 6, 4, 1, 3, 11, 15, 0, 5, 12, 2, 13, 9, 7, 10, 14, 12, 15,
    10, 4, 1, 5, 8, 7, 6, 2, 13, 14, 0, 3, 9, 11,
  ];
  const s1 = [
    11, 14, 15, 12, 5, 8, 7, 9, 11, 13, 14, 15, 6, 7, 9, 8, 7, 6, 8, 13, 11, 9,
    7, 15, 7, 12, 15, 9, 11, 7, 13, 12, 11, 13, 6, 7, 14, 9, 13, 15, 14, 8, 13,
    6, 5, 12, 7, 5, 11, 12, 14, 15, 14, 15, 9, 8, 9, 14, 5, 6, 8, 6, 5, 12, 9,
    15, 5, 11, 6, 8, 13, 12, 5, 12, 13, 14, 11, 8, 5, 6,
  ];
  const s2 = [
    8, 9, 9, 11, 13, 15, 15, 5, 7, 7, 8, 11, 14, 14, 12, 6, 9, 13, 15, 7, 12, 8,
    9, 11, 7, 7, 12, 7, 6, 15, 13, 11, 9, 7, 15, 11, 8, 6, 6, 14, 12, 13, 5, 14,
    13, 13, 7, 5, 15, 5, 8, 11, 14, 14, 6, 14, 6, 9, 12, 9, 12, 5, 15, 8, 8, 5,
    12, 9, 12, 5, 14, 6, 8, 13, 6, 5, 15, 13, 11, 11,
  ];

  const msgLen = data.length;
  const padLen = ((msgLen + 8) >>> 6) * 64 + 64;
  const padded = Buffer.alloc(padLen);
  data.copy(padded);
  padded[msgLen] = 0x80;
  const bitLen = BigInt(msgLen) * 8n;
  padded.writeUInt32LE(Number(bitLen & 0xffffffffn), padLen - 8);
  padded.writeUInt32LE(Number((bitLen >> 32n) & 0xffffffffn), padLen - 4);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;

  const f = (j: number, x: number, y: number, z: number): number => {
    if (j < 16) return (x ^ y ^ z) >>> 0;
    if (j < 32) return ((x & y) | (~x & z)) >>> 0;
    if (j < 48) return ((x | ~y) ^ z) >>> 0;
    if (j < 64) return ((x & z) | (y & ~z)) >>> 0;
    return (x ^ (y | ~z)) >>> 0;
  };

  const k1 = (j: number): number => {
    if (j < 16) return 0x00000000;
    if (j < 32) return 0x5a827999;
    if (j < 48) return 0x6ed9eba1;
    if (j < 64) return 0x8f1bbcdc;
    return 0xa953fd4e;
  };

  const k2 = (j: number): number => {
    if (j < 16) return 0x50a28be6;
    if (j < 32) return 0x5c4dd124;
    if (j < 48) return 0x6d703ef3;
    if (j < 64) return 0x7a6d76e9;
    return 0x00000000;
  };

  const x = new Array<number>(16);
  for (let offset = 0; offset < padLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      x[i] = padded.readUInt32LE(offset + i * 4);
    }

    let al = h0;
    let bl = h1;
    let cl = h2;
    let dl = h3;
    let el = h4;

    let ar = h0;
    let br = h1;
    let cr = h2;
    let dr = h3;
    let er = h4;

    for (let j = 0; j < 80; j++) {
      let tl = (al + f(j, bl, cl, dl) + x[r1[j]] + k1(j)) >>> 0;
      tl = (rotl32(tl, s1[j]) + el) >>> 0;
      al = el;
      el = dl;
      dl = rotl32(cl, 10);
      cl = bl;
      bl = tl;

      let tr = (ar + f(79 - j, br, cr, dr) + x[r2[j]] + k2(j)) >>> 0;
      tr = (rotl32(tr, s2[j]) + er) >>> 0;
      ar = er;
      er = dr;
      dr = rotl32(cr, 10);
      cr = br;
      br = tr;
    }

    const t = (h1 + cl + dr) >>> 0;
    h1 = (h2 + dl + er) >>> 0;
    h2 = (h3 + el + ar) >>> 0;
    h3 = (h4 + al + br) >>> 0;
    h4 = (h0 + bl + cr) >>> 0;
    h0 = t;
  }

  const out = Buffer.alloc(20);
  out.writeUInt32LE(h0, 0);
  out.writeUInt32LE(h1, 4);
  out.writeUInt32LE(h2, 8);
  out.writeUInt32LE(h3, 12);
  out.writeUInt32LE(h4, 16);
  return out;
}

export function base58EncodeXrpl(buf: Buffer): string {
  if (buf.length === 0) return "";
  let num = BigInt("0x" + buf.toString("hex"));
  let out = "";
  while (num > 0n) {
    out = XRPL_ALPHABET[Number(num % 58n)] + out;
    num /= 58n;
  }
  for (let i = 0; i < buf.length && buf[i] === 0; i++) {
    out = XRPL_ALPHABET[0] + out;
  }
  return out;
}

export function base58DecodeXrpl(str: string): Buffer {
  if (!str) return Buffer.alloc(0);
  let num = 0n;
  for (const ch of str) {
    const idx = XRPL_ALPHABET.indexOf(ch);
    if (idx === -1) {
      throw new Error(`Invalid XRPL Base58 character: ${ch}`);
    }
    num = num * 58n + BigInt(idx);
  }
  let hex = num.toString(16);
  if (hex.length % 2 !== 0) hex = "0" + hex;
  const body = num === 0n ? Buffer.alloc(0) : Buffer.from(hex, "hex");
  let leadingZeros = 0;
  for (let i = 0; i < str.length && str[i] === XRPL_ALPHABET[0]; i++) {
    leadingZeros++;
  }
  return Buffer.concat([Buffer.alloc(leadingZeros), body]);
}

export function base58CheckEncodeXrpl(payload: Buffer): string {
  const checksum = doubleSha256(payload).subarray(0, 4);
  return base58EncodeXrpl(Buffer.concat([payload, checksum]));
}

export function base58CheckDecodeXrpl(encoded: string): Buffer {
  const raw = base58DecodeXrpl(encoded.trim());
  if (raw.length < 5) {
    throw new Error("Invalid Base58Check length");
  }
  const payload = raw.subarray(0, raw.length - 4);
  const checksum = raw.subarray(raw.length - 4);
  const expected = doubleSha256(payload).subarray(0, 4);
  if (!crypto.timingSafeEqual(checksum, expected)) {
    throw new Error("Invalid XRPL Base58Check checksum");
  }
  return payload;
}

/**
 * Derives a valid XRPL Ed25519 family seed (`sEd...`), 33-byte public key (`ED...`),
 * and classic address (`r...`) from a 16-byte entropy buffer.
 */
export function deriveXrplWalletFromEntropy(
  entropy: Buffer
): GeneratedXrplWallet {
  if (entropy.length !== 16) {
    throw new Error("XRPL family seed entropy must be exactly 16 bytes.");
  }

  const familySeed = base58CheckEncodeXrpl(
    Buffer.concat([XRPL_ED25519_SEED_PREFIX, entropy])
  );

  // XRPL Ed25519 private key = first 32 bytes of SHA-512(entropy)
  const rawPriv = crypto
    .createHash("sha512")
    .update(entropy)
    .digest()
    .subarray(0, 32);
  const pkcs8 = Buffer.concat([ED25519_PKCS8_PREFIX, rawPriv]);
  const privKey = crypto.createPrivateKey({
    key: pkcs8,
    format: "der",
    type: "pkcs8",
  });
  const spki = crypto.createPublicKey(privKey).export({
    format: "der",
    type: "spki",
  });
  const pub32 = spki.subarray(spki.length - 32);
  const pub33 = Buffer.concat([Buffer.from([0xed]), pub32]);

  const accountId = ripemd160(sha256(pub33));
  const classicAddress = base58CheckEncodeXrpl(
    Buffer.concat([XRPL_ACCOUNT_ID_PREFIX, accountId])
  );

  return {
    familySeed,
    classicAddress,
    publicKey: pub33.toString("hex").toUpperCase(),
    algorithm: "ed25519",
  };
}

/**
 * Generates a fresh cryptographically random non-custodial XRPL Ed25519 wallet.
 */
export function generateXrplEd25519Wallet(): GeneratedXrplWallet {
  return deriveXrplWalletFromEntropy(crypto.randomBytes(16));
}

/**
 * Validates and derives the classic r-address and public key from an Ed25519 family seed (`sEd...`).
 */
export function deriveAddressFromFamilySeed(familySeed: string): {
  classicAddress: string;
  publicKey: string;
  algorithm: "ed25519";
} {
  const payload = base58CheckDecodeXrpl(familySeed);
  if (
    payload.length !== 19 ||
    !payload.subarray(0, 3).equals(XRPL_ED25519_SEED_PREFIX)
  ) {
    throw new Error("Invalid XRPL Ed25519 family seed prefix or length.");
  }
  const entropy = payload.subarray(3, 19);
  const derived = deriveXrplWalletFromEntropy(entropy);
  return {
    classicAddress: derived.classicAddress,
    publicKey: derived.publicKey,
    algorithm: "ed25519",
  };
}
