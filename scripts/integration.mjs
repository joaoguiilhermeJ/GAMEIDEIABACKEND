import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { URL } from 'node:url';

const require = createRequire(import.meta.url);
const prismaPackagePath = require.resolve('prisma/package.json');
const prismaCli = join(
  dirname(prismaPackagePath),
  require(prismaPackagePath).bin.prisma,
);

const url = new URL(
  process.env.TEST_DATABASE_URL ||
    'postgresql://spaw_test:spaw_test@127.0.0.1:55432/spaw_test',
);
if (
  !['postgres:', 'postgresql:'].includes(url.protocol) ||
  !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
  url.pathname !== '/spaw_test' ||
  url.search
) {
  throw new Error('Use PostgreSQL local com banco dedicado spaw_test.');
}

const env = {
  ...process.env,
  TEST_DATABASE_URL: url.href,
  DATABASE_URL_UNPOOLED: url.href,
};
for (const args of [
  [prismaCli, 'migrate', 'deploy'],
  [
    require.resolve('jest/bin/jest'),
    '--runInBand',
    '--testMatch',
    '**/*.integration.spec.ts',
  ],
]) {
  const result = spawnSync(process.execPath, args, { env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
