import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import type {
  Property,
  PropertyPhoto,
  PropertyWithPhotos,
  UpsertPropertyInput,
} from '@re-property-crm/shared';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { SupabaseService } from '../supabase/supabase.service.js';
import { sanitizePropertyPhoto } from './image-sanitize.js';

const STORAGE_BUCKET = 'organization-documents';
const MAX_PHOTOS_PER_PROPERTY = 5;
const SIGNED_URL_TTL_SEC = 3600;

interface PropertyRow {
  id: string;
  organization_id: string;
  name: string;
  address_line1: string;
  city: string;
  region: string;
  postal_code: string;
}

interface PropertyPhotoRow {
  id: string;
  organization_id: string;
  property_id: string;
  storage_path: string;
  content_type: string;
  sort_order: number;
}

@Injectable()
export class PropertiesService {
  constructor(private readonly supabase: SupabaseService) {}

  async list(
    user: AuthenticatedUser,
    organizationId: string,
  ): Promise<Property[]> {
    await this.assertMembership(user, organizationId);
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('properties')
      .select(
        'id, organization_id, name, address_line1, city, region, postal_code',
      )
      .eq('organization_id', organizationId)
      .order('name');

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return ((data ?? []) as PropertyRow[]).map((row) => this.toProperty(row));
  }

  async getById(
    user: AuthenticatedUser,
    organizationId: string,
    propertyId: string,
  ): Promise<PropertyWithPhotos> {
    await this.assertMembership(user, organizationId);
    const property = await this.loadPropertyRow(
      user,
      organizationId,
      propertyId,
    );
    const photos = await this.loadPhotosWithUrls(
      user,
      organizationId,
      propertyId,
    );
    return { ...this.toProperty(property), photos };
  }

  async create(
    user: AuthenticatedUser,
    organizationId: string,
    input: UpsertPropertyInput,
  ): Promise<Property> {
    await this.assertMembership(user, organizationId);
    const fields = this.normalizePropertyInput(input);
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('properties')
      .insert({
        organization_id: organizationId,
        name: fields.name,
        address_line1: fields.addressLine1,
        city: fields.city,
        region: fields.region,
        postal_code: fields.postalCode,
      })
      .select(
        'id, organization_id, name, address_line1, city, region, postal_code',
      )
      .single();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return this.toProperty(data as PropertyRow);
  }

  async update(
    user: AuthenticatedUser,
    organizationId: string,
    propertyId: string,
    input: UpsertPropertyInput,
  ): Promise<Property> {
    await this.assertMembership(user, organizationId);
    await this.loadPropertyRow(user, organizationId, propertyId);
    const fields = this.normalizePropertyInput(input);
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('properties')
      .update({
        name: fields.name,
        address_line1: fields.addressLine1,
        city: fields.city,
        region: fields.region,
        postal_code: fields.postalCode,
      })
      .eq('organization_id', organizationId)
      .eq('id', propertyId)
      .select(
        'id, organization_id, name, address_line1, city, region, postal_code',
      )
      .single();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return this.toProperty(data as PropertyRow);
  }

  async addPhoto(
    user: AuthenticatedUser,
    organizationId: string,
    propertyId: string,
    file: Express.Multer.File,
  ): Promise<PropertyWithPhotos> {
    await this.assertMembership(user, organizationId);
    await this.loadPropertyRow(user, organizationId, propertyId);

    if (!file?.buffer?.length) {
      throw new BadRequestException('A photo file is required');
    }

    const client = this.supabase.forUser(user.accessToken);
    const { data: existing, error: countError } = await client
      .from('property_photos')
      .select('id, sort_order')
      .eq('organization_id', organizationId)
      .eq('property_id', propertyId)
      .order('sort_order');

    if (countError) {
      throw new InternalServerErrorException(countError.message);
    }

    const rows = (existing ?? []) as Pick<
      PropertyPhotoRow,
      'id' | 'sort_order'
    >[];
    if (rows.length >= MAX_PHOTOS_PER_PROPERTY) {
      throw new BadRequestException(
        `A property can have at most ${MAX_PHOTOS_PER_PROPERTY} photos`,
      );
    }

    const usedOrders = new Set(rows.map((row) => row.sort_order));
    let sortOrder = 0;
    while (usedOrders.has(sortOrder) && sortOrder < MAX_PHOTOS_PER_PROPERTY) {
      sortOrder += 1;
    }

    const sanitized = await sanitizePropertyPhoto(
      file.buffer,
      file.mimetype,
    );
    const photoId = randomUUID();
    const storagePath = `${organizationId}/properties/${propertyId}/photos/${photoId}.${sanitized.extension}`;

    const { error: uploadError } = await client.storage
      .from(STORAGE_BUCKET)
      .upload(storagePath, sanitized.buffer, {
        contentType: sanitized.contentType,
        upsert: false,
      });

    if (uploadError) {
      throw new InternalServerErrorException(uploadError.message);
    }

    const { error: insertError } = await client.from('property_photos').insert({
      organization_id: organizationId,
      id: photoId,
      property_id: propertyId,
      storage_path: storagePath,
      content_type: sanitized.contentType,
      sort_order: sortOrder,
    });

    if (insertError) {
      await client.storage.from(STORAGE_BUCKET).remove([storagePath]);
      throw new InternalServerErrorException(insertError.message);
    }

    return this.getById(user, organizationId, propertyId);
  }

