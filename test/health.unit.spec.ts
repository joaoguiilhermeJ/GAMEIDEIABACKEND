import 'reflect-metadata';
import { HealthController } from '../src/modules/health/health.controller';
import { ReadinessService } from '../src/modules/health/readiness.service';

it('retorna o contrato de liveness sem depender de serviços externos', () => {
  const readiness = new ReadinessService({ $queryRaw: jest.fn() });
  expect(new HealthController(readiness).getHealth()).toEqual({ status: 'ok' });
});

it('verifica o banco, compartilha probes concorrentes e permite nova tentativa', async () => {
  const query = jest.fn().mockResolvedValue([{ value: 1 }]);
  const readiness = new ReadinessService({ $queryRaw: query });
  await expect(
    Promise.all([readiness.check(), readiness.check()]),
  ).resolves.toEqual([
    { status: 'ok', database: 'up' },
    { status: 'ok', database: 'up' },
  ]);
  expect(query).toHaveBeenCalledTimes(1);
  query.mockRejectedValueOnce(new Error('private connection string'));
  await expect(readiness.check()).rejects.toMatchObject({ status: 503 });
  await expect(readiness.check()).resolves.toEqual({
    status: 'ok',
    database: 'up',
  });
});

it('limita o tempo da resposta e não acumula probes durante indisponibilidade', async () => {
  jest.useFakeTimers();
  try {
    const query = jest.fn().mockImplementation(() => new Promise(() => {}));
    const readiness = new ReadinessService({ $queryRaw: query });
    const checks = Promise.allSettled([readiness.check(), readiness.check()]);
    await jest.advanceTimersByTimeAsync(4000);
    const results = await checks;
    expect(results).toEqual([
      expect.objectContaining({
        status: 'rejected',
        reason: expect.objectContaining({ status: 503 }),
      }),
      expect.objectContaining({
        status: 'rejected',
        reason: expect.objectContaining({ status: 503 }),
      }),
    ]);
    expect(query).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});
