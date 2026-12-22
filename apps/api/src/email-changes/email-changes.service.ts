import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import type {
  ConfirmEmailChangeResponse,
  EmailChangePreview,
} from '@re-property-crm/shared';
import { AuthUsersService } from '../auth/auth-users.service.js';
import { EmailSender } from '../email/email.sender.js';
import { throwRpcError } from '../http/rpc-error.js';
import { SupabaseService } from '../supabase/supabase.service.js';

@Injectable()
export class EmailChangesService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly authUsers: AuthUsersService,
    private readonly email: EmailSender,
  ) {}

  async lookup(token: string): Promise<EmailChangePreview> {
    const trimmed = token?.trim() ?? '';
    if (!trimmed) {
      return { status: 'not_found' };
    }

    const client = this.supabase.forAnon();
    const { data, error } = await client.rpc('lookup_email_change', {
      p_token: trimmed,
    });
    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    const row = (data ?? {}) as Record<string, unknown>;
    const status = row.status;
    if (
      status !== 'pending' &&
      status !== 'confirmed' &&
      status !== 'expired' &&
      status !== 'canceled' &&
      status !== 'not_found'
    ) {
      return { status: 'not_found' };
    }
    if (status === 'not_found') {
      return { status };
    }
    return {
      status,
      maskedEmail: typeof row.maskedEmail === 'string' ? row.maskedEmail : null,
    };
  }

  async confirm(token: string): Promise<ConfirmEmailChangeResponse> {
    const trimmed = token?.trim() ?? '';
    if (!trimmed) {
      throw new BadRequestException('Email change token is required');
    }

    const client = this.supabase.forAdmin();
    const { data, error } = await client.rpc('prepare_email_change', {
      p_token: trimmed,
    });
    if (error) {
      throwRpcError(error);
    }

    const row = (data ?? {}) as Record<string, unknown>;
    const userId = typeof row.userId === 'string' ? row.userId : '';
    const oldEmail = typeof row.oldEmail === 'string' ? row.oldEmail : '';
    const newEmail = typeof row.newEmail === 'string' ? row.newEmail : '';
    if (!userId || !newEmail) {
      throw new InternalServerErrorException(
        'Email change could not be confirmed',
      );
    }

    // Auth must succeed before the change is marked confirmed. A failed
    // update leaves the row pending so the confirm page can retry.
    await this.authUsers.updateEmail(userId, newEmail);

    const { error: finalizeError } = await client.rpc('finalize_email_change', {
      p_token: trimmed,
    });
    if (finalizeError) {
      throwRpcError(finalizeError);
    }

    if (oldEmail && row.alreadyConfirmed !== true) {
      await this.email.send({
        to: oldEmail,
        subject: 'Your sign-in email was changed',
        text: `The sign-in email for your account was changed to ${newEmail}. If you did not request this, contact your administrator.`,
      });
    }

    return { status: 'confirmed' };
  }
}
