import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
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
    last_sign_in_at: null,
    ...overrides,
  } as User;
}

function config(magicLinkEnabled = false): ConfigService {
  return {
    get: (key: string) => {
      if (key === 'MAGIC_LINK_ENABLED') {
        return magicLinkEnabled ? 'true' : 'false';
      }
      if (key === 'APP_PUBLIC_URL') {
        return 'http://localhost:4200';
      }
      return undefined;
    },
  } as unknown as ConfigService;
}

describe('InvitesService.setupPassword', () => {
  function setup(options?: {
    preview?: Record<string, unknown>;
    email?: string | null;
    existing?: User | null;
    memberships?: boolean;
    platformAdmin?: boolean;
    acceptError?: { message: string } | null;
    createError?: Error;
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
      isPlatformAdmin: vi.fn().mockResolvedValue(options?.platformAdmin === true),
      createUserWithPassword: options?.createError
        ? vi.fn().mockRejectedValue(options.createError)
        : vi.fn().mockResolvedValue(
            user({ app_metadata: { password_established: true } }),
          ),
      setPassword: vi.fn().mockResolvedValue(
        user({ app_metadata: { password_established: true } }),
      ),
    };

    const service = new InvitesService(
      supabase,
      config(),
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

  it('rejects whitespace-only, oversized, and non-string passwords with 400', async () => {
    const { service, authUsers } = setup();

    await expect(
      service.setupPassword(TOKEN, '        ', '127.0.0.1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.setupPassword(TOKEN, 'a'.repeat(73), '127.0.0.1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.setupPassword(TOKEN, 12345678, '10.0.0.2'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(authUsers.createUserWithPassword).not.toHaveBeenCalled();
    expect(authUsers.setPassword).not.toHaveBeenCalled();
  });

  it('creates a new user, accepts the invite, and omits the raw email', async () => {
    const { service, authUsers, signInWithPassword, acceptRpc } = setup();

    await expect(
      service.setupPassword(TOKEN, 'password1', '127.0.0.1'),
    ).resolves.toEqual({
      maskedEmail: 'o***@example.com',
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

  it('updates a never-used invite placeholder and accepts the invite', async () => {
    const existing = user({ app_metadata: { password_established: false } });
    const { service, authUsers } = setup({ existing, memberships: false });

    await expect(
      service.setupPassword(TOKEN, 'password1', '127.0.0.1'),
    ).resolves.toMatchObject({
      status: 'accepted',
      maskedEmail: 'o***@example.com',
    });
    expect(authUsers.setPassword).toHaveBeenCalledWith(existing, 'password1');
    expect(authUsers.createUserWithPassword).not.toHaveBeenCalled();
    expect(authUsers.hasOrganizationMembership).toHaveBeenCalledWith('user-1');
    expect(authUsers.isPlatformAdmin).toHaveBeenCalledWith('user-1');
  });

  it('returns 409 and does not update a legacy unused user with missing metadata', async () => {
    const existing = user({ app_metadata: {} });
    const { service, authUsers } = setup({ existing, memberships: false });

    await expect(
      service.setupPassword(TOKEN, 'password1', '127.0.0.1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(authUsers.hasOrganizationMembership).toHaveBeenCalledWith('user-1');
    expect(authUsers.setPassword).not.toHaveBeenCalled();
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

  it('returns 409 when password_established is false but the user has memberships', async () => {
    const existing = user({ app_metadata: { password_established: false } });
    const { service, authUsers } = setup({ existing, memberships: true });

    await expect(
      service.setupPassword(TOKEN, 'password1', '127.0.0.1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(authUsers.setPassword).not.toHaveBeenCalled();
  });

  it('returns 409 when password_established is false but the user already signed in', async () => {
    const existing = user({
      app_metadata: { password_established: false },
      last_sign_in_at: '2026-02-01T00:00:00.000Z',
    });
    const { service, authUsers } = setup({ existing, memberships: false });

    await expect(
      service.setupPassword(TOKEN, 'password1', '127.0.0.1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(authUsers.setPassword).not.toHaveBeenCalled();
  });

  it('returns 409 for a platform admin even with a false flag and no memberships', async () => {
    const existing = user({ app_metadata: { password_established: false } });
    const { service, authUsers } = setup({
      existing,
      memberships: false,
      platformAdmin: true,
    });

    await expect(
      service.setupPassword(TOKEN, 'password1', '127.0.0.1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(authUsers.setPassword).not.toHaveBeenCalled();
  });

  it('does not leak a raw Supabase error when user creation fails', async () => {
    const { service } = setup({
      createError: new InternalServerErrorException(
        'Unable to create the invited user',
      ),
    });

    try {
      await service.setupPassword(TOKEN, 'password1', '127.0.0.1');
      throw new Error('expected failure');
    } catch (error) {
      expect(error).toBeInstanceOf(InternalServerErrorException);
      expect((error as InternalServerErrorException).message).toBe(
        'Unable to create the invited user',
      );
      expect((error as InternalServerErrorException).message).not.toMatch(
        /AuthApiError|GoTrue|duplicate key/i,
      );
    }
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
  function lookupSetup(findByEmail: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue(null)) {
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
      findByEmail,
      hasOrganizationMembership: vi.fn().mockResolvedValue(false),
      isPlatformAdmin: vi.fn().mockResolvedValue(false),
    } as unknown as AuthUsersService;
    const service = new InvitesService(supabase, config(), authUsers);
    return { service, lookupRpc, authUsers };
  }

  it('adds nextStep for a pending invite without returning the raw email', async () => {
    const { service } = lookupSetup();

    await expect(service.lookup(TOKEN, '127.0.0.1')).resolves.toEqual({
      status: 'pending',
      organizationName: 'Oak Street Homes',
      maskedEmail: 'o***@example.com',
      nextStep: 'set_password',
    });
  });

  it('classifies a legacy unused user as sign-in', async () => {
    const { service } = lookupSetup(
      vi.fn().mockResolvedValue(user({ app_metadata: {} })),
    );

    await expect(service.lookup(TOKEN, '127.0.0.1')).resolves.toMatchObject({
      nextStep: 'sign_in',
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
      config(),
      { findByEmail: vi.fn() } as unknown as AuthUsersService,
    );

    await expect(service.lookup(TOKEN, '127.0.0.1')).resolves.toEqual({
      status: 'pending',
      organizationName: 'Oak Street Homes',
      maskedEmail: 'o***@example.com',
    });
  });

  it('rate-limits public invite preview per token hash and IP', async () => {
    const { service } = lookupSetup();
    for (let i = 0; i < 5; i += 1) {
      await service.lookup(TOKEN, '10.0.0.9');
    }
    await expect(service.lookup(TOKEN, '10.0.0.9')).rejects.toBeInstanceOf(
      HttpException,
    );
  });
});

describe('InvitesService.requestSignIn', () => {
  it('refuses magic-link sign-in when MAGIC_LINK_ENABLED is not true', async () => {
    const signInWithOtp = vi.fn();
    const supabase = {
      forAnon: () => ({
        rpc: vi.fn(),
        auth: { signInWithOtp },
      }),
      forAdmin: () => ({ from: vi.fn() }),
    } as unknown as SupabaseService;
    const service = new InvitesService(
      supabase,
      config(false),
      { findByEmail: vi.fn() } as unknown as AuthUsersService,
    );

    await expect(
      service.requestSignIn(TOKEN, '127.0.0.1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(signInWithOtp).not.toHaveBeenCalled();
  });
});
