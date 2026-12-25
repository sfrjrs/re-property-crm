import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import type {
  MaintenanceRecord,
  Property,
  PropertyPhoto,
  PropertyWithPhotos,
  UpdatePropertyInput,
  UpsertMaintenanceRecordInput,
  UpsertPropertyInput,
} from '@re-property-crm/shared';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { SupabaseService } from '../supabase/supabase.service.js';
import { sanitizePropertyPhoto } from './image-sanitize.js';
import {
  assertLeaseDates,
  normalizeMaintenanceInput,
  normalizePropertyCreate,
  normalizePropertyPatch,
  toPropertyRowPatch,
} from './property-input.js';
import {
  PROPERTY_COLUMNS,
  toMaintenanceRecord,
  toProperty,
  toResident,
  type MaintenanceRow,
  type PropertyRow,
  type ResidentRow,
} from './property-map.js';

const STORAGE_BUCKET = 'organization-documents';
const MAX_PHOTOS_PER_PROPERTY = 5;
const SIGNED_URL_TTL_SEC = 3600;
const MAINTENANCE_COLUMNS =
  'id, organization_id, property_id, occurred_on, category, summary, vendor_name, cost, status, notes, created_at';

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
      .select(PROPERTY_COLUMNS)
      .eq('organization_id', organizationId)
      .order('name');

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return ((data ?? []) as unknown as PropertyRow[]).map((row) =>
      toProperty(row),
    );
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
    const [photos, currentResident, maintenanceRecords] = await Promise.all([
      this.loadPhotosWithUrls(user, organizationId, propertyId),
      this.loadCurrentResident(
        user,
        organizationId,
        property.current_resident_id,
      ),
      this.listMaintenanceRecords(user, organizationId, propertyId),
    ]);
    return {
      ...toProperty(property),
      photos,
      currentResident,
      maintenanceRecords,
    };
  }

  async create(
    user: AuthenticatedUser,
    organizationId: string,
    input: UpsertPropertyInput,
  ): Promise<Property> {
    await this.assertMembership(user, organizationId);
    const fields = normalizePropertyCreate(input);
    assertLeaseDates(fields.leaseStartDate, fields.leaseEndDate);
    if (fields.currentResidentId) {
      await this.assertResidentInOrganization(
        user,
        organizationId,
        fields.currentResidentId,
      );
    }

    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('properties')
      .insert({
        organization_id: organizationId,
        ...toPropertyRowPatch(fields),
      })
      .select(PROPERTY_COLUMNS)
      .single();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return toProperty(data as unknown as PropertyRow);
  }

  async update(
    user: AuthenticatedUser,
    organizationId: string,
    propertyId: string,
    input: UpdatePropertyInput,
  ): Promise<Property> {
    await this.assertMembership(user, organizationId);
    const existing = await this.loadPropertyRow(
      user,
      organizationId,
      propertyId,
    );
    const fields = normalizePropertyPatch(input);
    if (Object.keys(toPropertyRowPatch(fields)).length === 0) {
      throw new BadRequestException('No property fields to update');
    }

    const nextStart =
      fields.leaseStartDate !== undefined
        ? fields.leaseStartDate
        : existing.lease_start_date;
    const nextEnd =
      fields.leaseEndDate !== undefined
        ? fields.leaseEndDate
        : existing.lease_end_date;
    assertLeaseDates(nextStart, nextEnd);

    if (fields.currentResidentId) {
      await this.assertResidentInOrganization(
        user,
        organizationId,
        fields.currentResidentId,
      );
    }

    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('properties')
      .update(toPropertyRowPatch(fields))
      .eq('organization_id', organizationId)
      .eq('id', propertyId)
      .select(PROPERTY_COLUMNS)
      .single();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return toProperty(data as unknown as PropertyRow);
  }

  async listMaintenance(
    user: AuthenticatedUser,
    organizationId: string,
    propertyId: string,
  ): Promise<MaintenanceRecord[]> {
    await this.assertMembership(user, organizationId);
    await this.loadPropertyRow(user, organizationId, propertyId);
    return this.listMaintenanceRecords(user, organizationId, propertyId);
  }

  async createMaintenance(
    user: AuthenticatedUser,
    organizationId: string,
    propertyId: string,
    input: UpsertMaintenanceRecordInput,
  ): Promise<MaintenanceRecord> {
    await this.assertMembership(user, organizationId);
    await this.loadPropertyRow(user, organizationId, propertyId);
    const fields = normalizeMaintenanceInput(input);
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('property_maintenance_records')
      .insert({
        organization_id: organizationId,
        property_id: propertyId,
        occurred_on: fields.occurredOn,
        category: fields.category,
        summary: fields.summary,
        vendor_name: fields.vendorName,
        cost: fields.cost,
        status: fields.status,
        notes: fields.notes,
      })
      .select(MAINTENANCE_COLUMNS)
      .single();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return toMaintenanceRecord(data as MaintenanceRow);
  }

  async updateMaintenance(
    user: AuthenticatedUser,
    organizationId: string,
    propertyId: string,
    recordId: string,
    input: UpsertMaintenanceRecordInput,
  ): Promise<MaintenanceRecord> {
    await this.assertMembership(user, organizationId);
    await this.loadPropertyRow(user, organizationId, propertyId);
    await this.loadMaintenanceRow(user, organizationId, propertyId, recordId);
    const fields = normalizeMaintenanceInput(input, { partial: true });
    const patch: Record<string, unknown> = {};
    if (fields.occurredOn !== undefined) patch.occurred_on = fields.occurredOn;
    if (fields.category !== undefined) patch.category = fields.category;
    if (fields.summary !== undefined) patch.summary = fields.summary;
    if (fields.vendorName !== undefined) patch.vendor_name = fields.vendorName;
    if (fields.cost !== undefined) patch.cost = fields.cost;
    if (fields.status !== undefined) patch.status = fields.status;
    if (fields.notes !== undefined) patch.notes = fields.notes;
    if (Object.keys(patch).length === 0) {
      throw new BadRequestException('No maintenance fields to update');
    }

    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('property_maintenance_records')
      .update(patch)
      .eq('organization_id', organizationId)
      .eq('property_id', propertyId)
      .eq('id', recordId)
      .select(MAINTENANCE_COLUMNS)
      .single();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return toMaintenanceRecord(data as MaintenanceRow);
  }

  async deleteMaintenance(
    user: AuthenticatedUser,
    organizationId: string,
    propertyId: string,
    recordId: string,
  ): Promise<{ ok: true }> {
    await this.assertMembership(user, organizationId);
    await this.loadPropertyRow(user, organizationId, propertyId);
    await this.loadMaintenanceRow(user, organizationId, propertyId, recordId);

    const client = this.supabase.forUser(user.accessToken);
    const { error } = await client
      .from('property_maintenance_records')
      .delete()
      .eq('organization_id', organizationId)
      .eq('property_id', propertyId)
      .eq('id', recordId);

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return { ok: true };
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
      .select(PROPERTY_COLUMNS)
      .eq('organization_id', organizationId)
      .eq('id', propertyId)
      .maybeSingle();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    if (!data) {
      throw new NotFoundException('Property not found');
    }

    return data as unknown as PropertyRow;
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

  private async loadCurrentResident(
    user: AuthenticatedUser,
    organizationId: string,
    residentId: string | null,
  ) {
    if (!residentId) {
      return null;
    }
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('residents')
      .select('id, organization_id, full_name, email, phone')
      .eq('organization_id', organizationId)
      .eq('id', residentId)
      .maybeSingle();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    return data ? toResident(data as ResidentRow) : null;
  }

  private async listMaintenanceRecords(
    user: AuthenticatedUser,
    organizationId: string,
    propertyId: string,
  ): Promise<MaintenanceRecord[]> {
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('property_maintenance_records')
      .select(MAINTENANCE_COLUMNS)
      .eq('organization_id', organizationId)
      .eq('property_id', propertyId)
      .order('occurred_on', { ascending: false });

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return ((data ?? []) as MaintenanceRow[]).map((row) =>
      toMaintenanceRecord(row),
    );
  }

  private async loadMaintenanceRow(
    user: AuthenticatedUser,
    organizationId: string,
    propertyId: string,
    recordId: string,
  ): Promise<MaintenanceRow> {
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('property_maintenance_records')
      .select(MAINTENANCE_COLUMNS)
      .eq('organization_id', organizationId)
      .eq('property_id', propertyId)
      .eq('id', recordId)
      .maybeSingle();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    if (!data) {
      throw new NotFoundException('Maintenance record not found');
    }
    return data as MaintenanceRow;
  }

  private async assertResidentInOrganization(
    user: AuthenticatedUser,
    organizationId: string,
    residentId: string,
  ) {
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('residents')
      .select('id')
      .eq('organization_id', organizationId)
      .eq('id', residentId)
      .maybeSingle();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    if (!data) {
      throw new BadRequestException(
        'Current resident must belong to this organization',
      );
    }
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
}
