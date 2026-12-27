const dns = require('dns');

function atlasSrvHost(uri) {
  const host = String(uri).split('@')[1]?.split('/')[0];
  if (!host) throw new Error('Could not read Atlas host from MongoDB URI');
  return host;
}

async function ensureAtlasDns(uri) {
  if (!uri || !String(uri).includes('mongodb.net')) return;

  const srvName = `_mongodb._tcp.${atlasSrvHost(uri)}`;
  try {
    await dns.promises.resolveSrv(srvName);
  } catch (error) {
    if (error.code === 'ECONNREFUSED' || error.code === 'ETIMEOUT' || error.code === 'ENOTFOUND') {
      dns.setServers(['8.8.8.8', '1.1.1.1']);
      await dns.promises.resolveSrv(srvName);
      return;
    }
    throw error;
  }
}

module.exports = { ensureAtlasDns };
