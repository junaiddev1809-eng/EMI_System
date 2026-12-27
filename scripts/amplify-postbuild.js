const fs = require('fs');
const path = require('path');

const rootDir = path.join(__dirname, '..');
const outputDir = path.join(rootDir, '.amplify-hosting');
const computeDir = path.join(outputDir, 'compute', 'default');

const runtimeEntries = [
  'server.js',
  'seed.js',
  'package.json',
  'models',
  'lib',
  'public',
  'node_modules'
];

function copyEntry(name, required = true) {
  const source = path.join(rootDir, name);
  const destination = path.join(computeDir, name);
  if (!fs.existsSync(source)) {
    if (!required) return;
    throw new Error(`Missing required Amplify file: ${name}`);
  }
  fs.cpSync(source, destination, { recursive: true });
}

fs.rmSync(outputDir, { recursive: true, force: true });
fs.mkdirSync(computeDir, { recursive: true });

for (const entry of runtimeEntries) {
  copyEntry(entry);
}

copyEntry('.env.production', false);
copyEntry('amplify-runtime.json', false);

fs.copyFileSync(
  path.join(rootDir, 'deploy-manifest.json'),
  path.join(outputDir, 'deploy-manifest.json')
);

console.log('Amplify Hosting bundle written to .amplify-hosting');
