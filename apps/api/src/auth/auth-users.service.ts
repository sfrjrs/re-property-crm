import {
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import type { User } from '@supabase/supabase-js';
import { SupabaseService } from '../supabase/supabase.service.js';
import { readPasswordEstablished } from './password-established.js';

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
        throw new InternalServerErrorException('Unable to look up the invited user');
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

  async getById(userId: string): Promise<User | null> {
    const admin = this.supabase.forAdmin();
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error) {
      throw new InternalServerErrorException('Unable to load the signed-in user');
    }
    return data.user ?? null;
  }

  /**
   * Ensures an auth user exists for invite-only magic-link sign-in.
   * Creates a confirmed user with no password when the email is unused.
   * Does not clobber an existing password_established flag.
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
      app_metadata: { password_established: false },
    });

    if (error || !data.user) {
      const raced = await this.findByEmail(email);
      if (raced) {
        return raced;
      }
      throw new InternalServerErrorException('Unable to create the invited user');
    }

    return data.user;
  }

  async createUserWithPassword(email: string, password: string): Promise<User> {
    const admin = this.supabase.forAdmin();
    const { data, error } = await admin.auth.admin.createUser({
      email: email.trim().toLowerCase(),
      password,
      email_confirm: true,
      app_metadata: { password_established: true },
    });

    if (error || !data.user) {
      throw new InternalServerErrorException('Unable to create the invited user');
    }

    return data.user;
  }

  async setPassword(user: User, password: string): Promise<User> {
    const admin = this.supabase.forAdmin();
    const { data, error } = await admin.auth.admin.updateUserById(user.id, {
      password,
      email_confirm: true,
      app_metadata: {
        ...user.app_metadata,
        password_established: true,
      },
    });
    if (error || !data.user) {
      throw new InternalServerErrorException('Unable to set the invited password');
    }
    return data.user;
  }

  async markPasswordEstablished(userId: string): Promise<void> {
    const user = await this.getById(userId);
    if (!user) {
      throw new InternalServerErrorException('Unable to load the signed-in user');
    }
    if (readPasswordEstablished(user.app_metadata) === true) {
      return;
    }

    const admin = this.supabase.forAdmin();
    const { error } = await admin.auth.admin.updateUserById(userId, {
      app_metadata: {
        ...user.app_metadata,
        password_established: true,
      },
    });
    if (error) {
      throw new InternalServerErrorException(
        'Unable to update password status',
      );
    }
  }

  async hasOrganizationMembership(userId: string): Promise<boolean> {
    const admin = this.supabase.forAdmin();
    const { data, error } = await admin
      .from('organization_members')
      .select('organization_id')
      .eq('user_id', userId)
      .limit(1);
    if (error) {
      throw new InternalServerErrorException(
        'Unable to verify organization membership',
      );
    }
    return (data ?? []).length > 0;
  }

  async isPlatformAdmin(userId: string): Promise<boolean> {
    const admin = this.supabase.forAdmin();
    const { data, error } = await admin
      .from('platform_admins')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(
        'Unable to verify platform admin access',
      );
    }
    return Boolean(data?.user_id);
  }

  async updateEmail(userId: string, email: string): Promise<void> {
    const admin = this.supabase.forAdmin();
    const { error } = await admin.auth.admin.updateUserById(userId, {
      email: email.trim().toLowerCase(),
      email_confirm: true,
    });
    if (error) {
      throw new InternalServerErrorException('Unable to update the sign-in email');
    }
  }
}
