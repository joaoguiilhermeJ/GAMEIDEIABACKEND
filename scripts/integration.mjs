import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { config } from 'dotenv';
import testDatabaseUrl from './test-database-url.cjs';

const require = createRequire(import.meta.url);
const prismaPackagePath = require.resolve('prisma/package.json');
const prismaCli = join(
  dirname(prismaPackagePath),
  require(prismaPackagePath).bin.prisma,
);

const local = config({ processEnv: {}, quiet: true });
if (local.error && local.error.code !== 'ENOENT') {
  throw new Error('Não foi possível ler o arquivo .env.');
}
const databaseUrl = testDatabaseUrl(
  (process.env.TEST_DATABASE_URL ?? local.parsed?.TEST_DATABASE_URL) ||
    'postgresql://spaw_test:spaw_test@127.0.0.1:55432/spaw_test',
);

const env = {
  ...process.env,
  TEST_DATABASE_URL: databaseUrl,
  DATABASE_URL: databaseUrl,
  DATABASE_URL_UNPOOLED: databaseUrl,
};
// Evita que dotenv/config da CLI substitua o destino já validado.
delete env.DOTENV_CONFIG_OVERRIDE;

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
