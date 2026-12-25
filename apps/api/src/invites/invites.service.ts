import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AcceptInviteResponse,
  InviteNextStep,
  InvitePasswordSetupResponse,
  InvitePreview,
} from '@re-property-crm/shared';
import type { User } from '@supabase/supabase-js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { AuthUsersService } from '../auth/auth-users.service.js';
import { appPublicUrl } from '../email/app-public-url.js';
import { throwRpcError } from '../http/rpc-error.js';
import { FixedWindowRateLimiter } from '../http/rate-limit.js';
import { hashToken } from '../tokens/token.js';
import { mapInvitePreview } from './invite-preview.js';
import {
  classifyInvitePasswordStep,
  readChosenPassword,
  readPasswordEstablished,
} from './invite-password.js';
import { SupabaseService } from '../supabase/supabase.service.js';

const SIGN_IN_LIMIT = 5;
const SIGN_IN_WINDOW_MS = 15 * 60 * 1000;

@Injectable()
export class InvitesService {
  private readonly previewByToken = new FixedWindowRateLimiter(
    SIGN_IN_LIMIT,
    SIGN_IN_WINDOW_MS,
  );
  private readonly previewByIp = new FixedWindowRateLimiter(
    SIGN_IN_LIMIT,
    SIGN_IN_WINDOW_MS,
  );
  private readonly signInByToken = new FixedWindowRateLimiter(
    SIGN_IN_LIMIT,
    SIGN_IN_WINDOW_MS,
  );
  private readonly signInByIp = new FixedWindowRateLimiter(
    SIGN_IN_LIMIT,
    SIGN_IN_WINDOW_MS,
  );
  private readonly passwordByToken = new FixedWindowRateLimiter(
    SIGN_IN_LIMIT,
    SIGN_IN_WINDOW_MS,
  );
  private readonly passwordByIp = new FixedWindowRateLimiter(
    SIGN_IN_LIMIT,
    SIGN_IN_WINDOW_MS,
  );
  private readonly passwordSetupLocks = new Map<string, Promise<void>>();

  constructor(
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService,
    private readonly authUsers: AuthUsersService,
  ) {}

  async lookup(token: string, ip: string): Promise<InvitePreview> {
    const trimmed = token?.trim() ?? '';
    const tokenKey = trimmed ? hashToken(trimmed) : 'missing';
    this.previewByToken.hit(`token:${tokenKey}`);
    this.previewByIp.hit(`ip:${ip || 'unknown'}`);

    if (!trimmed) {
      return { status: 'not_found' };
    }

    const preview = await this.lookupPreview(trimmed);
    if (preview.status !== 'pending') {
      return preview;
    }

    try {
      const email = await this.inviteEmail(trimmed);
      if (!email) {
        return preview;
      }

      return {
        ...preview,
        nextStep: await this.classifyEmail(email),
      };
    } catch {
      // Keep the public preview available if Auth classification is unavailable.
      return preview;
    }
  }

