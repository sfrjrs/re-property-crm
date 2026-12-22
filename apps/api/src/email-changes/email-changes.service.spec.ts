import { InternalServerErrorException } from '@nestjs/common';
import { EmailChangesService } from './email-changes.service.js';
import type { AuthUsersService } from '../auth/auth-users.service.js';
import type { EmailSender } from '../email/email.sender.js';
import type { SupabaseService } from '../supabase/supabase.service.js';

describe('EmailChangesService.confirm', () => {
  it('retries the Auth email update and only then finalizes the change', async () => {
    const prepared = {
      data: {
        userId: 'user-1',
        oldEmail: 'old@example.com',
        newEmail: 'new@example.com',
        alreadyConfirmed: false,
      },
      error: null,
    };
    const rpc = vi
      .fn()
      .mockResolvedValueOnce(prepared)
      .mockResolvedValueOnce(prepared)
      .mockResolvedValueOnce({ data: { confirmed: true }, error: null });

    const updateEmail = vi
      .fn()
      .mockRejectedValueOnce(new InternalServerErrorException('Auth update failed'))
      .mockResolvedValueOnce(undefined);

    const send = vi.fn().mockResolvedValue('sent');
    const service = new EmailChangesService(
      { forAdmin: () => ({ rpc }) } as unknown as SupabaseService,
      { updateEmail } as unknown as AuthUsersService,
      { send } as unknown as EmailSender,
    );

    await expect(service.confirm('token-1')).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('prepare_email_change', {
      p_token: 'token-1',
    });
    expect(send).not.toHaveBeenCalled();

    await expect(service.confirm('token-1')).resolves.toEqual({
      status: 'confirmed',
    });
    expect(updateEmail).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenNthCalledWith(3, 'finalize_email_change', {
      p_token: 'token-1',
    });
    expect(send).toHaveBeenCalledTimes(1);
  });
});
