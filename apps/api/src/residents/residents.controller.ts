import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { UpsertResidentInput } from '@re-property-crm/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { OrganizationId } from '../auth/organization.decorator.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { requireRouteUuid } from '../properties/property-input.js';
import { ResidentsService } from './residents.service.js';

@Controller('residents')
@UseGuards(AuthGuard)
export class ResidentsController {
  constructor(private readonly residents: ResidentsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @OrganizationId() organizationId: string,
    @Query('q') query?: string,
  ) {
    return this.residents.list(user, organizationId, query);
  }

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @OrganizationId() organizationId: string,
    @Body() body: UpsertResidentInput,
  ) {
    return this.residents.create(user, organizationId, body);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @OrganizationId() organizationId: string,
    @Param('id') residentId: string,
    @Body() body: UpsertResidentInput,
  ) {
    return this.residents.update(
      user,
      organizationId,
      requireRouteUuid(residentId, 'Resident id'),
      body,
    );
  }

  @Delete(':id')
  delete(
    @CurrentUser() user: AuthenticatedUser,
    @OrganizationId() organizationId: string,
    @Param('id') residentId: string,
  ) {
    return this.residents.delete(
      user,
      organizationId,
      requireRouteUuid(residentId, 'Resident id'),
    );
  }
}
