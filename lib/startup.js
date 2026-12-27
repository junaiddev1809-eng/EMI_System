function sanitizeStartupError(error) {
  const parts = [
    error?.code,
    error?.message,
    error?.cause?.code,
    error?.cause?.message
  ].filter(Boolean);

  const unique = [];
  for (const part of parts) {
    const text = String(part);
    if (!unique.includes(text)) unique.push(text);
  }

  const message = unique.join(': ') || 'Startup failed';
  return message
    .replace(/mongodb(\+srv)?:\/\/[^\s"']*:[^\s"']*@[^\s"']+/gi, '[redacted]')
    .slice(0, 180);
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
