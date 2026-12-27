const fs = require('fs');
const path = require('path');
const { collectAmplifyEnv, serializeAmplifyEnv } = require('../lib/amplifyEnv');

const outputPath = path.join(__dirname, '..', '.env.production');
const contents = serializeAmplifyEnv(collectAmplifyEnv(process.env));

fs.writeFileSync(outputPath, contents, { encoding: 'utf8', mode: 0o600 });
console.log('Wrote Amplify runtime environment file');
