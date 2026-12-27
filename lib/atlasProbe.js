const dns = require('dns');
const tls = require('tls');
const { MongoClient } = require('mongodb');
const { atlasHostFromUri, ensureAtlasDns, isSrvUri } = require('./atlasDns');
const { atlasConnectOptions } = require('./atlasConnect');
const { sanitizeStartupError } = require('./startup');

const PROBE_TIMEOUT_MS = 4000;
const CACHE_MS = 30000;

let cachedProbe = null;
let cachedAt = 0;

function tlsHandshake(host) {
  return new Promise((resolve) => {
    const socket = tls.connect({
      host,
      port: 27017,
      servername: host,
      family: 4,
      timeout: PROBE_TIMEOUT_MS
    }, () => {
      const result = {
        tls: socket.authorized ? 'ok' : 'unauthorized',
        protocol: socket.getProtocol() || ''
      };
      socket.end();
      resolve(result);
    });

    socket.on('error', (error) => {
      resolve({ tls: sanitizeStartupError(error) });
    });
    socket.on('timeout', () => {
      socket.destroy();
      resolve({ tls: 'timeout' });
    });
  });
}

async function resolveProbeHost(uri) {
  const host = atlasHostFromUri(uri);
  if (!isSrvUri(uri)) return host;

  await ensureAtlasDns(uri);
  const records = await dns.promises.resolveSrv(`_mongodb._tcp.${host}`);
  if (!records.length) {
    throw new Error('Atlas SRV lookup returned no hosts');
  }
  return records[0].name;
}

async function probeAtlasHello(uri) {
  const client = new MongoClient(uri, atlasConnectOptions(uri, undefined, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
    maxPoolSize: 1
  }));

  try {
    await client.connect();
    const hello = await client.db('admin').command({ hello: 1 });
    return hello?.ok === 1 ? 'ok' : 'unexpected';
  } catch (error) {
    return sanitizeStartupError(error);
  } finally {
    try {
      await client.close();
    } catch (closeError) {
      console.error('Atlas hello probe close failed:', closeError.message);
    }
  }
}

async function probeAtlasNetwork(uri) {
  if (!uri || !String(uri).includes('mongodb.net')) {
    return { dns: 'skipped', tls: 'skipped', hello: 'skipped' };
  }

  try {
    const host = await resolveProbeHost(uri);
    const handshake = await tlsHandshake(host);
    const hello = handshake.tls === 'ok' ? await probeAtlasHello(uri) : 'skipped';
    return {
      dns: 'ok',
      tls: handshake.tls,
      protocol: handshake.protocol,
      hello
    };
  } catch (error) {
    return {
      dns: sanitizeStartupError(error),
      tls: 'skipped',
      hello: 'skipped'
    };
  }
}

async function getCachedAtlasProbe(uri) {
  const now = Date.now();
  if (cachedProbe && now - cachedAt < CACHE_MS) {
    return cachedProbe;
  }

  cachedProbe = await probeAtlasNetwork(uri);
  cachedAt = now;
  return cachedProbe;
}

module.exports = {
  probeAtlasNetwork,
  getCachedAtlasProbe
};
