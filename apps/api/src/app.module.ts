import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { OrganizationsModule } from './organizations/organizations.module.js';
import { AddressModule } from './address/address.module.js';
import { PropertiesModule } from './properties/properties.module.js';
import { ResidentsModule } from './residents/residents.module.js';
import { InvitesModule } from './invites/invites.module.js';
import { AdminModule } from './admin/admin.module.js';
import { EmailChangesModule } from './email-changes/email-changes.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    AuthModule,
    AddressModule,
    OrganizationsModule,
    PropertiesModule,
    ResidentsModule,
    InvitesModule,
    AdminModule,
    EmailChangesModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
