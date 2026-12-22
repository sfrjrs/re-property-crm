import type {
  InvitePreview,
  InvitePreviewStatus,
} from '@re-property-crm/shared';

const PREVIEW_STATUSES: InvitePreviewStatus[] = [
  'pending',
  'accepted',
  'expired',
  'revoked',
  'not_found',
];

/** Keep the first character of the local part: j***@example.com */
export function maskEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  const at = normalized.indexOf('@');
  if (at < 1) {
    return '***';
  }
  return `${normalized[0]}***@${normalized.slice(at + 1)}`;
}

export function mapInvitePreview(payload: unknown): InvitePreview {
  const row =
    payload && typeof payload === 'object'
      ? (payload as Record<string, unknown>)
      : {};
  const status = PREVIEW_STATUSES.includes(row.status as InvitePreviewStatus)
    ? (row.status as InvitePreviewStatus)
    : 'not_found';

  if (status === 'not_found') {
    return { status };
  }

  return {
    status,
    organizationName:
      typeof row.organizationName === 'string' ? row.organizationName : null,
    maskedEmail: typeof row.maskedEmail === 'string' ? row.maskedEmail : null,
  };
}
