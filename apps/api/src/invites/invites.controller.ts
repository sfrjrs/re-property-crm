import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { InvitesService } from './invites.service.js';

@Controller('invites')
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

  @Get(':token')
  lookup(@Param('token') token: string) {
    return this.invites.lookup(token);
  }

  @Post(':token/sign-in')
  requestSignIn(@Param('token') token: string) {
    return this.invites.requestSignIn(token);
  }

  @Post(':token/accept')
  @UseGuards(AuthGuard)
  accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param('token') token: string,
  ) {
    return this.invites.accept(user, token);
  }
}
