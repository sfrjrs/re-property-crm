import {
  BadRequestException,
  ConflictException,
  HttpException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { User } from '@supabase/supabase-js';
import { InvitesService } from './invites.service.js';
import type { AuthUsersService } from '../auth/auth-users.service.js';
import type { SupabaseService } from '../supabase/supabase.service.js';

const TOKEN = 'invite-token';
const EMAIL = 'owner@example.com';

function pendingPreview() {
  return {
    status: 'pending',
    organizationName: 'Oak Street Homes',
    maskedEmail: 'o***@example.com',
  };
}

function user(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    email: EMAIL,
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as User;
}

describe('InvitesService.setupPassword', () => {
  function setup(options?: {
    preview?: Record<string, unknown>;
    email?: string | null;
    existing?: User | null;
    memberships?: boolean;
    acceptError?: { message: string } | null;
  }) {
    const preview = options?.preview ?? pendingPreview();
    const lookupRpc = vi.fn().mockResolvedValue({ data: preview, error: null });
    const acceptRpc = vi.fn().mockResolvedValue(
      options?.acceptError
        ? { data: null, error: options.acceptError }
        : {
            data: {
              organizationId: 'org-1',
              organizationName: 'Oak Street Homes',
            },
            error: null,
          },
    );
    const signInWithPassword = vi.fn().mockResolvedValue({
      data: {
        session: { access_token: 'user-jwt', user: { id: 'user-1' } },
        user: { id: 'user-1' },
      },
      error: null,
    });
    const inviteQuery = {
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data:
              options?.email === null
                ? null
                : { email: options?.email ?? EMAIL },
            error: null,
          }),
        }),
      }),
    };

    const supabase = {
      forAnon: () => ({
        rpc: lookupRpc,
        auth: { signInWithPassword },
      }),
      forAdmin: () => ({
        from: () => inviteQuery,
      }),
      forUser: () => ({
        rpc: acceptRpc,
      }),
    } as unknown as SupabaseService;

    const authUsers = {
      findByEmail: vi.fn().mockResolvedValue(options?.existing ?? null),
      hasOrganizationMembership: vi
        .fn()
        .mockResolvedValue(options?.memberships === true),
      createUserWithPassword: vi.fn().mockResolvedValue(
        user({ app_metadata: { password_established: true } }),
      ),
      setPassword: vi.fn().mockResolvedValue(
        user({ app_metadata: { password_established: true } }),
      ),
    };

    const service = new InvitesService(
      supabase,
      { get: () => 'http://localhost:4200' } as unknown as ConfigService,
      authUsers as unknown as AuthUsersService,
    );

    return { service, authUsers, signInWithPassword, acceptRpc, lookupRpc };
  }

  it('rejects an unknown invite token', async () => {
    const { service, authUsers } = setup({
      preview: { status: 'not_found' },
    });

    await expect(
      service.setupPassword(TOKEN, 'password1', '127.0.0.1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(authUsers.createUserWithPassword).not.toHaveBeenCalled();
    expect(authUsers.setPassword).not.toHaveBeenCalled();
  });

  it('rejects an expired invite', async () => {
    const { service, authUsers } = setup({
      preview: { ...pendingPreview(), status: 'expired' },
    });

    await expect(
      service.setupPassword(TOKEN, 'password1', '127.0.0.1'),
    ).rejects.toMatchObject({ message: 'This invite has expired' });
    expect(authUsers.setPassword).not.toHaveBeenCalled();
  });

  it('rejects a revoked invite', async () => {
    const { service, authUsers } = setup({
      preview: { ...pendingPreview(), status: 'revoked' },
    });

    await expect(
      service.setupPassword(TOKEN, 'password1', '127.0.0.1'),
    ).rejects.toMatchObject({ message: 'This invite has been revoked' });
    expect(authUsers.createUserWithPassword).not.toHaveBeenCalled();
  });

  it('rejects a short password', async () => {
    const { service, authUsers } = setup();

    await expect(
      service.setupPassword(TOKEN, 'short', '127.0.0.1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(authUsers.createUserWithPassword).not.toHaveBeenCalled();
  });

  it('creates a new user, accepts the invite, and returns the email', async () => {
    const { service, authUsers, signInWithPassword, acceptRpc } = setup();

    await expect(
      service.setupPassword(TOKEN, 'password1', '127.0.0.1'),
    ).resolves.toEqual({
      email: EMAIL,
      status: 'accepted',
      organizationId: 'org-1',
      organizationName: 'Oak Street Homes',
      role: 'owner',
    });
    expect(authUsers.createUserWithPassword).toHaveBeenCalledWith(
      EMAIL,
      'password1',
    );
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: EMAIL,
      password: 'password1',
    });
    expect(acceptRpc).toHaveBeenCalledWith('accept_invite', { p_token: TOKEN });
  });

  it('updates a passwordless unused user and accepts the invite', async () => {
    const existing = user({ app_metadata: { password_established: false } });
    const { service, authUsers } = setup({ existing, memberships: false });

    await expect(
      service.setupPassword(TOKEN, 'password1', '127.0.0.1'),
    ).resolves.toMatchObject({ status: 'accepted', email: EMAIL });
    expect(authUsers.setPassword).toHaveBeenCalledWith(existing, 'password1');
    expect(authUsers.createUserWithPassword).not.toHaveBeenCalled();
  });

  it('updates a legacy unused user with no memberships', async () => {
    const existing = user({ app_metadata: {} });
    const { service, authUsers } = setup({ existing, memberships: false });

    await expect(
      service.setupPassword(TOKEN, 'password1', '127.0.0.1'),
    ).resolves.toMatchObject({ status: 'accepted' });
    expect(authUsers.hasOrganizationMembership).toHaveBeenCalledWith('user-1');
    expect(authUsers.setPassword).toHaveBeenCalledWith(existing, 'password1');
  });

  it('returns 409 and does not update the password for an established user', async () => {
    const existing = user({ app_metadata: { password_established: true } });
    const { service, authUsers } = setup({ existing });

    await expect(
      service.setupPassword(TOKEN, 'password1', '127.0.0.1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(authUsers.setPassword).not.toHaveBeenCalled();
    expect(authUsers.createUserWithPassword).not.toHaveBeenCalled();
  });

  it('returns 409 for a legacy member and does not overwrite the password', async () => {
    const existing = user({ app_metadata: {} });
    const { service, authUsers } = setup({ existing, memberships: true });

    try {
      await service.setupPassword(TOKEN, 'password1', '127.0.0.1');
      throw new Error('expected conflict');
    } catch (error) {
      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toMatchObject({
        code: 'sign_in_required',
        maskedEmail: 'o***@example.com',
      });
    }
    expect(authUsers.setPassword).not.toHaveBeenCalled();
  });

  it('rate-limits password setup per token hash', async () => {
    const { service } = setup();
    for (let i = 0; i < 5; i += 1) {
      await expect(
        service.setupPassword(TOKEN, 'short', '10.0.0.1'),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    await expect(
      service.setupPassword(TOKEN, 'short', '10.0.0.1'),
    ).rejects.toBeInstanceOf(HttpException);
  });
});

describe('InvitesService.lookup', () => {
  it('adds nextStep for a pending invite without returning the raw email', async () => {
    const lookupRpc = vi.fn().mockResolvedValue({
      data: pendingPreview(),
      error: null,
    });
    const supabase = {
      forAnon: () => ({ rpc: lookupRpc }),
      forAdmin: () => ({
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { email: EMAIL }, error: null }),
            }),
          }),
        }),
      }),
    } as unknown as SupabaseService;
    const authUsers = {
      findByEmail: vi.fn().mockResolvedValue(null),
    } as unknown as AuthUsersService;
    const service = new InvitesService(
      supabase,
      { get: () => 'http://localhost:4200' } as unknown as ConfigService,
      authUsers,
    );

    await expect(service.lookup(TOKEN)).resolves.toEqual({
      status: 'pending',
      organizationName: 'Oak Street Homes',
      maskedEmail: 'o***@example.com',
      nextStep: 'set_password',
    });
  });

  it('still returns the pending preview when Auth classification fails', async () => {
    const lookupRpc = vi.fn().mockResolvedValue({
      data: pendingPreview(),
      error: null,
    });
    const supabase = {
      forAnon: () => ({ rpc: lookupRpc }),
      forAdmin: () => {
        throw new Error('Invite email is not configured on the server.');
      },
    } as unknown as SupabaseService;
    const service = new InvitesService(
      supabase,
      { get: () => 'http://localhost:4200' } as unknown as ConfigService,
      { findByEmail: vi.fn() } as unknown as AuthUsersService,
    );

    await expect(service.lookup(TOKEN)).resolves.toEqual({
      status: 'pending',
      organizationName: 'Oak Street Homes',
      maskedEmail: 'o***@example.com',
    });
  });
});
