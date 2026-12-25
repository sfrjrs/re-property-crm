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

export type PropertyType =
  | 'single_family'
  | 'condo'
  | 'townhome'
  | 'multifamily'
  | 'commercial'
  | 'land'
  | 'other';

export type OccupancyStatus = 'occupied' | 'vacant' | 'under_maintenance';

export type ConditionRating =
  | 'excellent'
  | 'good'
  | 'fair'
  | 'poor'
  | 'needs_rehab';

export type MaintenanceCategory =
  | 'general'
  | 'plumbing'
  | 'electrical'
  | 'hvac'
  | 'roofing'
  | 'appliance'
  | 'exterior'
  | 'inspection'
  | 'other';

export type MaintenanceStatus = 'scheduled' | 'in_progress' | 'completed';

export interface PropertyAppliance {
  id: string;
  name: string;
  warrantyExpiresOn: string | null;
}

export interface PropertyComputedMetrics {
  equity: number | null;
  ltv: number | null;
  monthlyCashFlow: number | null;
  capRate: number | null;
  daysUntilLeaseEnd: number | null;
}

export interface Resident {
  id: string;
  organizationId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
}

export interface UpsertResidentInput {
  fullName: string;
  email?: string | null;
  phone?: string | null;
}

export interface MaintenanceRecord {
  id: string;
  organizationId: string;
  propertyId: string;
  occurredOn: string;
  category: MaintenanceCategory;
  summary: string;
  vendorName: string | null;
  cost: number | null;
  status: MaintenanceStatus;
  notes: string | null;
  createdAt: string;
}

export interface UpsertMaintenanceRecordInput {
  occurredOn: string;
  category?: MaintenanceCategory;
  summary: string;
  vendorName?: string | null;
  cost?: number | null;
  status?: MaintenanceStatus;
  notes?: string | null;
}

export interface Property {
  id: string;
  organizationId: string;
  name: string;
  addressLine1: string;
  city: string;
  region: string;
  postalCode: string;
  latitude: number | null;
  longitude: number | null;
  propertyType: PropertyType | null;
  bedrooms: number | null;
  bathrooms: number | null;
  livingAreaSqft: number | null;
  lotSizeSqft: number | null;
  yearBuilt: number | null;
  parkingGarage: string | null;
  purchasePrice: number | null;
  purchaseDate: string | null;
  estimatedMarketValue: number | null;
  loanBalance: number | null;
  lenderName: string | null;
  loanInterestRate: number | null;
  loanMaturityDate: string | null;
  monthlyMortgagePayment: number | null;
  monthlyRent: number | null;
  occupancyStatus: OccupancyStatus | null;
  leaseStartDate: string | null;
  leaseEndDate: string | null;
  securityDeposit: number | null;
  currentResidentId: string | null;
  annualPropertyTax: number | null;
  insuranceCarrier: string | null;
  annualInsurancePremium: number | null;
  insuranceRenewalDate: string | null;
  hoaName: string | null;
  monthlyHoaDues: number | null;
  hoaContact: string | null;
  conditionRating: ConditionRating | null;
  roofInstallYear: number | null;
  hvacInstallYear: number | null;
  lastInspectionDate: string | null;
  appliances: PropertyAppliance[];
  computed: PropertyComputedMetrics;
}

export interface UpsertPropertyInput {
  name: string;
  addressLine1: string;
  city: string;
  region: string;
  postalCode: string;
  latitude?: number | null;
  longitude?: number | null;
  propertyType?: PropertyType | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  livingAreaSqft?: number | null;
  lotSizeSqft?: number | null;
  yearBuilt?: number | null;
  parkingGarage?: string | null;
  purchasePrice?: number | null;
  purchaseDate?: string | null;
  estimatedMarketValue?: number | null;
  loanBalance?: number | null;
  lenderName?: string | null;
  loanInterestRate?: number | null;
  loanMaturityDate?: string | null;
  monthlyMortgagePayment?: number | null;
  monthlyRent?: number | null;
  occupancyStatus?: OccupancyStatus | null;
  leaseStartDate?: string | null;
  leaseEndDate?: string | null;
  securityDeposit?: number | null;
  currentResidentId?: string | null;
  annualPropertyTax?: number | null;
  insuranceCarrier?: string | null;
  annualInsurancePremium?: number | null;
  insuranceRenewalDate?: string | null;
  hoaName?: string | null;
  monthlyHoaDues?: number | null;
  hoaContact?: string | null;
  conditionRating?: ConditionRating | null;
  roofInstallYear?: number | null;
  hvacInstallYear?: number | null;
  lastInspectionDate?: string | null;
  appliances?: PropertyAppliance[] | null;
}

