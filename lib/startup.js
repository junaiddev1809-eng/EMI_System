function redactSecrets(message) {
  return String(message)
    .replace(/mongodb(\+srv)?:\/\/[^\s"']*:[^\s"']*@[^\s"']+/gi, '[redacted]')
    .slice(0, 400);
}

function topologyServerErrors(error) {
  const reason = error?.reason || error?.cause;
  const servers = reason?.servers;
  if (!servers || typeof servers.forEach !== 'function') return [];

  const details = [];
  servers.forEach((description, address) => {
    const serverError = description?.error?.message || description?.error?.code;
    if (serverError) {
      details.push(`${address} ${serverError}`);
      return;
    }
    if (description?.type) {
      details.push(`${address} ${description.type}`);
    }
  });
  return details;
}

function sanitizeStartupError(error) {
  const parts = [
    error?.code,
    error?.message,
    error?.cause?.code,
    error?.cause?.message,
    error?.reason?.error?.message,
    ...topologyServerErrors(error)
  ].filter(Boolean);

  const unique = [];
  for (const part of parts) {
    const text = String(part);
    if (!unique.includes(text)) unique.push(text);
  }

  return redactSecrets(unique.join(': ') || 'Startup failed');
}

function healthPayload({ databaseReady, startupError, atlas }) {
  const payload = {
    status: databaseReady ? 'OK' : 'UNAVAILABLE',
    database: databaseReady ? 'connected' : 'unavailable',
    error: databaseReady ? undefined : (startupError || 'Database is starting'),
    timestamp: new Date()
  };

  if (!databaseReady && atlas) {
    payload.atlas = atlas;
  }

  return payload;
}

module.exports = {
  sanitizeStartupError,
  healthPayload
};
