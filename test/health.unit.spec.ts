import 'reflect-metadata';
import { HealthController } from '../src/modules/health/health.controller';

it('retorna o contrato de liveness sem depender de serviços externos', () => {
  expect(new HealthController().getHealth()).toEqual({ status: 'ok' });
});
