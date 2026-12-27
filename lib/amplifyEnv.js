const REQUIRED_KEYS = [
  'MONGODB_URI',
  'SESSION_SECRET',
  'AUTH_EMAIL',
  'AUTH_PASSWORD'
];

const OPTIONAL_KEYS = [
  'MONGODB_DB_NAME'
];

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
    MONGODB_URI: String(env.MONGODB_URI).trim(),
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

module.exports = {
  REQUIRED_KEYS,
  collectAmplifyEnv,
  serializeAmplifyEnv
};
