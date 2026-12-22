import type { ConfigService } from '@nestjs/config';

export function appPublicUrl(config: ConfigService): string {
  const configured = config.get<string>('APP_PUBLIC_URL')?.trim();
  return (configured || 'http://localhost:4200').replace(/\/$/, '');
}

export function inviteLink(config: ConfigService, token: string): string {
  return `${appPublicUrl(config)}/invite/${token}`;
}

export function emailChangeLink(config: ConfigService, token: string): string {
  return `${appPublicUrl(config)}/confirm-email/${token}`;
}
