import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module.js';
import { AuthGuard } from './auth.guard.js';
import { PlatformAdminGuard } from './platform-admin.guard.js';

@Module({
  imports: [SupabaseModule],
  providers: [AuthGuard, PlatformAdminGuard],
  exports: [AuthGuard, PlatformAdminGuard],
})
export class AuthModule {}
