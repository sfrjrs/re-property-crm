import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedUser } from './auth.types.js';
import { SupabaseService } from '../supabase/supabase.service.js';

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Injectable()
export class PlatformAdminGuard implements CanActivate {
  constructor(private readonly supabase: SupabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    if (!user?.accessToken) {
      throw new ForbiddenException('Platform admin access required');
    }

    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client.rpc('is_platform_admin');
    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    if (data !== true) {
      throw new ForbiddenException('Platform admin access required');
    }
    return true;
  }
}
