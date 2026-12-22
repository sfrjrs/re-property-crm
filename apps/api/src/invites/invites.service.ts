import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AcceptInviteResponse,
  InvitePreview,
} from '@re-property-crm/shared';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { appPublicUrl } from '../email/app-public-url.js';
import { throwRpcError } from '../http/rpc-error.js';
import { FixedWindowRateLimiter } from '../http/rate-limit.js';
import { hashToken } from '../tokens/token.js';
import { mapInvitePreview } from './invite-preview.js';
import { SupabaseService } from '../supabase/supabase.service.js';

const SIGN_IN_LIMIT = 5;
const SIGN_IN_WINDOW_MS = 15 * 60 * 1000;

@Injectable()
export class InvitesService {
  private readonly signInByToken = new FixedWindowRateLimiter(
    SIGN_IN_LIMIT,
    SIGN_IN_WINDOW_MS,
  );
  private readonly signInByIp = new FixedWindowRateLimiter(
    SIGN_IN_LIMIT,
    SIGN_IN_WINDOW_MS,
  );

  constructor(
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService,
  ) {}

  async lookup(token: string): Promise<InvitePreview> {
    const trimmed = token?.trim() ?? '';
    if (!trimmed) {
      return { status: 'not_found' };
    }

    const client = this.supabase.forAnon();
    const { data, error } = await client.rpc('lookup_invite', {
      p_token: trimmed,
    });
    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    return mapInvitePreview(data);
  }

  /**
   * Sends a magic link to the invited email only. The raw address never
   * leaves the API, so the public invite page cannot target a different inbox.
   */
  async requestSignIn(
    token: string,
    ip: string,
  ): Promise<{ status: 'sent' }> {
    const trimmed = token?.trim() ?? '';
    if (!trimmed) {
      throw new BadRequestException('Invite token is required');
    }

    this.signInByToken.hit(`token:${hashToken(trimmed)}`);
    this.signInByIp.hit(`ip:${ip || 'unknown'}`);

    const preview = await this.lookup(trimmed);
    if (preview.status !== 'pending') {
      throw new BadRequestException('This invite cannot be used to sign in');
    }

    const admin = this.supabase.forAdmin();
    const { data, error } = await admin
      .from('organization_invites')
      .select('email')
      .eq('token_hash', hashToken(trimmed))
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    const email = typeof data?.email === 'string' ? data.email : '';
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
}
