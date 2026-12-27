const dns = require('dns');
const tls = require('tls');
const { atlasHostFromUri, ensureAtlasDns, isSrvUri } = require('./atlasDns');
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

async function probeAtlasNetwork(uri) {
  if (!uri || !String(uri).includes('mongodb.net')) {
    return { dns: 'skipped', tls: 'skipped' };
  }

  try {
    const host = await resolveProbeHost(uri);
    const handshake = await tlsHandshake(host);
    return {
      dns: 'ok',
      tls: handshake.tls,
      protocol: handshake.protocol
    };
  } catch (error) {
    return {
      dns: sanitizeStartupError(error),
      tls: 'skipped'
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