  async deletePhoto(
    user: AuthenticatedUser,
    organizationId: string,
    propertyId: string,
    photoId: string,
  ): Promise<PropertyWithPhotos> {
    await this.assertMembership(user, organizationId);
    await this.loadPropertyRow(user, organizationId, propertyId);

    const client = this.supabase.forUser(user.accessToken);
    const { data: photo, error: photoError } = await client
      .from('property_photos')
      .select('id, storage_path')
      .eq('organization_id', organizationId)
      .eq('property_id', propertyId)
      .eq('id', photoId)
      .maybeSingle();

    if (photoError) {
      throw new InternalServerErrorException(photoError.message);
    }
    if (!photo) {
      throw new NotFoundException('Photo not found');
    }

    const row = photo as Pick<PropertyPhotoRow, 'id' | 'storage_path'>;
    const { error: storageError } = await client.storage
      .from(STORAGE_BUCKET)
      .remove([row.storage_path]);

    if (storageError) {
      throw new InternalServerErrorException(storageError.message);
    }

    const { error: deleteError } = await client
      .from('property_photos')
      .delete()
      .eq('organization_id', organizationId)
      .eq('id', photoId);

    if (deleteError) {
      throw new InternalServerErrorException(deleteError.message);
    }

    const { data: remaining, error: listError } = await client
      .from('property_photos')
      .select('id, sort_order')
      .eq('organization_id', organizationId)
      .eq('property_id', propertyId)
      .order('sort_order');

    if (listError) {
      throw new InternalServerErrorException(listError.message);
    }

    const afterDelete = ((remaining ?? []) as Pick<
      PropertyPhotoRow,
      'id' | 'sort_order'
    >[]).sort((a, b) => a.sort_order - b.sort_order);

    const reorderTargets = afterDelete
      .map((item, index) => ({ item, index }))
      .filter(({ item, index }) => item.sort_order !== index)
      .sort((a, b) => b.item.sort_order - a.item.sort_order);

    for (const { item, index } of reorderTargets) {
      const { error: reorderError } = await client
        .from('property_photos')
        .update({ sort_order: index })
        .eq('organization_id', organizationId)
        .eq('id', item.id);
      if (reorderError) {
        throw new InternalServerErrorException(reorderError.message);
      }
    }

    return this.getById(user, organizationId, propertyId);
  }

  private async loadPropertyRow(
    user: AuthenticatedUser,
    organizationId: string,
    propertyId: string,
  ): Promise<PropertyRow> {
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('properties')
      .select(
        'id, organization_id, name, address_line1, city, region, postal_code',
      )
      .eq('organization_id', organizationId)
      .eq('id', propertyId)
      .maybeSingle();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    if (!data) {
      throw new NotFoundException('Property not found');
    }

    return data as PropertyRow;
  }

  private async loadPhotosWithUrls(
    user: AuthenticatedUser,
    organizationId: string,
    propertyId: string,
  ): Promise<PropertyPhoto[]> {
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('property_photos')
      .select(
        'id, organization_id, property_id, storage_path, content_type, sort_order',
      )
      .eq('organization_id', organizationId)
      .eq('property_id', propertyId)
      .order('sort_order');

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    const rows = (data ?? []) as PropertyPhotoRow[];
    const photos: PropertyPhoto[] = [];

    for (const row of rows) {
      const { data: signed, error: signError } = await client.storage
        .from(STORAGE_BUCKET)
        .createSignedUrl(row.storage_path, SIGNED_URL_TTL_SEC);

      if (signError) {
        throw new InternalServerErrorException(signError.message);
      }

      photos.push({
        id: row.id,
        organizationId: row.organization_id,
        propertyId: row.property_id,
        sortOrder: row.sort_order,
        url: signed.signedUrl,
      });
    }

    return photos;
  }

  private normalizePropertyInput(
    input: UpsertPropertyInput,
  ): UpsertPropertyInput {
    const fields = {
      name: input.name?.trim() ?? '',
      addressLine1: input.addressLine1?.trim() ?? '',
      city: input.city?.trim() ?? '',
      region: input.region?.trim() ?? '',
      postalCode: input.postalCode?.trim() ?? '',
    };

    if (
      !fields.name ||
      !fields.addressLine1 ||
      !fields.city ||
      !fields.region ||
      !fields.postalCode
    ) {
      throw new BadRequestException('All property fields are required');
    }

    return fields;
  }

  private async assertMembership(
    user: AuthenticatedUser,
    organizationId: string,
  ) {
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('organization_members')
      .select('organization_id')
      .eq('organization_id', organizationId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    if (!data) {
      throw new ForbiddenException('You do not belong to this organization');
    }
  }

  private toProperty(row: PropertyRow): Property {
    return {
      id: row.id,
      organizationId: row.organization_id,
      name: row.name,
      addressLine1: row.address_line1,
      city: row.city,
      region: row.region,
      postalCode: row.postal_code,
    };
  }
}