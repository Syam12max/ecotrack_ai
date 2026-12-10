const {
  createHash,
  createHmac,
  scrypt,
  timingSafeEqual
} = require("node:crypto");
const { promisify } = require("node:util");
const bcrypt = require("bcrypt");

const scryptAsync = promisify(scrypt);
const BCRYPT_PREFIX = "bcrypt-sha256:";
const BCRYPT_ROUNDS = 12;
const SCRYPT_OPTIONS = {
  N: 32768,
  r: 8,
  p: 1,
  maxmem: 64 * 1024 * 1024
};
const TOKEN_ISSUER = "ecotrack-ai";
const TOKEN_AUDIENCE = "ecotrack-web";
const TOKEN_LIFETIME_SECONDS = 8 * 60 * 60;

function createServiceError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw createServiceError(
      "Authentication is not configured. Set JWT_SECRET to at least 32 characters.",
      503
    );
  }
  return secret;
}

function assertAuthenticationConfigured() {
  getJwtSecret();
}

function base64UrlEncode(value) {
  return Buffer.from(value).toString("base64url");
}

function sign(input, secret) {
  return createHmac("sha256", secret).update(input).digest();
}

function createAccessToken(userId, authVersion = 0) {
  const secret = getJwtSecret();
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64UrlEncode(JSON.stringify({
    sub: String(userId),
    iss: TOKEN_ISSUER,
    aud: TOKEN_AUDIENCE,
    ver: authVersion,
    iat: now,
    exp: now + TOKEN_LIFETIME_SECONDS
  }));
  const input = `${header}.${payload}`;
  return `${input}.${sign(input, secret).toString("base64url")}`;
}

function verifyAccessToken(token) {
  if (typeof token !== "string" || token.length > 4096) {
    throw createServiceError("Authentication token is invalid or expired.", 401);
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    throw createServiceError("Authentication token is invalid or expired.", 401);
  }

  let header;
  let payload;
  let suppliedSignature;
  try {
    header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    suppliedSignature = Buffer.from(parts[2], "base64url");
  } catch {
    throw createServiceError("Authentication token is invalid or expired.", 401);
  }

  if (header.alg !== "HS256" || header.typ !== "JWT") {
    throw createServiceError("Authentication token is invalid or expired.", 401);
  }

  const expectedSignature = sign(`${parts[0]}.${parts[1]}`, getJwtSecret());
  if (suppliedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(suppliedSignature, expectedSignature)) {
    throw createServiceError("Authentication token is invalid or expired.", 401);
  }

  const now = Math.floor(Date.now() / 1000);
  if (
    typeof payload.sub !== "string" ||
    payload.iss !== TOKEN_ISSUER ||
    payload.aud !== TOKEN_AUDIENCE ||
    !Number.isInteger(payload.ver) ||
    !Number.isInteger(payload.iat) ||
    !Number.isInteger(payload.exp) ||
    payload.iat > now + 60 ||
    payload.exp <= now ||
    payload.exp - payload.iat > TOKEN_LIFETIME_SECONDS
  ) {
    throw createServiceError("Authentication token is invalid or expired.", 401);
  }

  return payload;
}

function bcryptInput(password) {
  return createHash("sha256").update(password, "utf8").digest("base64");
}

async function hashPassword(password) {
  const hash = await bcrypt.hash(bcryptInput(password), BCRYPT_ROUNDS);
  return `${BCRYPT_PREFIX}${hash}`;
}

async function verifyLegacyScryptPassword(password, passwordHash) {
  const [algorithm, n, r, p, saltValue, hashValue] = passwordHash.split("$");
  if (algorithm !== "scrypt" || !saltValue || !hashValue) return false;

  const cost = Number(n);
  const blockSize = Number(r);
  const parallelization = Number(p);
  if (
    !Number.isInteger(cost) || cost !== SCRYPT_OPTIONS.N ||
    !Number.isInteger(blockSize) || blockSize !== 8 ||
    !Number.isInteger(parallelization) || parallelization !== 1
  ) {
    return false;
  }

  const salt = Buffer.from(saltValue, "base64url");
  const storedHash = Buffer.from(hashValue, "base64url");
  if (salt.length !== 16 || storedHash.length !== 64) return false;

  const derivedKey = await scryptAsync(password, salt, storedHash.length, {
    ...SCRYPT_OPTIONS,
    N: cost,
    r: blockSize,
    p: parallelization
  });
  return timingSafeEqual(storedHash, derivedKey);
}

async function verifyPassword(password, passwordHash) {
  if (typeof passwordHash !== "string") return false;
  if (passwordHash.startsWith(BCRYPT_PREFIX)) {
    return bcrypt.compare(bcryptInput(password), passwordHash.slice(BCRYPT_PREFIX.length));
  }
  if (/^\$2[aby]\$\d\d\$/.test(passwordHash)) {
    return bcrypt.compare(password, passwordHash);
  }
  return verifyLegacyScryptPassword(password, passwordHash);
}

function needsPasswordRehash(passwordHash) {
  return typeof passwordHash !== "string" ||
    !passwordHash.startsWith(BCRYPT_PREFIX);
}

function safeUser(user) {
  return {
    id: String(user._id || user.id),
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt
  };
}

function normalizeEmail(value) {
  if (typeof value !== "string") return "";
  return value.trim().toLowerCase();
}

function isValidEmail(value) {
  return value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validatePassword(password) {
  return typeof password === "string" &&
    password.length >= 12 &&
    Buffer.byteLength(password, "utf8") <= 1024;
}

function constantTimeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");
  return leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer);
}

module.exports = {
  assertAuthenticationConfigured,
  constantTimeEqual,
  createAccessToken,
  hashPassword,
  isValidEmail,
  normalizeEmail,
  needsPasswordRehash,
  safeUser,
  validatePassword,
  verifyAccessToken,
  verifyPassword
};
