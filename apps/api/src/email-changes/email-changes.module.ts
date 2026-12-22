import { Module } from '@nestjs/common';
import { AuthUsersService } from '../auth/auth-users.service.js';
import { EmailModule } from '../email/email.module.js';
import { SupabaseModule } from '../supabase/supabase.module.js';
import { EmailChangesController } from './email-changes.controller.js';
import { EmailChangesService } from './email-changes.service.js';

@Module({
  imports: [SupabaseModule, EmailModule],
  controllers: [EmailChangesController],
  providers: [EmailChangesService, AuthUsersService],
})
export class EmailChangesModule {}
