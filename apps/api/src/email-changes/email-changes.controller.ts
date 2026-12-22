import { Controller, Get, Param, Post } from '@nestjs/common';
import { EmailChangesService } from './email-changes.service.js';

@Controller('email-changes')
export class EmailChangesController {
  constructor(private readonly emailChanges: EmailChangesService) {}

  @Get(':token')
  lookup(@Param('token') token: string) {
    return this.emailChanges.lookup(token);
  }

  @Post(':token/confirm')
  confirm(@Param('token') token: string) {
    return this.emailChanges.confirm(token);
  }
}
