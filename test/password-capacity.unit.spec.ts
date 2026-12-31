import { hash, verify } from 'argon2';
import { PasswordService } from '../src/modules/auth/password.service';

jest.mock('argon2', () => ({
  argon2id: 2,
  hash: jest.fn(),
  verify: jest.fn(),
}));

it('limita conjuntamente hash e verify e libera capacidade após sucesso ou falha', async () => {
  let release!: (value: string) => void;
  let fail!: (reason: Error) => void;
  jest.mocked(hash).mockImplementationOnce(
    () =>
      new Promise<string>((resolve) => {
        release = resolve;
      }),
  );
  jest.mocked(verify).mockImplementationOnce(
    () =>
      new Promise<boolean>((_, reject) => {
        fail = reject;
      }),
  );
  const service = new PasswordService();
  const first = service.hash('test-only');
  const second = service.verify('encoded', 'test-only');
  const secondResult = expect(second).rejects.toThrow('internal test failure');
  await expect(service.hash('overload')).rejects.toMatchObject({ status: 503 });
  expect(hash).toHaveBeenCalledTimes(1);
  release('encoded');
  await expect(first).resolves.toBe('encoded');
  jest.mocked(hash).mockResolvedValueOnce('new-encoded');
  await expect(service.hash('next')).resolves.toBe('new-encoded');
  fail(new Error('internal test failure'));
  await secondResult;
  jest.mocked(verify).mockResolvedValueOnce(true);
  await expect(service.verify('encoded', 'next')).resolves.toBe(true);
});
