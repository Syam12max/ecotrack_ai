const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes, scryptSync } = require("node:crypto");
const {
  createAccessToken,
  hashPassword,
  needsPasswordRehash,
  verifyAccessToken,
  verifyPassword
} = require("../src/services/authService");

const originalJwtSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = "test-only-secret-with-more-than-32-characters";

test("password hashes are salted and verify only the matching password", async () => {
  const firstHash = await hashPassword("Test-password-for-EcoTrack-1!");
  const secondHash = await hashPassword("Test-password-for-EcoTrack-1!");

  assert.notEqual(firstHash, secondHash);
  assert.equal(await verifyPassword("Test-password-for-EcoTrack-1!", firstHash), true);
  assert.equal(await verifyPassword("wrong-password", firstHash), false);
  assert.equal(firstHash.includes("Test-password"), false);
  assert.equal(needsPasswordRehash(firstHash), false);
  assert.match(firstHash, /^bcrypt-sha256:\$2[aby]\$12\$/);
});

test("legacy scrypt hashes verify so successful sign-ins can migrate them", async () => {
  const password = "Legacy-password-for-EcoTrack-1!";
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024
  });
  const legacyHash = [
    "scrypt",
    32768,
    8,
    1,
    salt.toString("base64url"),
    derived.toString("base64url")
  ].join("$");

  assert.equal(await verifyPassword(password, legacyHash), true);
  assert.equal(await verifyPassword("wrong-password", legacyHash), false);
  assert.equal(needsPasswordRehash(legacyHash), true);
});

test("access tokens verify claims and reject tampering", () => {
  const token = createAccessToken("0123456789abcdef01234567", 2);
  const claims = verifyAccessToken(token);
  assert.equal(claims.sub, "0123456789abcdef01234567");
  assert.equal(claims.ver, 2);

  const [header, payload, signature] = token.split(".");
  const tampered = `${header}.${Buffer.from(JSON.stringify({ sub: "attacker" })).toString("base64url")}.${signature}`;
  assert.throws(() => verifyAccessToken(tampered), { status: 401 });
});

test("authentication does not fall back to a hard-coded JWT secret", () => {
  process.env.JWT_SECRET = "short";
  assert.throws(() => createAccessToken("0123456789abcdef01234567"), { status: 503 });
  process.env.JWT_SECRET = "test-only-secret-with-more-than-32-characters";
});

test.after(() => {
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalJwtSecret;
});
