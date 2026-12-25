import { Controller, Post, UseGuards } from '@nestjs/common';
import type { PasswordEstablishedResponse } from '@re-property-crm/shared';
import { AuthGuard } from './auth.guard.js';
import { AuthUsersService } from './auth-users.service.js';
import { CurrentUser } from './current-user.decorator.js';
import type { AuthenticatedUser } from './auth.types.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authUsers: AuthUsersService) {}

  @Post('password-established')
  @UseGuards(AuthGuard)
  async markPasswordEstablished(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PasswordEstablishedResponse> {
    await this.authUsers.markPasswordEstablished(user.id);
    return { status: 'ok' };
  }
}
