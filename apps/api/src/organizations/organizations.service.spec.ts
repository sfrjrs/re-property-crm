import { OrganizationsService } from './organizations.service.js';
import type { SupabaseService } from '../supabase/supabase.service.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';

describe('OrganizationsService.getMe', () => {
  const user: AuthenticatedUser = {
    id: 'user-1',
    email: 'owner@example.com',
    accessToken: 'token',
  };

  it('includes isPlatformAdmin from the RPC', async () => {
    const client = {
      from: () => ({
        select: () => ({
          eq: async () => ({
            data: [
              {
                organization_id: 'org-1',
                role: 'owner',
                organizations: {
                  id: 'org-1',
                  name: 'Northwind',
                  slug: 'northwind',
                },
              },
            ],
            error: null,
          }),
        }),
      }),
      rpc: async () => ({ data: true, error: null }),
    };
    const supabase = {
      forUser: () => client,
    } as unknown as SupabaseService;

    const service = new OrganizationsService(supabase);
    await expect(service.getMe(user)).resolves.toEqual({
      user: { id: 'user-1', email: 'owner@example.com' },
      memberships: [
        {
          organizationId: 'org-1',
          role: 'owner',
          organization: {
            id: 'org-1',
            name: 'Northwind',
            slug: 'northwind',
          },
        },
      ],
      isPlatformAdmin: true,
    });
  });
});
