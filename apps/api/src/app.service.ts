import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class AppService {
  constructor(private readonly config: ConfigService) {}

  getHealth() {
    const supabaseConfigured = Boolean(
      this.config.get<string>('SUPABASE_URL') &&
        this.config.get<string>('SUPABASE_PUBLISHABLE_KEY'),
    );

    return {
      status: 'ok',
      supabaseConfigured,
    };
  }
}
