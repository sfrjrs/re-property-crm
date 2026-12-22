import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EmailStatus } from '@re-property-crm/shared';

export interface OutboundEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

@Injectable()
export class EmailSender {
  constructor(private readonly config: ConfigService) {}

  /**
   * Sends mail when EMAIL_PROVIDER=resend and credentials are present.
   * Missing config or a provider error returns not_sent instead of throwing.
   * Callers must not log tokens or full invite URLs.
   */
  async send(message: OutboundEmail): Promise<EmailStatus> {
    const provider = this.config.get<string>('EMAIL_PROVIDER')?.trim();
    const apiKey =
      this.config.get<string>('EMAIL_API_KEY')?.trim() ||
      this.config.get<string>('RESEND_API_KEY')?.trim();
    const from = this.config.get<string>('EMAIL_FROM')?.trim();

    if (provider !== 'resend' || !apiKey || !from) {
      return 'not_sent';
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html ?? message.text,
        }),
      });

      return response.ok ? 'sent' : 'not_sent';
    } catch {
      return 'not_sent';
    }
  }
}