  /**
   * Sends a magic link to the invited email only. The raw address never
   * leaves the API, so the public invite page cannot target a different inbox.
   */
  async requestSignIn(
    token: string,
    ip: string,
  ): Promise<{ status: 'sent' }> {
    if (!this.magicLinkEnabled()) {
      throw new ForbiddenException('Magic-link sign-in is not available');
    }

    const trimmed = token?.trim() ?? '';
    if (!trimmed) {
      throw new BadRequestException('Invite token is required');
    }

    this.signInByToken.hit(`token:${hashToken(trimmed)}`);
    this.signInByIp.hit(`ip:${ip || 'unknown'}`);

    const preview = await this.lookupPreview(trimmed);
    if (preview.status !== 'pending') {
      throw new BadRequestException('This invite cannot be used to sign in');
    }

    const email = await this.inviteEmail(trimmed);
    if (!email) {
      throw new BadRequestException('This invite cannot be used to sign in');
    }

    const redirectTo = `${appPublicUrl(this.config)}/auth/callback?next=${encodeURIComponent(`/invite/${trimmed}`)}`;
    const { error: otpError } = await this.supabase.forAnon().auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: redirectTo,
      },
    });
    if (otpError) {
      throw new InternalServerErrorException(
        'Could not send a sign-in link. Try again.',
      );
    }

    return { status: 'sent' };
  }

  async setupPassword(
    token: string,
    password: unknown,
    ip: string,
  ): Promise<InvitePasswordSetupResponse> {
    const trimmed = token?.trim() ?? '';
    if (!trimmed) {
      throw new BadRequestException('Invite token is required');
    }

    const tokenHash = hashToken(trimmed);
    this.passwordByToken.hit(`token:${tokenHash}`);
    this.passwordByIp.hit(`ip:${ip || 'unknown'}`);

    return this.withPasswordSetupLock(tokenHash, () =>
      this.setupPasswordLocked(trimmed, password),
    );
  }

  async accept(
    user: AuthenticatedUser,
    token: string,
  ): Promise<AcceptInviteResponse> {
    const trimmed = token?.trim() ?? '';
    if (!trimmed) {
      throw new BadRequestException('Invite token is required');
    }

    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client.rpc('accept_invite', {
      p_token: trimmed,
    });
    if (error) {
      throwRpcError(error);
    }

    const row = (data ?? {}) as Record<string, unknown>;
    return {
      status: 'accepted',
      organizationId:
        typeof row.organizationId === 'string' ? row.organizationId : '',
      organizationName:
        typeof row.organizationName === 'string' ? row.organizationName : null,
      role: 'owner',
    };
  }

  private magicLinkEnabled(): boolean {
    return this.config.get<string>('MAGIC_LINK_ENABLED') === 'true';
  }

  private async setupPasswordLocked(
    token: string,
    password: unknown,
  ): Promise<InvitePasswordSetupResponse> {
    const chosen = readChosenPassword(password);

    const preview = await this.lookupPreview(token);
    if (preview.status !== 'pending') {
      throw new BadRequestException(inviteUnavailableMessage(preview.status));
    }

    const email = await this.inviteEmail(token);
    if (!email) {
      throw new BadRequestException('This invite cannot be used');
    }

    const existing = await this.authUsers.findByEmail(email);
    const nextStep = await this.classifyUser(existing);
    if (nextStep === 'sign_in') {
      throw new ConflictException({
        code: 'sign_in_required',
        maskedEmail: preview.maskedEmail ?? null,
        message: 'Sign in with your existing password to accept this invite.',
      });
    }

    if (existing) {
      await this.authUsers.setPassword(existing, chosen);
    } else {
      try {
        await this.authUsers.createUserWithPassword(email, chosen);
      } catch (error) {
        const raced = await this.authUsers.findByEmail(email);
        if (!raced) {
          throw error;
        }
        if ((await this.classifyUser(raced)) === 'sign_in') {
          throw new ConflictException({
            code: 'sign_in_required',
            maskedEmail: preview.maskedEmail ?? null,
            message:
              'Sign in with your existing password to accept this invite.',
          });
        }
        await this.authUsers.setPassword(raced, chosen);
      }
    }

    const signedIn = await this.signInWithPassword(email, chosen);
    const maskedEmail = preview.maskedEmail ?? null;
    if (!signedIn) {
      return { maskedEmail, status: 'password_set' };
    }

    try {
      const accepted = await this.accept(
        {
          id: signedIn.userId,
          email,
          accessToken: signedIn.accessToken,
        },
        token,
      );
      return {
        maskedEmail,
        status: 'accepted',
        organizationId: accepted.organizationId,
        organizationName: accepted.organizationName,
        role: accepted.role,
      };
    } catch {
      return { maskedEmail, status: 'password_set' };
    }
  }

  private async lookupPreview(token: string): Promise<InvitePreview> {
    const client = this.supabase.forAnon();
    const { data, error } = await client.rpc('lookup_invite', {
      p_token: token,
    });
    if (error) {
      throw new InternalServerErrorException('Could not load this invite');
    }
    return mapInvitePreview(data);
  }

  private async inviteEmail(token: string): Promise<string> {
    const admin = this.supabase.forAdmin();
    const { data, error } = await admin
      .from('organization_invites')
      .select('email')
      .eq('token_hash', hashToken(token))
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException('Could not load this invite');
    }
    return typeof data?.email === 'string' ? data.email : '';
  }

  private async classifyEmail(email: string): Promise<InviteNextStep> {
    const user = await this.authUsers.findByEmail(email);
    return this.classifyUser(user);
  }

  private async classifyUser(user: User | null): Promise<InviteNextStep> {
    if (!user) {
      return classifyInvitePasswordStep({
        userExists: false,
        passwordEstablished: undefined,
        hasMemberships: false,
        isPlatformAdmin: false,
        lastSignInAt: null,
      });
    }

    const passwordEstablished = readPasswordEstablished(user.app_metadata);
    const [hasMemberships, isPlatformAdmin] = await Promise.all([
      this.authUsers.hasOrganizationMembership(user.id),
      this.authUsers.isPlatformAdmin(user.id),
    ]);

    return classifyInvitePasswordStep({
      userExists: true,
      passwordEstablished,
      hasMemberships,
      isPlatformAdmin,
      lastSignInAt: user.last_sign_in_at,
    });
  }

  private async signInWithPassword(
    email: string,
    password: string,
  ): Promise<{ userId: string; accessToken: string } | null> {
    const { data, error } = await this.supabase.forAnon().auth.signInWithPassword({
      email,
      password,
    });
    const accessToken = data.session?.access_token;
    const userId = data.user?.id ?? data.session?.user.id;
    if (error || !accessToken || !userId) {
      return null;
    }
    return { userId, accessToken };
  }

  private async withPasswordSetupLock<T>(
    tokenHash: string,
    work: () => Promise<T>,
  ): Promise<T> {
    const previous = this.passwordSetupLocks.get(tokenHash) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = previous.catch(() => undefined).then(() => current);
    this.passwordSetupLocks.set(tokenHash, chained);

    await previous.catch(() => undefined);
    try {
      return await work();
    } finally {
      release();
      if (this.passwordSetupLocks.get(tokenHash) === chained) {
        this.passwordSetupLocks.delete(tokenHash);
      }
    }
  }
}

function inviteUnavailableMessage(status: InvitePreview['status']): string {
  if (status === 'expired') {
    return 'This invite has expired';
  }
  if (status === 'revoked') {
    return 'This invite has been revoked';
  }
  if (status === 'accepted') {
    return 'This invite has already been accepted';
  }
  return 'This invite cannot be used';
}
