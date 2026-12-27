const fs = require('fs');
const path = require('path');
const { assertMongoUri } = require('./mongoUri');

const REQUIRED_KEYS = [
  'MONGODB_URI',
  'SESSION_SECRET',
  'AUTH_EMAIL',
  'AUTH_PASSWORD'
];

const OPTIONAL_KEYS = [
  'MONGODB_DB_NAME'
];

const RUNTIME_FILE = 'amplify-runtime.json';

function encodeEnvValue(value) {
  return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function collectAmplifyEnv(env = process.env) {
  const missing = REQUIRED_KEYS.filter((key) => !String(env[key] || '').trim());
  if (missing.length) {
    throw new Error(`Missing Amplify environment variables: ${missing.join(', ')}`);
  }

  if (String(env.SESSION_SECRET).length < 32) {
    throw new Error('SESSION_SECRET must be at least 32 characters');
  }

  const values = {
    NODE_ENV: 'production',
    PORT: '3000',
    MONGODB_URI: assertMongoUri(env.MONGODB_URI),
    MONGODB_DB_NAME: String(env.MONGODB_DB_NAME || 'installment_manager_v2').trim(),
    SESSION_SECRET: String(env.SESSION_SECRET),
    AUTH_EMAIL: String(env.AUTH_EMAIL).trim(),
    AUTH_PASSWORD: String(env.AUTH_PASSWORD)
  };

  for (const key of OPTIONAL_KEYS) {
    if (env[key]) values[key] = String(env[key]).trim();
  }

  return values;
}

function serializeAmplifyEnv(values) {
  return `${Object.entries(values).map(([key, value]) => `${key}=${encodeEnvValue(value)}`).join('\n')}\n`;
}

function applyAmplifyRuntimeEnv(baseDir, env = process.env) {
  const filePath = path.join(baseDir, RUNTIME_FILE);
  if (!fs.existsSync(filePath)) return false;

  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Amplify runtime environment file is invalid');
  }

  for (const [key, value] of Object.entries(parsed)) {
    if (value == null) continue;
    env[key] = String(value);
  }

  env.AMPLIFY_RUNTIME = '1';
  env.PORT = '3000';
  env.NODE_ENV = 'production';
  return true;
}

function resolveListenPort(env = process.env) {
  if (env.AMPLIFY_RUNTIME === '1' || env.NODE_ENV === 'production') {
    return 3000;
  }
  return Number(env.PORT) || 3000;
}

module.exports = {
  REQUIRED_KEYS,
  RUNTIME_FILE,
  collectAmplifyEnv,
  serializeAmplifyEnv,
  applyAmplifyRuntimeEnv,
  resolveListenPort
};
