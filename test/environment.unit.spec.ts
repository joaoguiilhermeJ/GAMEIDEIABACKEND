import { validateEnvironment } from '../src/config/environment';

const valid = {
  DATABASE_URL: 'postgresql://localhost/spaw',
  JWT_SECRET: 'unit-test-secret-with-at-least-32-bytes',
};

describe('validateEnvironment', () => {
  it('aplica defaults e separa origens autorizadas', () => {
    expect(
      validateEnvironment({
        ...valid,
        CORS_ORIGINS: ' http://localhost:5173, https://spaw.example ',
      }),
    ).toMatchObject({
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: 3000,
      CORS_ORIGINS: ['http://localhost:5173', 'https://spaw.example'],
    });
  });

  it.each([
    [{ PORT: '65536' }, 'PORT'],
    [{ NODE_ENV: 'staging' }, 'NODE_ENV'],
    [{ CORS_ORIGINS: '*' }, 'CORS_ORIGINS'],
    [{ DATABASE_URL: 'https://spaw.example/db' }, 'DATABASE_URL'],
    [{ JWT_SECRET: 'short' }, 'JWT_SECRET'],
    [{ TRUST_PROXY_CIDRS: 'true' }, 'TRUST_PROXY_CIDRS'],
    [{ TRUST_PROXY_CIDRS: '1' }, 'TRUST_PROXY_CIDRS'],
    [{ TRUST_PROXY_CIDRS: '0.0.0.0/0' }, 'TRUST_PROXY_CIDRS'],
    [{ TRUST_PROXY_CIDRS: '::/0' }, 'TRUST_PROXY_CIDRS'],
    [{ TRUST_PROXY_CIDRS: '127.0.0.1/33' }, 'TRUST_PROXY_CIDRS'],
  ])('rejeita configuração inválida %j', (override, key) => {
    expect(() => validateEnvironment({ ...valid, ...override })).toThrow(key);
  });

  it('confia apenas em IPs e redes explícitas configuradas', () => {
    expect(validateEnvironment(valid).TRUST_PROXY_CIDRS).toEqual([]);
    expect(
      validateEnvironment({
        ...valid,
        TRUST_PROXY_CIDRS: '127.0.0.1, ::1/128,10.20.0.0/16',
      }).TRUST_PROXY_CIDRS,
    ).toEqual(['127.0.0.1', '::1/128', '10.20.0.0/16']);
  });
});

describe('configuração do Cloudinary', () => {
  it('mantém armazenamento desabilitado com as três variáveis vazias', () => {
    expect(
      validateEnvironment({
        ...valid,
        CLOUDINARY_CLOUD_NAME: '',
        CLOUDINARY_API_KEY: '',
        CLOUDINARY_API_SECRET: '',
      }).cloudinary,
    ).toBeNull();
  });

  it('valida a configuração completa', () => {
    expect(
      validateEnvironment({
        ...valid,
        CLOUDINARY_CLOUD_NAME: 'spaw-test',
        CLOUDINARY_API_KEY: '123456',
        CLOUDINARY_API_SECRET: 'secret-for-test',
      }).cloudinary,
    ).toEqual({
      cloudName: 'spaw-test',
      apiKey: '123456',
      apiSecret: 'secret-for-test',
    });
  });

  it.each([
    { CLOUDINARY_API_SECRET: 'must-not-appear-in-errors' },
    {
      CLOUDINARY_CLOUD_NAME: 'https://invalid.example',
      CLOUDINARY_API_KEY: '123456',
      CLOUDINARY_API_SECRET: 'must-not-appear-in-errors',
    },
    {
      CLOUDINARY_CLOUD_NAME: 'spaw-test',
      CLOUDINARY_API_KEY: 'invalid',
      CLOUDINARY_API_SECRET: 'must-not-appear-in-errors',
    },
  ])('rejeita configuração inválida sem revelar credenciais', (override) => {
    const validate = () => validateEnvironment({ ...valid, ...override });
    expect(validate).toThrow('CLOUDINARY_CLOUD_NAME');
    expect(validate).not.toThrow('must-not-appear-in-errors');
  });
});
