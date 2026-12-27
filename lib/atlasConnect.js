const { assertMongoUri } = require('./mongoUri');
const { ensureAtlasDns, isSrvUri, buildStandardAtlasUri } = require('./atlasDns');

function isAtlasUri(uri) {
  return /mongodb\.net/i.test(String(uri || ''));
}

function atlasConnectOptions(uri, dbName, overrides = {}) {
  const options = {
    dbName,
    family: 4,
    autoSelectFamily: false,
    serverSelectionTimeoutMS: 15000,
    connectTimeoutMS: 15000,
    maxIdleTimeMS: 60000,
    maxPoolSize: 5,
    ...overrides
  };

  if (isAtlasUri(uri)) {
    options.tls = true;
  }

  return options;
}

async function disconnectQuietly(mongoose) {
  try {
    await mongoose.disconnect();
  } catch (disconnectError) {
    console.error('MongoDB disconnect before Atlas fallback failed:', disconnectError.message);
  }
}

async function connectWithAtlasFallback(mongoose, uri, dbName) {
  const mongoUri = assertMongoUri(uri);
  await ensureAtlasDns(mongoUri);

  const attempts = [
    {
      label: mongoUri.startsWith('mongodb+srv://') ? 'srv' : 'standard',
      uri: mongoUri,
      options: atlasConnectOptions(mongoUri, dbName)
    }
  ];

  if (isAtlasUri(mongoUri) && isSrvUri(mongoUri)) {
    attempts.push({
      label: 'srv-default-sockets',
      uri: mongoUri,
      options: atlasConnectOptions(mongoUri, dbName, {
        family: undefined,
        autoSelectFamily: undefined
      })
    });
  }

  let lastError = null;
  for (const attempt of attempts) {
    try {
      await mongoose.connect(attempt.uri, attempt.options);
      return attempt.label;
    } catch (error) {
      lastError = error;
      await disconnectQuietly(mongoose);
    }
  }

  if (isAtlasUri(mongoUri) && isSrvUri(mongoUri)) {
    const standardUri = await buildStandardAtlasUri(mongoUri);
    try {
      await mongoose.connect(standardUri, atlasConnectOptions(standardUri, dbName, {
        family: undefined,
        autoSelectFamily: undefined
      }));
      return 'standard-fallback';
    } catch (error) {
      lastError = error;
      await disconnectQuietly(mongoose);
    }
  }

  throw lastError;
}

module.exports = {
  isAtlasUri,
  atlasConnectOptions,
  connectWithAtlasFallback
};
