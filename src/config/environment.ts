import { isIP } from 'node:net';

const environments = ['development', 'test', 'production'] as const;
type NodeEnvironment = (typeof environments)[number];

export interface CloudinaryEnvironment {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export interface Environment {
  NODE_ENV: NodeEnvironment;
  HOST: string;
  PORT: number;
  CORS_ORIGINS: string[];
  TRUST_PROXY_CIDRS: string[];
  DATABASE_URL: string;
  JWT_SECRET: string;
  RAWG_API_KEY: string | null;
  cloudinary: CloudinaryEnvironment | null;
}

function isEnvironment(value: unknown): value is NodeEnvironment {
  return environments.some((environment) => environment === value);
}

function parseUrl(value: unknown): URL | undefined {
  if (typeof value !== 'string') return;
  try {
    return new URL(value);
  } catch {
    return;
  }
}

function validateCloudinary(
  input: Record<string, unknown>,
): CloudinaryEnvironment | null {
  const cloudName = input.CLOUDINARY_CLOUD_NAME;
  const apiKey = input.CLOUDINARY_API_KEY;
  const apiSecret = input.CLOUDINARY_API_SECRET;

  if (
    [cloudName, apiKey, apiSecret].every(
      (value) => value === undefined || value === '',
    )
  ) {
    return null;
  }

  if (
    typeof cloudName !== 'string' ||
    !/^[a-zA-Z0-9_-]+$/.test(cloudName) ||
    typeof apiKey !== 'string' ||
    !/^\d+$/.test(apiKey) ||
    typeof apiSecret !== 'string' ||
    !/^[!-~]+$/.test(apiSecret)
  ) {
    throw new Error(
      'Preencha CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY e CLOUDINARY_API_SECRET com valores válidos.',
    );
  }

  return { cloudName, apiKey, apiSecret };
}

export function validateEnvironment(
  input: Record<string, unknown>,
): Environment {
  const nodeEnv = input.NODE_ENV ?? 'development';
  if (!isEnvironment(nodeEnv)) throw new Error('NODE_ENV inválido.');

  const host = input.HOST ?? '127.0.0.1';
  if (typeof host !== 'string' || !host.trim())
    throw new Error('HOST inválido.');

  const port = Number(input.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT deve estar entre 1 e 65535.');
  }

  const origins = String(input.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (
    origins.some((origin) => {
      const url = parseUrl(origin);
      return (
        !url ||
        !['http:', 'https:'].includes(url.protocol) ||
        origin !== url.origin
      );
    })
  ) {
    throw new Error('CORS_ORIGINS deve conter origens HTTP(S) exatas.');
  }

  const trustedProxies = String(input.TRUST_PROXY_CIDRS ?? '')
    .split(',')
    .map((proxy) => proxy.trim())
    .filter(Boolean);
  if (
    trustedProxies.some((proxy) => {
      const [address, prefix, ...extra] = proxy.split('/');
      const family = isIP(address);
      return (
        !family ||
        extra.length > 0 ||
        (prefix !== undefined &&
          (!/^\d+$/.test(prefix) ||
            Number(prefix) < 1 ||
            Number(prefix) > (family === 4 ? 32 : 128)))
      );
    })
  ) {
    throw new Error(
      'TRUST_PROXY_CIDRS deve conter IPs ou redes CIDR explícitas.',
    );
  }

  const databaseUrl = input.DATABASE_URL;
  const database = parseUrl(databaseUrl);
  if (
    typeof databaseUrl !== 'string' ||
    !database?.hostname ||
    !['postgres:', 'postgresql:'].includes(database.protocol) ||
    database.pathname.length <= 1
  ) {
    throw new Error('DATABASE_URL deve apontar para um banco PostgreSQL.');
  }

  const jwtSecret = input.JWT_SECRET;
  if (
    typeof jwtSecret !== 'string' ||
    Buffer.byteLength(jwtSecret.trim()) < 32
  ) {
    throw new Error('JWT_SECRET deve ter no mínimo 32 bytes.');
  }

  return {
    NODE_ENV: nodeEnv,
    HOST: host,
    PORT: port,
    CORS_ORIGINS: origins,
    TRUST_PROXY_CIDRS: trustedProxies,
    DATABASE_URL: databaseUrl,
    JWT_SECRET: jwtSecret,
    RAWG_API_KEY:
      typeof input.RAWG_API_KEY === 'string'
        ? input.RAWG_API_KEY.trim() || null
        : null,
    cloudinary: validateCloudinary(input),
  };
}
