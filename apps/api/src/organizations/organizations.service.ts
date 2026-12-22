import { Injectable, InternalServerErrorException } from '@nestjs/common';
import type {
  MeResponse,
  OrganizationMembership,
} from '@re-property-crm/shared';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { SupabaseService } from '../supabase/supabase.service.js';

interface MembershipRow {
  organization_id: string;
  role: OrganizationMembership['role'];
  organizations: {
    id: string;
    name: string;
    slug: string;
  } | null;
}

@Injectable()
export class OrganizationsService {
  constructor(private readonly supabase: SupabaseService) {}

  async getMe(user: AuthenticatedUser): Promise<MeResponse> {
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client
      .from('organization_members')
      .select('organization_id, role, organizations(id, name, slug)')
      .eq('user_id', user.id);

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    const memberships = ((data ?? []) as unknown as MembershipRow[])
      .filter((row) => row.organizations)
      .map((row) => ({
        organizationId: row.organization_id,
        role: row.role,
        organization: {
          id: row.organizations!.id,
          name: row.organizations!.name,
          slug: row.organizations!.slug,
        },
      }));

    const { data: isPlatformAdmin, error: adminError } =
      await client.rpc('is_platform_admin');
    if (adminError) {
      throw new InternalServerErrorException(adminError.message);
    }

    return {
      user: { id: user.id, email: user.email },
      memberships,
      isPlatformAdmin: isPlatformAdmin === true,
    };
  }
}
