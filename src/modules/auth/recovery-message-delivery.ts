import { Injectable, ServiceUnavailableException } from '@nestjs/common';

export interface RecoveryMessage {
  email: string;
  token: string;
  expiresAt: Date;
}

export const RECOVERY_MESSAGE_DELIVERY = Symbol('RECOVERY_MESSAGE_DELIVERY');

export interface RecoveryMessageDelivery {
  /** Must fail before looking up an account when delivery is not configured. */
  assertAvailable(): void;
  send(message: RecoveryMessage): Promise<void>;
}

@Injectable()
export class UnavailableRecoveryMessageDelivery implements RecoveryMessageDelivery {
  assertAvailable(): never {
    throw new ServiceUnavailableException();
  }

  send(): Promise<never> {
    return Promise.reject(new ServiceUnavailableException());
  }
}
