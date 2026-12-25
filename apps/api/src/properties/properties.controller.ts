import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type {
  UpdatePropertyInput,
  UpsertMaintenanceRecordInput,
  UpsertPropertyInput,
} from '@re-property-crm/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { OrganizationId } from '../auth/organization.decorator.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { PropertiesService } from './properties.service.js';

@Controller('properties')
@UseGuards(AuthGuard)
export class PropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @OrganizationId() organizationId: string,
  ) {
    return this.properties.list(user, organizationId);
  }

  @Get(':id/maintenance')
  listMaintenance(
    @CurrentUser() user: AuthenticatedUser,
    @OrganizationId() organizationId: string,
    @Param('id') propertyId: string,
  ) {
    return this.properties.listMaintenance(user, organizationId, propertyId);
  }

  @Get(':id')
  getById(
    @CurrentUser() user: AuthenticatedUser,
    @OrganizationId() organizationId: string,
    @Param('id') propertyId: string,
  ) {
    return this.properties.getById(user, organizationId, propertyId);
  }

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @OrganizationId() organizationId: string,
    @Body() body: UpsertPropertyInput,
  ) {
    return this.properties.create(user, organizationId, body);
  }

  @Patch(':id/maintenance/:recordId')
  updateMaintenance(
    @CurrentUser() user: AuthenticatedUser,
    @OrganizationId() organizationId: string,
    @Param('id') propertyId: string,
    @Param('recordId') recordId: string,
    @Body() body: UpsertMaintenanceRecordInput,
  ) {
    return this.properties.updateMaintenance(
      user,
      organizationId,
      propertyId,
      recordId,
      body,
    );
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @OrganizationId() organizationId: string,
    @Param('id') propertyId: string,
    @Body() body: UpdatePropertyInput,
  ) {
    return this.properties.update(user, organizationId, propertyId, body);
  }

  @Post(':id/maintenance')
  createMaintenance(
    @CurrentUser() user: AuthenticatedUser,
    @OrganizationId() organizationId: string,
    @Param('id') propertyId: string,
    @Body() body: UpsertMaintenanceRecordInput,
  ) {
    return this.properties.createMaintenance(
      user,
      organizationId,
      propertyId,
      body,
    );
  }

  @Delete(':id/maintenance/:recordId')
  deleteMaintenance(
    @CurrentUser() user: AuthenticatedUser,
    @OrganizationId() organizationId: string,
    @Param('id') propertyId: string,
    @Param('recordId') recordId: string,
  ) {
    return this.properties.deleteMaintenance(
      user,
      organizationId,
      propertyId,
      recordId,
    );
  }

  @Post(':id/photos')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  addPhoto(
    @CurrentUser() user: AuthenticatedUser,
    @OrganizationId() organizationId: string,
    @Param('id') propertyId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.properties.addPhoto(user, organizationId, propertyId, file);
  }

  @Delete(':id/photos/:photoId')
  deletePhoto(
    @CurrentUser() user: AuthenticatedUser,
    @OrganizationId() organizationId: string,
    @Param('id') propertyId: string,
    @Param('photoId') photoId: string,
  ) {
    return this.properties.deletePhoto(
      user,
      organizationId,
      propertyId,
      photoId,
    );
  }
}
