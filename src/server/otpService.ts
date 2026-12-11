import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OTP_STORE_PATH = path.resolve(__dirname, '../../data/otp_challenges.json');

export const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
export const MAX_OTP_ATTEMPTS = 5;

// Never hardcode secrets; read from process.env or generate ephemeral CSPRNG secret
const OTP_HMAC_SECRET =
  process.env.OTP_HMAC_SECRET || crypto.randomBytes(32).toString('hex');

interface StoredOtpChallenge {
  uid: string;
  email: string;
  salt: string;
  otpHash: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
  consumed: boolean;
}

type OtpStoreMap = Record<string, StoredOtpChallenge>;

function readOtpStore(): OtpStoreMap {
  try {
    const dir = path.dirname(OTP_STORE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(OTP_STORE_PATH)) return {};
    const parsed = JSON.parse(fs.readFileSync(OTP_STORE_PATH, 'utf-8')) as OtpStoreMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeOtpStore(store: OtpStoreMap): void {
  const dir = path.dirname(OTP_STORE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(OTP_STORE_PATH, JSON.stringify(store, null, 2), 'utf-8');
}

function hashOtp(salt: string, uid: string, email: string, otp: string): string {
  return crypto
    .createHmac('sha256', OTP_HMAC_SECRET)
    .update(`${salt}:${uid}:${email.toLowerCase()}:${otp}`)
    .digest('hex');
}

export function getChallengeStatus(uid: string): {
  hasPendingChallenge: boolean;
  expiresAt: number | null;
  cooldownRemainingSeconds: number;
  attemptsRemaining: number;
} {
  const store = readOtpStore();
  const entry = store[uid];
  if (!entry || entry.consumed) {
    return {
      hasPendingChallenge: false,
      expiresAt: null,
      cooldownRemainingSeconds: 0,
      attemptsRemaining: MAX_OTP_ATTEMPTS,
    };
  }
  const now = Date.now();
  if (now > entry.expiresAt) {
    return {
      hasPendingChallenge: false,
      expiresAt: null,
      cooldownRemainingSeconds: 0,
      attemptsRemaining: MAX_OTP_ATTEMPTS,
    };
  }
  const cooldownMs = Math.max(0, OTP_RESEND_COOLDOWN_MS - (now - entry.lastSentAt));
  return {
    hasPendingChallenge: true,
    expiresAt: entry.expiresAt,
    cooldownRemainingSeconds: Math.ceil(cooldownMs / 1000),
    attemptsRemaining: Math.max(0, MAX_OTP_ATTEMPTS - entry.attempts),
  };
}

export function createOtpChallenge(
  uid: string,
  email: string
):
  | { ok: true; otpCode: string; expiresAt: number; cooldownSeconds: number }
  | { ok: false; retryAfterSeconds: number; error: string } {
  const store = readOtpStore();
  const existing = store[uid];
  const now = Date.now();

  if (existing && !existing.consumed && now - existing.lastSentAt < OTP_RESEND_COOLDOWN_MS) {
    const retryAfterSeconds = Math.ceil(
      (OTP_RESEND_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000
    );
    return {
      ok: false,
      retryAfterSeconds,
      error: `Please wait ${retryAfterSeconds} seconds before requesting another OTP.`,
    };
  }

  const otpCode = crypto.randomInt(100000, 1000000).toString();
  const salt = crypto.randomBytes(16).toString('hex');
  const normalizedEmail = email.trim().toLowerCase();
  const expiresAt = now + OTP_EXPIRY_MS;

  store[uid] = {
    uid,
    email: normalizedEmail,
    salt,
    otpHash: hashOtp(salt, uid, normalizedEmail, otpCode),
    expiresAt,
    lastSentAt: now,
    attempts: 0,
    consumed: false,
  };
  writeOtpStore(store);

  return {
    ok: true,
    otpCode,
    expiresAt,
    cooldownSeconds: Math.ceil(OTP_RESEND_COOLDOWN_MS / 1000),
  };
}

export function clearOtpChallenge(uid: string): void {
  const store = readOtpStore();
  if (store[uid]) {
    delete store[uid];
    writeOtpStore(store);
  }
}

export function verifyOtpChallenge(
  uid: string,
  email: string,
  candidateCode: string
):
  | { ok: true }
  | { ok: false; error: string; attemptsRemaining?: number; locked?: boolean } {
  const trimmed = candidateCode.trim();
  if (!/^\d{6}$/.test(trimmed)) {
    return {
      ok: false,
      error: 'Please enter a valid 6-digit verification code.',
    };
  }

  const store = readOtpStore();
  const entry = store[uid];
  const normalizedEmail = email.trim().toLowerCase();

  if (!entry || entry.consumed || entry.email !== normalizedEmail) {
    return {
      ok: false,
      locked: true,
      error: 'No active verification code found. Please request a new OTP.',
    };
  }

  if (Date.now() > entry.expiresAt) {
    delete store[uid];
    writeOtpStore(store);
    return {
      ok: false,
      locked: true,
      error: 'Verification code expired after 5 minutes. Please request a new OTP.',
    };
  }

  if (entry.attempts >= MAX_OTP_ATTEMPTS) {
    entry.consumed = true;
    writeOtpStore(store);
    return {
      ok: false,
      attemptsRemaining: 0,
      locked: true,
      error: 'Too many incorrect attempts. Please request a new OTP.',
    };
  }

  const expectedBuf = Buffer.from(entry.otpHash, 'hex');
  const candidateBuf = Buffer.from(
    hashOtp(entry.salt, uid, normalizedEmail, trimmed),
    'hex'
  );
  const matches =
    expectedBuf.length === candidateBuf.length &&
    crypto.timingSafeEqual(expectedBuf, candidateBuf);

  if (!matches) {
    entry.attempts += 1;
    const attemptsRemaining = Math.max(0, MAX_OTP_ATTEMPTS - entry.attempts);
    if (attemptsRemaining === 0) {
      entry.consumed = true;
    }
    store[uid] = entry;
    writeOtpStore(store);

    return {
      ok: false,
      attemptsRemaining,
      locked: attemptsRemaining === 0,
      error:
        attemptsRemaining === 0
          ? 'Too many incorrect OTP attempts. This code is now invalid—please request a new OTP.'
          : `Incorrect OTP code. ${attemptsRemaining} ${
              attemptsRemaining === 1 ? 'attempt' : 'attempts'
            } remaining.`,
    };
  }

  // Single-use: immediately consume and remove challenge
  delete store[uid];
  writeOtpStore(store);
  return { ok: true };
}
