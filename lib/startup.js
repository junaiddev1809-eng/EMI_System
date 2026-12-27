function sanitizeStartupError(error) {
  const message = String(error?.message || 'Startup failed');
  return message.replace(/mongodb(\+srv)?:\/\/[^\s]+/gi, '[redacted]').slice(0, 180);
}

function healthPayload({ databaseReady, startupError }) {
  return {
    status: databaseReady ? 'OK' : 'UNAVAILABLE',
    database: databaseReady ? 'connected' : 'unavailable',
    error: databaseReady ? undefined : (startupError || 'Database is starting'),
    timestamp: new Date()
  };
}

module.exports = {
  sanitizeStartupError,
  healthPayload
};
