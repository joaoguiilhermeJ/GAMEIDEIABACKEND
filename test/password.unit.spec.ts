import { PasswordService } from '../src/modules/auth/password.service';

it('gera hashes Argon2id com sal e verifica a senha', async () => {
  const service = new PasswordService();
  const password = 'a-test-password';
  const first = await service.hash(password);
  expect(first).toMatch(/^\$argon2id\$/);
  expect(await service.hash(password)).not.toBe(first);
  expect(await service.verify(first, password)).toBe(true);
  expect(await service.verify(first, 'another-password')).toBe(false);
});
