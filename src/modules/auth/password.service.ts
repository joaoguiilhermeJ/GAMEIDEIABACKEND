import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { argon2id, hash, verify } from 'argon2';

@Injectable()
export class PasswordService {
  private active = 0;

  private async limited<T>(operation: () => Promise<T>): Promise<T> {
    // Argon2 is memory-intensive; reject overload instead of queuing unbounded
    // work that can exhaust the memory of the public API instance.
    if (this.active >= 2) throw new ServiceUnavailableException();
    this.active++;
    try {
      return await operation();
    } finally {
      this.active--;
    }
  }

  hash(password: string): Promise<string> {
    return this.limited(() => hash(password, { type: argon2id }));
  }

  verify(encodedHash: string, password: string): Promise<boolean> {
    return this.limited(() => verify(encodedHash, password));
  }
}
