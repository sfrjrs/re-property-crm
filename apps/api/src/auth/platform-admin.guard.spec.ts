import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { PlatformAdminGuard } from './platform-admin.guard.js';
import type { SupabaseService } from '../supabase/supabase.service.js';

function contextWithUser(user: { accessToken: string } | undefined) {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('PlatformAdminGuard', () => {
  it('allows a platform admin', async () => {
    const supabase = {
      forUser: () => ({
        rpc: async () => ({ data: true, error: null }),
      }),
    } as unknown as SupabaseService;
    const guard = new PlatformAdminGuard(supabase);

    await expect(
      guard.canActivate(contextWithUser({ accessToken: 'token' })),
    ).resolves.toBe(true);
  });

  it('returns 403 when the caller is not a platform admin', async () => {
    const supabase = {
      forUser: () => ({
        rpc: async () => ({ data: false, error: null }),
      }),
    } as unknown as SupabaseService;
    const guard = new PlatformAdminGuard(supabase);

    await expect(
      guard.canActivate(contextWithUser({ accessToken: 'token' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
