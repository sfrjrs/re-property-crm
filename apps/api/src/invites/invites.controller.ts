import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { clientIp } from '../http/client-ip.js';
import { InvitesService } from './invites.service.js';

@Controller('invites')
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

  @Get(':token')
  lookup(@Param('token') token: string, @Req() request: Request) {
    return this.invites.lookup(token, clientIp(request));
  }

  @Post(':token/sign-in')
  requestSignIn(@Param('token') token: string, @Req() request: Request) {
    return this.invites.requestSignIn(token, clientIp(request));
  }

  @Post(':token/password')
  setupPassword(
    @Param('token') token: string,
    @Body() body: { password?: unknown } | undefined,
    @Req() request: Request,
  ) {
    return this.invites.setupPassword(token, body?.password, clientIp(request));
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
