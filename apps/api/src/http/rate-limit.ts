import { HttpException, HttpStatus } from '@nestjs/common';

interface Bucket {
  count: number;
  resetAt: number;
}

/** In-memory fixed window. Keys must not contain raw invite tokens. */
export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  hit(key: string, now = Date.now()): void {
    const current = this.buckets.get(key);
    if (!current || current.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return;
    }
    if (current.count >= this.limit) {
      throw new HttpException(
        'Too many sign-in requests. Try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    current.count += 1;
  }
}
