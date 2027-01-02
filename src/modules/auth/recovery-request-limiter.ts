import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'node:crypto';

const WINDOW_MS = 15 * 60_000;
const MAX_ENTRIES = 10_000;
const MAX_REQUESTS = 3;

@Injectable()
export class RecoveryRequestLimiter {
  private readonly entries = new Map<
    string,
    { expires: number; count: number }
  >();

  /** Applies equally to existing and unknown emails, across IPs on this instance. */
  allow(email: string): boolean {
    const now = Date.now();
    const key = createHash('sha256').update(email).digest('hex');
    const current = this.entries.get(key);
    if (current && current.expires > now) {
      if (current.count >= MAX_REQUESTS) return false;
      current.count++;
      return true;
    }
    if (this.entries.size >= MAX_ENTRIES) {
      for (const [entryKey, entry] of this.entries) {
        if (entry.expires <= now) this.entries.delete(entryKey);
      }
      if (this.entries.size >= MAX_ENTRIES)
        throw new ServiceUnavailableException();
    }
    this.entries.set(key, { expires: now + WINDOW_MS, count: 1 });
    return true;
  }
}
