module.exports = function testDatabaseUrl(value) {
  const url = value && globalThis.URL.parse(value);
  if (
    !url ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    url.pathname !== '/spaw_test' ||
    url.search ||
    url.hash
  ) {
    throw new Error('Use PostgreSQL local com banco dedicado spaw_test.');
  }
  return url.href;
};