export type UpdatePropertyInput = Partial<UpsertPropertyInput>;

/** One row in the address line 1 autocomplete list. */
export interface AddressSuggestion {
  id: string;
  label: string;
  addressLine1: string;
  city: string;
  region: string;
  postalCode: string;
  latitude?: number | null;
  longitude?: number | null;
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
  currentResident: Resident | null;
  maintenanceRecords: MaintenanceRecord[];
}

export interface SessionUser {
  id: string;
  email: string | null;
}

export interface MeResponse {
  user: SessionUser;
  memberships: OrganizationMembership[];
  isPlatformAdmin: boolean;
}

export type EmailStatus = 'sent' | 'not_sent';

export type InvitePreviewStatus =
  | 'pending'
  | 'accepted'
  | 'expired'
  | 'revoked'
  | 'not_found';

export type InviteNextStep = 'set_password' | 'sign_in';

export interface InvitePreview {
  status: InvitePreviewStatus;
  organizationName?: string | null;
  maskedEmail?: string | null;
  /** Present for pending invites. Tells the signed-out page which password step to show. */
  nextStep?: InviteNextStep;
}

export interface AcceptInviteResponse {
  status: 'accepted';
  organizationId: string;
  organizationName: string | null;
  role: MemberRole;
}

export interface InvitePasswordInput {
  password: string;
}

export interface InvitePasswordSetupResponse {
  maskedEmail?: string | null;
  status: 'accepted' | 'password_set';
  organizationId?: string;
  organizationName?: string | null;
  role?: MemberRole;
}

export interface SignInRequiredError {
  code: 'sign_in_required';
  maskedEmail: string | null;
  message: string;
}

export interface PasswordEstablishedResponse {
  status: 'ok';
}

export type AdminInviteStatus = 'accepted' | 'pending' | 'expired' | 'revoked';

export type PreviousOwnerDisposition = 'keep_admin' | 'remove';

export interface AdminOrganizationOwner {
  userId: string | null;
  email: string | null;
  name: string | null;
}

export interface AdminPendingEmailChange {
  id: string;
  newEmail: string;
  expiresAt: string;
}

export interface AdminPendingTransfer {
  inviteId: string;
  email: string;
  name: string | null;
  expiresAt: string;
  previousOwnerDisposition: PreviousOwnerDisposition | null;
}

export interface AdminOrganization {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  owner: AdminOrganizationOwner;
  inviteStatus: AdminInviteStatus;
  inviteId: string | null;
  inviteExpiresAt: string | null;
  pendingEmailChange: AdminPendingEmailChange | null;
  pendingTransfer: AdminPendingTransfer | null;
  memberCount: number;
  ownerBelongsToMultipleOrganizations: boolean;
}

export interface CreateOrganizationInput {
  name: string;
  ownerEmail: string;
  ownerName?: string;
}

export interface CreateOrganizationResponse {
  organizationId: string;
  inviteId: string;
  inviteLink: string;
  emailStatus: EmailStatus;
  ownerBelongsToMultipleOrganizations: boolean;
}

export interface InviteLinkResponse {
  inviteId: string;
  inviteLink: string;
  emailStatus: EmailStatus;
}

export interface UpdateOwnerNameInput {
  name: string;
}

export interface OwnerEmailChangeInput {
  newEmail: string;
}

export interface OwnerEmailChangeResponse {
  changeId?: string;
  inviteId?: string;
  confirmLink?: string;
  inviteLink?: string;
  emailStatus: EmailStatus;
  ownerBelongsToMultipleOrganizations: boolean;
}

export interface EmailChangeLinkResponse {
  changeId: string;
  confirmLink: string;
  emailStatus: EmailStatus;
}

export interface OwnerTransferInput {
  email: string;
  name?: string;
  previousOwner?: PreviousOwnerDisposition;
}

export interface OwnerTransferResponse {
  inviteId: string;
  inviteLink: string;
  emailStatus: EmailStatus;
  kind: 'initial' | 'transfer';
  ownerBelongsToMultipleOrganizations: boolean;
}

export interface EmailChangePreview {
  status: 'pending' | 'confirmed' | 'expired' | 'canceled' | 'not_found';
  maskedEmail?: string | null;
}

export interface ConfirmEmailChangeResponse {
  status: 'confirmed';
}
