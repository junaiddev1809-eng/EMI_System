const dns = require('dns');
const { assertMongoUri } = require('./mongoUri');

function atlasHostFromUri(uri) {
  const value = assertMongoUri(uri);
  const withoutScheme = value.replace(/^mongodb(\+srv)?:\/\//i, '');
  const at = withoutScheme.lastIndexOf('@');
  const hostPart = at >= 0 ? withoutScheme.slice(at + 1) : withoutScheme;
  const host = hostPart.split('/')[0].split('?')[0].split(',')[0].split(':')[0];
  if (!host) throw new Error('Could not read Atlas host from MongoDB URI');
  return host;
}

function isSrvUri(uri) {
  return /^mongodb\+srv:\/\//i.test(String(uri || ''));
}

async function resolveWithPublicDns(lookup) {
  try {
    return await lookup();
  } catch (error) {
    if (error.code === 'ECONNREFUSED' || error.code === 'ETIMEOUT' || error.code === 'ENOTFOUND') {
      dns.setServers(['8.8.8.8', '1.1.1.1']);
      return lookup();
    }
    throw error;
  }
}

async function ensureAtlasDns(uri) {
  if (!uri || !String(uri).includes('mongodb.net') || !isSrvUri(uri)) return;

  const srvName = `_mongodb._tcp.${atlasHostFromUri(uri)}`;
  await resolveWithPublicDns(() => dns.promises.resolveSrv(srvName));
}

function parseAtlasSrvUri(uri) {
  const value = assertMongoUri(uri);
  if (!isSrvUri(value)) {
    throw new Error('Expected an Atlas mongodb+srv URI');
  }

  const parsed = new URL(value.replace(/^mongodb\+srv:\/\//i, 'https://'));
  if (!parsed.hostname) {
    throw new Error('Could not read Atlas host from MongoDB URI');
  }

  return {
    username: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    hostname: parsed.hostname,
    database: parsed.pathname.replace(/^\//, ''),
    searchParams: parsed.searchParams
  };
}

function parseAtlasTxt(records) {
  const text = (records || []).map((parts) => parts.join('')).join('&');
  return new URLSearchParams(text);
}

function assembleStandardAtlasUri({
  username,
  password,
  hosts,
  database,
  replicaSet,
  authSource,
  extraParams
}) {
  if (!Array.isArray(hosts) || hosts.length === 0) {
    throw new Error('Atlas SRV lookup returned no hosts');
  }

  const auth = username
    ? `${encodeURIComponent(username)}:${encodeURIComponent(password || '')}@`
    : '';
  const hostList = hosts.map((host) => `${host.name}:${host.port || 27017}`).join(',');
  const params = new URLSearchParams(extraParams || '');
  params.set('tls', 'true');
  params.set('ssl', 'true');
  params.set('authSource', authSource || params.get('authSource') || 'admin');
  if (replicaSet) params.set('replicaSet', replicaSet);

  const dbPath = database ? `/${database}` : '/';
  return `mongodb://${auth}${hostList}${dbPath}?${params.toString()}`;
}

async function buildStandardAtlasUri(srvUri) {
  const parsed = parseAtlasSrvUri(srvUri);
  await ensureAtlasDns(srvUri);

  const [srvRecords, txtRecords] = await Promise.all([
    resolveWithPublicDns(() => dns.promises.resolveSrv(`_mongodb._tcp.${parsed.hostname}`)),
    resolveWithPublicDns(() => dns.promises.resolveTxt(parsed.hostname)).catch(() => [])
  ]);
  const txt = parseAtlasTxt(txtRecords);

  return assembleStandardAtlasUri({
    username: parsed.username,
    password: parsed.password,
    hosts: srvRecords,
    database: parsed.database,
    replicaSet: txt.get('replicaSet'),
    authSource: parsed.searchParams.get('authSource') || txt.get('authSource') || 'admin',
    extraParams: parsed.searchParams
  });
}

module.exports = {
  atlasHostFromUri,
  isSrvUri,
  ensureAtlasDns,
  parseAtlasSrvUri,
  parseAtlasTxt,
  assembleStandardAtlasUri,
  buildStandardAtlasUri
};
