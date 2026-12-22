export type MemberRole = 'owner' | 'admin' | 'manager' | 'staff';

export interface Organization {
  id: string;
  name: string;
  slug: string;
}

export interface OrganizationMembership {
  organizationId: string;
  role: MemberRole;
  organization: Organization;
}

export interface Property {
  id: string;
  organizationId: string;
  name: string;
  addressLine1: string;
  city: string;
  region: string;
  postalCode: string;
}

export interface UpsertPropertyInput {
  name: string;
  addressLine1: string;
  city: string;
  region: string;
  postalCode: string;
}

/** One row in the address line 1 autocomplete list. */
export interface AddressSuggestion {
  id: string;
  label: string;
  addressLine1: string;
  city: string;
  region: string;
  postalCode: string;
  /** Present for ranking; not required by the UI. */
  source?: 'census' | 'geoapify' | 'nominatim';
}

export interface PropertyPhoto {
  id: string;
  organizationId: string;
  propertyId: string;
  sortOrder: number;
  url: string;
}

export interface PropertyWithPhotos extends Property {
  photos: PropertyPhoto[];
}

export interface SessionUser {
  id: string;
  email: string | null;
}

export interface MeResponse {
  user: SessionUser;
  memberships: OrganizationMembership[];
}
