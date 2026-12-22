import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { AddressService } from './address.service.js';

@Controller('address')
@UseGuards(AuthGuard)
export class AddressController {
  constructor(private readonly address: AddressService) {}

  @Get('suggestions')
  suggest(
    @Query('q') q?: string,
    @Query('lat') lat?: string,
    @Query('lon') lon?: string,
    @Query('state') state?: string,
  ) {
    const parsedLat = lat != null ? Number(lat) : Number.NaN;
    const parsedLon = lon != null ? Number(lon) : Number.NaN;
    const bias =
      Number.isFinite(parsedLat) && Number.isFinite(parsedLon)
        ? { lat: parsedLat, lon: parsedLon }
        : undefined;

    return this.address.suggest(q ?? '', bias, state);
  }
}