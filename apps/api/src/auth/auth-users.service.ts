import {
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import type { User } from '@supabase/supabase-js';
import { SupabaseService } from '../supabase/supabase.service.js';

@Injectable()
export class AuthUsersService {
  constructor(private readonly supabase: SupabaseService) {}

  async findByEmail(email: string): Promise<User | null> {
    const admin = this.supabase.forAdmin();
    const normalized = email.trim().toLowerCase();
    let page = 1;
    const perPage = 200;

    while (true) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
      if (error) {
        throw new InternalServerErrorException(error.message);
      }

      const match = data.users.find(
        (user) => user.email?.trim().toLowerCase() === normalized,
      );
      if (match) {
        return match;
      }
      if (data.users.length < perPage) {
        return null;
      }
      page += 1;
    }
  }

  /**
   * Ensures an auth user exists for invite-only magic-link sign-in.
   * Creates a confirmed user with no password when the email is unused.
   */
  async ensureUser(email: string): Promise<User> {
    const existing = await this.findByEmail(email);
    if (existing) {
      return existing;
    }

    const admin = this.supabase.forAdmin();
    const { data, error } = await admin.auth.admin.createUser({
      email: email.trim().toLowerCase(),
      email_confirm: true,
    });

    if (error || !data.user) {
      const raced = await this.findByEmail(email);
      if (raced) {
        return raced;
      }
      throw new InternalServerErrorException(
        error?.message ?? 'Unable to create the invited user',
      );
    }

    return data.user;
  }

  async updateEmail(userId: string, email: string): Promise<void> {
    const admin = this.supabase.forAdmin();
    const { error } = await admin.auth.admin.updateUserById(userId, {
      email: email.trim().toLowerCase(),
      email_confirm: true,
    });
    if (error) {
      throw new InternalServerErrorException(error.message);
    }
  }
}
