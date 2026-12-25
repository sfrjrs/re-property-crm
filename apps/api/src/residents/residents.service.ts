import {
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import type { Resident, UpsertResidentInput } from '@re-property-crm/shared';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { normalizeResidentInput } from '../properties/property-input.js';
import { toResident, type ResidentRow } from '../properties/property-map.js';
import { SupabaseService } from '../supabase/supabase.service.js';

const RESIDENT_COLUMNS = 'id, organization_id, full_name, email, phone';

@Injectable()
export class ResidentsService {
  constructor(private readonly supabase: SupabaseService) {}

  async list(
    user: AuthenticatedUser,
    organizationId: string,
    query?: string,
  ): Promise<Resident[]> {
    await this.assertMembership(user, organizationId);
    const client = this.supabase.forUser(user.accessToken);
    let request = client
      .from('residents')
      .select(RESIDENT_COLUMNS)
      .eq('organization_id', organizationId)
      .order('full_name');

    const term = query?.trim();
    if (term) {
      const escaped = term.replace(/[%_,]/g, '');
      request = request.or(
        `full_name.ilike.%${escaped}%,email.ilike.%${escaped}%,phone.ilike.%${escaped}%`,
      );
    }

    const { data, error } = await request;
    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return ((data ?? []) as ResidentRow[]).map((row) => toResident(row));
  }

  async create(
    user: AuthenticatedUser,
    organizationId: string,
    input: UpsertResidentInput,
  ): Promise<Resident> {
    await this.assertMembership(user, organizationId);
    const fields = normalizeResidentInput(input);
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('residents')
      .insert({
        organization_id: organizationId,
        full_name: fields.fullName,
        email: fields.email,
        phone: fields.phone,
      })
      .select(RESIDENT_COLUMNS)
      .single();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return toResident(data as ResidentRow);
  }

  async update(
    user: AuthenticatedUser,
    organizationId: string,
    residentId: string,
    input: UpsertResidentInput,
  ): Promise<Resident> {
    await this.assertMembership(user, organizationId);
    await this.loadResident(user, organizationId, residentId);
    const fields = normalizeResidentInput(input, { partial: true });
    const patch: Record<string, unknown> = {};
    if (fields.fullName !== undefined) patch.full_name = fields.fullName;
    if (fields.email !== undefined) patch.email = fields.email;
    if (fields.phone !== undefined) patch.phone = fields.phone;

    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('residents')
      .update(patch)
      .eq('organization_id', organizationId)
      .eq('id', residentId)
      .select(RESIDENT_COLUMNS)
      .single();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return toResident(data as ResidentRow);
  }

  async delete(
    user: AuthenticatedUser,
    organizationId: string,
    residentId: string,
  ): Promise<{ ok: true }> {
    await this.assertMembership(user, organizationId);
    await this.loadResident(user, organizationId, residentId);
    const client = this.supabase.forUser(user.accessToken);
    const { error } = await client
      .from('residents')
      .delete()
      .eq('organization_id', organizationId)
      .eq('id', residentId);

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return { ok: true };
  }

  private async loadResident(
    user: AuthenticatedUser,
    organizationId: string,
    residentId: string,
  ): Promise<ResidentRow> {
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('residents')
      .select(RESIDENT_COLUMNS)
      .eq('organization_id', organizationId)
      .eq('id', residentId)
      .maybeSingle();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    if (!data) {
      throw new NotFoundException('Resident not found');
    }
    return data as ResidentRow;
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
