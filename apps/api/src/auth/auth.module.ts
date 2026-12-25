import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthUsersService } from './auth-users.service.js';
import { PlatformAdminGuard } from './platform-admin.guard.js';

@Module({
  imports: [SupabaseModule],
  controllers: [AuthController],
  providers: [AuthGuard, PlatformAdminGuard, AuthUsersService],
  exports: [AuthGuard, PlatformAdminGuard, AuthUsersService],
})
export class AuthModule {}
