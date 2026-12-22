import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import type {
  CreateOrganizationInput,
  OwnerEmailChangeInput,
  OwnerTransferInput,
  UpdateOwnerNameInput,
} from '@re-property-crm/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { PlatformAdminGuard } from '../auth/platform-admin.guard.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { AdminService } from './admin.service.js';

@Controller('admin')
@UseGuards(AuthGuard, PlatformAdminGuard)
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('organizations')
  listOrganizations(@CurrentUser() user: AuthenticatedUser) {
    return this.admin.listOrganizations(user);
  }

  @Post('organizations')
  createOrganization(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateOrganizationInput,
  ) {
    return this.admin.createOrganization(
      user,
      body ?? { name: '', ownerEmail: '' },
    );
  }

  @Post('invites/:id/resend')
  resendInvite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') inviteId: string,
  ) {
    return this.admin.resendInvite(user, inviteId);
  }

  @Post('invites/:id/revoke')
  revokeInvite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') inviteId: string,
  ) {
    return this.admin.revokeInvite(user, inviteId);
  }

  @Patch('organizations/:id/owner')
  updateOwnerName(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') organizationId: string,
    @Body() body: UpdateOwnerNameInput,
  ) {
    return this.admin.updateOwnerName(
      user,
      organizationId,
      body ?? { name: '' },
    );
  }

  @Post('organizations/:id/owner/email-change')
  startOwnerEmailChange(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') organizationId: string,
    @Body() body: OwnerEmailChangeInput,
  ) {
    return this.admin.startOwnerEmailChange(
      user,
      organizationId,
      body ?? { newEmail: '' },
    );
  }

  @Post('email-changes/:id/resend')
  resendEmailChange(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') changeId: string,
  ) {
    return this.admin.resendEmailChange(user, changeId);
  }

  @Post('email-changes/:id/cancel')
  cancelEmailChange(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') changeId: string,
  ) {
    return this.admin.cancelEmailChange(user, changeId);
  }

  @Post('organizations/:id/owner-transfer')
  startOwnerTransfer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') organizationId: string,
    @Body() body: OwnerTransferInput,
  ) {
    return this.admin.startOwnerTransfer(
      user,
      organizationId,
      body ?? { email: '', previousOwner: 'keep_admin' },
    );
  }
}
