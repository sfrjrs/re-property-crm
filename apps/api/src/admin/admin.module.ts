import { Module } from '@nestjs/common';
import { AuthUsersService } from '../auth/auth-users.service.js';
import { AuthModule } from '../auth/auth.module.js';
import { PlatformAdminGuard } from '../auth/platform-admin.guard.js';
import { EmailModule } from '../email/email.module.js';
import { SupabaseModule } from '../supabase/supabase.module.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';

@Module({
  imports: [AuthModule, SupabaseModule, EmailModule],
  controllers: [AdminController],
  providers: [AdminService, AuthUsersService, PlatformAdminGuard],
})
export class AdminModule {}
