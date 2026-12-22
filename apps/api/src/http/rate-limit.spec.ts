import { HttpException } from '@nestjs/common';
import { FixedWindowRateLimiter } from './rate-limit.js';

describe('FixedWindowRateLimiter', () => {
  it('allows requests under the limit and rejects the next one', () => {
    const limiter = new FixedWindowRateLimiter(2, 60_000);
    limiter.hit('token-a', 1_000);
    limiter.hit('token-a', 1_100);
    expect(() => limiter.hit('token-a', 1_200)).toThrow(HttpException);
  });

  it('tracks keys separately and resets after the window', () => {
    const limiter = new FixedWindowRateLimiter(1, 1_000);
    limiter.hit('ip-1', 1_000);
    expect(() => limiter.hit('ip-1', 1_500)).toThrow(HttpException);
    limiter.hit('ip-2', 1_500);
    limiter.hit('ip-1', 2_100);
  });
});
