const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const SESSION_COOKIE = 'im_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const BCRYPT_ROUNDS = 12;

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function validateLoginInput(body) {
  const email = normalizeEmail(body?.email);
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!email || !password) {
    return { error: 'Email and password are required' };
  }
  if (!email.includes('@') || email.length > 120) {
    return { error: 'Invalid email or password' };
  }
  if (password.length > 200) {
    return { error: 'Invalid email or password' };
  }

  return { values: { email, password } };
}

async function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

async function verifyPassword(password, passwordHash) {
  if (!password || !passwordHash) return false;
  return bcrypt.compare(password, passwordHash);
}

function signSession(email, secret, ttlMs = SESSION_TTL_MS) {
  if (!secret) throw new Error('SESSION_SECRET is required');
  const payload = Buffer.from(JSON.stringify({
    email: normalizeEmail(email),
    exp: Date.now() + ttlMs
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function verifySession(token, secret) {
  if (!token || !secret) return null;
  const parts = String(token).split('.');
  if (parts.length !== 2) return null;

  const [payload, signature] = parts;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length) return null;
  if (!crypto.timingSafeEqual(actualBuffer, expectedBuffer)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data?.email || !data?.exp || data.exp < Date.now()) return null;
    return { email: normalizeEmail(data.email), exp: data.exp };
  } catch (error) {
    return null;
  }
}

function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_TTL_MS,
    path: '/'
  };
}

function createRequireAuth(getSecret) {
  return function requireAuth(req, res, next) {
    const session = verifySession(req.cookies?.[SESSION_COOKIE], getSecret());
    if (!session) {
      return res.status(401).json({ error: 'Please sign in' });
    }
    req.user = session;
    next();
  };
}

module.exports = {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  normalizeEmail,
  validateLoginInput,
  hashPassword,
  verifyPassword,
  signSession,
  verifySession,
  sessionCookieOptions,
  createRequireAuth
};
