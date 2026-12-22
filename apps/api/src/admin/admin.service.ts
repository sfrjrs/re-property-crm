import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AdminOrganization,
  CreateOrganizationInput,
  CreateOrganizationResponse,
  EmailChangeLinkResponse,
  InviteLinkResponse,
  OwnerEmailChangeInput,
  OwnerEmailChangeResponse,
  OwnerTransferInput,
  OwnerTransferResponse,
  UpdateOwnerNameInput,
} from '@re-property-crm/shared';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { AuthUsersService } from '../auth/auth-users.service.js';
import { emailChangeLink, inviteLink } from '../email/app-public-url.js';
import { EmailSender } from '../email/email.sender.js';
import { throwRpcError } from '../http/rpc-error.js';
import { SupabaseService } from '../supabase/supabase.service.js';
import {
  emailChangeExpiry,
  generateToken,
  hashToken,
  inviteExpiry,
} from '../tokens/token.js';

@Injectable()
export class AdminService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly authUsers: AuthUsersService,
    private readonly email: EmailSender,
    private readonly config: ConfigService,
  ) {}

  async listOrganizations(
    user: AuthenticatedUser,
  ): Promise<AdminOrganization[]> {
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client.rpc('admin_list_organizations');
    if (error) {
      throwRpcError(error);
    }
    return Array.isArray(data) ? (data as AdminOrganization[]) : [];
  }

  async createOrganization(
    user: AuthenticatedUser,
    input: CreateOrganizationInput,
  ): Promise<CreateOrganizationResponse> {
    const name = input.name?.trim() ?? '';
    const ownerEmail = normalizeEmail(input.ownerEmail);
    const ownerName = input.ownerName?.trim() || undefined;
    if (!name) {
      throw new BadRequestException('Organization name is required');
    }

    await this.authUsers.ensureUser(ownerEmail);

    const token = generateToken();
    const expiresAt = inviteExpiry().toISOString();
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client.rpc('admin_create_organization', {
      p_name: name,
      p_owner_email: ownerEmail,
      p_owner_name: ownerName ?? null,
      p_token_hash: hashToken(token),
      p_expires_at: expiresAt,
    });
    if (error) {
      throwRpcError(error);
    }

    const row = asRecord(data);
    const organizationName =
      typeof row.organizationName === 'string' ? row.organizationName : name;
    const emailStatus = await this.sendInviteEmail(
      ownerEmail,
      organizationName,
      token,
    );

    return {
      organizationId: asString(row.organizationId),
      inviteId: asString(row.inviteId),
      inviteLink: inviteLink(this.config, token),
      emailStatus,
      ownerBelongsToMultipleOrganizations:
        row.ownerBelongsToMultipleOrganizations === true,
    };
  }

  async resendInvite(
    user: AuthenticatedUser,
    inviteId: string,
  ): Promise<InviteLinkResponse> {
    const token = generateToken();
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client.rpc('admin_resend_invite', {
      p_invite_id: inviteId,
      p_token_hash: hashToken(token),
      p_expires_at: inviteExpiry().toISOString(),
    });
    if (error) {
      throwRpcError(error);
    }

    const row = asRecord(data);
    const email = asString(row.email);
    const organizationName = asString(
      row.organizationName,
      'your organization',
    );
    const emailStatus = await this.sendInviteEmail(
      email,
      organizationName,
      token,
    );

    return {
      inviteId: asString(row.inviteId, inviteId),
      inviteLink: inviteLink(this.config, token),
      emailStatus,
    };
  }

  async revokeInvite(user: AuthenticatedUser, inviteId: string) {
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client.rpc('admin_revoke_invite', {
      p_invite_id: inviteId,
    });
    if (error) {
      throwRpcError(error);
    }
    return data;
  }

  async updateOwnerName(
    user: AuthenticatedUser,
    organizationId: string,
    input: UpdateOwnerNameInput,
  ) {
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client.rpc('admin_update_owner_name', {
      p_organization_id: organizationId,
      p_name: input.name ?? '',
    });
    if (error) {
      throwRpcError(error);
    }
    return data;
  }

  async startOwnerEmailChange(
    user: AuthenticatedUser,
    organizationId: string,
    input: OwnerEmailChangeInput,
  ): Promise<OwnerEmailChangeResponse> {
    const newEmail = normalizeEmail(input.newEmail);
    const organizations = await this.listOrganizations(user);
    const organization = organizations.find((item) => item.id === organizationId);
    if (!organization) {
      throw new BadRequestException('Organization not found');
    }

    const taken = await this.authUsers.findByEmail(newEmail);
    const token = generateToken();
    const client = this.supabase.forUser(user.accessToken);

    if (
      organization.inviteStatus !== 'accepted' &&
      organization.owner.userId == null
    ) {
      // Pending initial invite: rotate the invite email and token.
      // Reuse the new address if it already has an account.
      // If an unused pre-created auth user exists for the old email and that
      // user has no memberships and never signed in, leave the unused user.
      // Do not delete users that have signed in.
      await this.authUsers.ensureUser(newEmail);

      const { data, error } = await client.rpc(
        'admin_update_pending_invite_email',
        {
          p_organization_id: organizationId,
          p_new_email: newEmail,
          p_token_hash: hashToken(token),
          p_expires_at: inviteExpiry().toISOString(),
        },
      );
      if (error) {
        throwRpcError(error);
      }

      const row = asRecord(data);
      const emailStatus = await this.sendInviteEmail(
        newEmail,
        asString(row.organizationName, organization.name),
        token,
      );
      return {
        inviteId: asString(row.inviteId),
        inviteLink: inviteLink(this.config, token),
        emailStatus,
        ownerBelongsToMultipleOrganizations: false,
      };
    }

    if (taken && taken.id !== organization.owner.userId) {
      throw new ConflictException('Email is already in use');
    }

    const { data, error } = await client.rpc('admin_start_owner_email_change', {
      p_organization_id: organizationId,
      p_new_email: newEmail,
      p_token_hash: hashToken(token),
      p_expires_at: emailChangeExpiry().toISOString(),
    });
    if (error) {
      throwRpcError(error);
    }

    const row = asRecord(data);
    const emailStatus = await this.email.send({
      to: newEmail,
      subject: 'Confirm your new sign-in email',
      text: `Confirm the email change for ${asString(row.organizationName, organization.name)}: ${emailChangeLink(this.config, token)}`,
    });

    return {
      changeId: asString(row.changeId),
      confirmLink: emailChangeLink(this.config, token),
      emailStatus,
      ownerBelongsToMultipleOrganizations:
        row.ownerBelongsToMultipleOrganizations === true,
    };
  }

  async resendEmailChange(
    user: AuthenticatedUser,
    changeId: string,
  ): Promise<EmailChangeLinkResponse> {
    const token = generateToken();
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client.rpc('admin_resend_email_change', {
      p_change_id: changeId,
      p_token_hash: hashToken(token),
      p_expires_at: emailChangeExpiry().toISOString(),
    });
    if (error) {
      throwRpcError(error);
    }

    const row = asRecord(data);
    const newEmail = asString(row.newEmail);
    const emailStatus = await this.email.send({
      to: newEmail,
      subject: 'Confirm your new sign-in email',
      text: `Confirm the email change for ${asString(row.organizationName, 'your organization')}: ${emailChangeLink(this.config, token)}`,
    });

    return {
      changeId: asString(row.changeId, changeId),
      confirmLink: emailChangeLink(this.config, token),
      emailStatus,
    };
  }

  async cancelEmailChange(user: AuthenticatedUser, changeId: string) {
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client.rpc('admin_cancel_email_change', {
      p_change_id: changeId,
    });
    if (error) {
      throwRpcError(error);
    }
    return data;
  }

  async startOwnerTransfer(
    user: AuthenticatedUser,
    organizationId: string,
    input: OwnerTransferInput,
  ): Promise<OwnerTransferResponse> {
    const email = normalizeEmail(input.email);
    const previousOwner = input.previousOwner ?? 'keep_admin';
    if (previousOwner !== 'keep_admin' && previousOwner !== 'remove') {
      throw new BadRequestException(
        'previousOwner must be keep_admin or remove',
      );
    }

    await this.authUsers.ensureUser(email);

    const token = generateToken();
    const client = this.supabase.forUser(user.accessToken);
    const { data, error } = await client.rpc('admin_start_owner_transfer', {
      p_organization_id: organizationId,
      p_email: email,
      p_name: input.name?.trim() || null,
      p_previous_owner: previousOwner,
      p_token_hash: hashToken(token),
      p_expires_at: inviteExpiry().toISOString(),
    });
    if (error) {
      throwRpcError(error);
    }

    const row = asRecord(data);
    const emailStatus = await this.sendInviteEmail(
      email,
      asString(row.organizationName, 'your organization'),
      token,
    );

    return {
      inviteId: asString(row.inviteId),
      inviteLink: inviteLink(this.config, token),
      emailStatus,
      kind: row.kind === 'transfer' ? 'transfer' : 'initial',
      ownerBelongsToMultipleOrganizations:
        row.ownerBelongsToMultipleOrganizations === true,
    };
  }

  private async sendInviteEmail(
    to: string,
    organizationName: string,
    token: string,
  ) {
    return this.email.send({
      to,
      subject: `You're invited to ${organizationName}`,
      text: `Accept your invite to ${organizationName}: ${inviteLink(this.config, token)}`,
    });
  }
}

function normalizeEmail(value: string | undefined): string {
  const email = value?.trim().toLowerCase() ?? '';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new BadRequestException('A valid email is required');
  }
  return email;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new InternalServerErrorException('Unexpected admin response');
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}
