const crypto = require('crypto');
const prisma = require('../config/prisma');

// Logged-out JWTs live in the blacklisted_tokens table (replaces Redis).
// Only a SHA-256 hash is stored, so the table can't be used to replay sessions.
const hashToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

const blockToken = async (token, exp) => {
  // Tokens without an exp claim are kept for 7 days.
  const expiresAt = exp
    ? new Date(exp * 1000)
    : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const tokenHash = hashToken(token);

  await prisma.blacklistedToken.upsert({
    where: { tokenHash },
    create: { tokenHash, expiresAt },
    update: { expiresAt }
  });

  // Postgres has no TTL, so prune expired rows on each logout.
  await prisma.blacklistedToken.deleteMany({ where: { expiresAt: { lt: new Date() } } });
};

const isTokenBlocked = async (token) => {
  const row = await prisma.blacklistedToken.findFirst({
    where: { tokenHash: hashToken(token), expiresAt: { gt: new Date() } },
    select: { tokenHash: true }
  });
  return Boolean(row);
};

module.exports = { blockToken, isTokenBlocked, hashToken };
