import { ServiceUnavailableException } from '@nestjs/common';
import type {
  RecoveryMessage,
  RecoveryMessageDelivery,
} from '../src/modules/auth/recovery-message-delivery';

// Only test code captures plaintext tokens. Production binds an unavailable provider.
export class FakeRecoveryDelivery implements RecoveryMessageDelivery {
  available = true;
  readonly messages: RecoveryMessage[] = [];
  readonly send = jest.fn(async (message: RecoveryMessage): Promise<void> => {
    this.messages.push(message);
  });

  assertAvailable(): void {
    if (!this.available) throw new ServiceUnavailableException();
  }
}
