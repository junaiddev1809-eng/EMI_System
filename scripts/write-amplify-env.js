const fs = require('fs');
const path = require('path');
const {
  RUNTIME_FILE,
  collectAmplifyEnv,
  serializeAmplifyEnv
} = require('../lib/amplifyEnv');

const rootDir = path.join(__dirname, '..');
const values = collectAmplifyEnv(process.env);

fs.writeFileSync(
  path.join(rootDir, '.env.production'),
  serializeAmplifyEnv(values),
  { encoding: 'utf8', mode: 0o600 }
);
fs.writeFileSync(
  path.join(rootDir, RUNTIME_FILE),
  `${JSON.stringify(values, null, 2)}\n`,
  { encoding: 'utf8', mode: 0o600 }
);

console.log('Wrote Amplify runtime environment file');
