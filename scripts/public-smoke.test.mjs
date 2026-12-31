import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import process from 'node:process';
import { test } from 'node:test';
import { URL } from 'node:url';

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn('bash', ['scripts/public-smoke.sh', ...args], {
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, output }));
  });
}

test('rejects unsafe destinations and unconfirmed writes before any request', async () => {
  for (const args of [
    ['--base', 'https://user:secret@example.org/api/v1'],
    ['--base', 'http://example.org/api/v1'],
    ['--base', 'https://example.org/api/v1?secret=hidden'],
    ['--base', 'https://example.org/api/v1#fragment'],
    ['--base', 'https://example.org/api/v1', '--write'],
    [
      '--base',
      'https://example.org/api/v1',
      '--write',
      '--confirm-write',
      'https://wrong.example/api/v1',
    ],
    ['--base', 'https://example.org/api/v1', '--avatar', '/tmp/image.png'],
  ]) {
    const result = await run(args);
    assert.equal(result.code, 1);
    assert.match(result.output, /^FAIL /);
    assert.doesNotMatch(result.output, /secret|hidden/);
  }
});

test('read mode only uses GET/OPTIONS, validates CORS and hides response bodies', async () => {
  const requests = [];
  const sentinel = 'PRIVATE_RESPONSE_SENTINEL';
  let brokenHealth = false;
  let redirectHealth = false;
  let corsOverride = {};
  const server = createServer((req, res) => {
    requests.push({ method: req.method, url: req.url });
    const url = new URL(req.url, 'http://localhost');
    if (redirectHealth && url.pathname === '/api/v1/health') {
      res.writeHead(302, { Location: '/should-never-follow' }).end(sentinel);
      return;
    }
    if (req.headers.origin === 'http://localhost:3000') {
      res.setHeader(
        'Access-Control-Allow-Origin',
        corsOverride.origin ?? req.headers.origin,
      );
      res.setHeader(
        'Access-Control-Allow-Methods',
        corsOverride.methods ?? 'GET,POST,PATCH,DELETE',
      );
      res.setHeader(
        'Access-Control-Allow-Headers',
        corsOverride.headers ?? 'authorization,content-type',
      );
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    let code = 200;
    let body;
    switch (url.pathname) {
      case '/api/v1/health':
        body = brokenHealth ? { secret: sentinel } : { status: 'ok' };
        break;
      case '/api/v1/health/ready':
        body = { status: 'ok', database: 'up' };
        break;
      case '/api/v1/games':
      case '/api/v1/developers':
      case '/api/v1/posts':
        if (url.searchParams.get('page') === '0') {
          code = 400;
          body = { statusCode: 400, message: 'Bad Request' };
        } else {
          body = {
            items: [],
            pagination: {
              page: 1,
              pageSize: 1,
              totalItems: 0,
              totalPages: 0,
            },
          };
        }
        break;
      case '/api/v1/auth/me':
        code = 401;
        body = { statusCode: 401, message: 'Unauthorized' };
        break;
      default:
        code = 404;
        body = { statusCode: 404, message: 'Not Found' };
    }
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const base = `http://127.0.0.1:${server.address().port}/api/v1`;
    for (const args of [
      ['--base', base, '--write'],
      ['--base', base, '--write', '--confirm-write', `${base}/wrong`],
    ]) {
      assert.equal((await run(args)).code, 1);
    }
    assert.equal(requests.length, 0);
    const result = await run(['--base', base]);
    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /PASS database readiness/);
    assert.match(result.output, /PASS CORS denied origin/);
    assert.match(result.output, /SKIP RAWG/);
    assert.match(result.output, /SKIP writes/);
    assert.ok(requests.length >= 12);
    assert.ok(
      requests.every(({ method }) => ['GET', 'OPTIONS'].includes(method)),
    );
    assert.ok(!requests.some(({ url }) => url.includes('/games/search')));
    for (const override of [
      { origin: 'http://localhost:3000.evil.example' },
      { headers: 'authorization' },
      { headers: 'x-authorization,content-type' },
      { methods: 'GET,POST,XPATCH,DELETE' },
    ]) {
      corsOverride = override;
      const rejectedCors = await run(['--base', base]);
      assert.equal(rejectedCors.code, 1);
      assert.match(rejectedCors.output, /FAIL CORS .*response headers/);
      assert.ok(!rejectedCors.output.includes(sentinel));
      assert.ok(!rejectedCors.output.includes('evil.example'));
    }
    corsOverride = {};
    brokenHealth = true;
    const failed = await run(['--base', base]);
    assert.equal(failed.code, 1);
    assert.match(failed.output, /response contract/);
    assert.ok(!failed.output.includes(sentinel));
    brokenHealth = false;
    redirectHealth = true;
    const redirected = await run(['--base', base]);
    assert.equal(redirected.code, 1);
    assert.ok(!redirected.output.includes(sentinel));
    assert.ok(!requests.some(({ url }) => url === '/should-never-follow'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
