const { assertMongoUri } = require('./mongoUri');
const { ensureAtlasDns, isSrvUri, buildStandardAtlasUri } = require('./atlasDns');

function isAtlasUri(uri) {
  return /mongodb\.net/i.test(String(uri || ''));
}

function atlasConnectOptions(uri, dbName) {
  const options = {
    dbName,
    family: 4,
    autoSelectFamily: false,
    serverSelectionTimeoutMS: 15000,
    connectTimeoutMS: 15000,
    maxIdleTimeMS: 60000,
    maxPoolSize: 5
  };

  if (isAtlasUri(uri)) {
    options.tls = true;
  }

  return options;
}

async function connectWithAtlasFallback(mongoose, uri, dbName) {
  const mongoUri = assertMongoUri(uri);
  await ensureAtlasDns(mongoUri);

  try {
    await mongoose.connect(mongoUri, atlasConnectOptions(mongoUri, dbName));
    return mongoUri.startsWith('mongodb+srv://') ? 'srv' : 'standard';
  } catch (firstError) {
    if (!isAtlasUri(mongoUri) || !isSrvUri(mongoUri)) {
      throw firstError;
    }

    try {
      await mongoose.disconnect();
    } catch (disconnectError) {
      console.error('MongoDB disconnect before Atlas fallback failed:', disconnectError.message);
    }

    const standardUri = await buildStandardAtlasUri(mongoUri);
    await mongoose.connect(standardUri, atlasConnectOptions(standardUri, dbName));
    return 'standard-fallback';
  }
}

module.exports = {
  isAtlasUri,
  atlasConnectOptions,
  connectWithAtlasFallback
};
