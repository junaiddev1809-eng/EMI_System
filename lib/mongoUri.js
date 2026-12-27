function stripWrappingQuotes(value) {
  const text = String(value || '').trim();
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'"))
  ) {
    return text.slice(1, -1).trim();
  }
  return text;
}

function normalizeMongoUri(value) {
  let uri = stripWrappingQuotes(value);
  if (/^MONGODB_URI=/i.test(uri)) {
    uri = stripWrappingQuotes(uri.slice('MONGODB_URI='.length));
  }
  return uri;
}

function assertMongoUri(value) {
  const uri = normalizeMongoUri(value);
  if (!/^mongodb(\+srv)?:\/\//i.test(uri)) {
    throw new Error('MONGODB_URI must start with mongodb:// or mongodb+srv://');
  }
  return uri;
}

module.exports = {
  normalizeMongoUri,
  assertMongoUri
};
