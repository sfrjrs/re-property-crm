import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService {
  constructor(private readonly config: ConfigService) {}

  forUser(accessToken: string): SupabaseClient {
    const url = this.config.get<string>('SUPABASE_URL');
    const key = this.config.get<string>('SUPABASE_PUBLISHABLE_KEY');
    if (!url || !key) {
      throw new ServiceUnavailableException(
        'Supabase is not configured. Copy apps/api/.env.example to apps/api/.env.',
      );
    }

    return createClient(url, key, {
      global: {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
}
