import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService {
  constructor(private readonly config: ConfigService) {}

  forUser(accessToken: string): SupabaseClient {
    const { url, publishableKey } = this.requirePublicConfig();

    return createClient(url, publishableKey, {
      global: {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  /** Publishable-key client with no user JWT. Used for public invite lookup. */
  forAnon(): SupabaseClient {
    const { url, publishableKey } = this.requirePublicConfig();

    return createClient(url, publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  /**
   * Secret-key client for Auth Admin (create/lookup/update user) only.
   * Never send this key to Angular.
   */
  forAdmin(): SupabaseClient {
    const url = this.config.get<string>('SUPABASE_URL');
    const secret = this.config.get<string>('SUPABASE_SECRET_KEY');
    if (!url || !secret) {
      throw new ServiceUnavailableException(
        'Invite email is not configured on the server.',
      );
    }

    return createClient(url, secret, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  private requirePublicConfig(): { url: string; publishableKey: string } {
    const url = this.config.get<string>('SUPABASE_URL');
    const publishableKey = this.config.get<string>('SUPABASE_PUBLISHABLE_KEY');
    if (!url || !publishableKey) {
      throw new ServiceUnavailableException(
        'Supabase is not configured. Copy apps/api/.env.example to apps/api/.env.',
      );
    }
    return { url, publishableKey };
  }
}
