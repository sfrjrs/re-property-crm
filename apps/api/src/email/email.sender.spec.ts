import { ConfigService } from '@nestjs/config';
import { EmailSender } from './email.sender.js';

describe('EmailSender', () => {
  it('returns not_sent when email is unconfigured', async () => {
    const sender = new EmailSender({
      get: () => undefined,
    } as unknown as ConfigService);

    await expect(
      sender.send({
        to: 'owner@example.com',
        subject: 'Invite',
        text: 'Open the invite link from your administrator.',
      }),
    ).resolves.toBe('not_sent');
  });
});
