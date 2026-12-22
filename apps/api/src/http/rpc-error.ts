import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

const NOT_FOUND = [
  'Invite not found',
  'Organization not found',
  'Pending invite not found',
  'Email change not found',
  'No owner or pending invite found',
];

const FORBIDDEN = [
  'Platform admin access required',
  'Sign in to accept this invite',
  'Invite email does not match the signed-in user',
  'Confirm your email before accepting this invite',
];

const CONFLICT = [
  'Invite has already been accepted',
  'Organization already has an owner',
  'Organization already has an accepted owner',
  'Email is already in use',
  'An email change is already pending',
  'An owner transfer is already pending',
  'Email change has already been confirmed',
  'Organization owner has changed',
];

export function throwRpcError(error: { message?: string } | null): never {
  const message = error?.message?.trim() || 'Request failed';

  if (NOT_FOUND.some((item) => message.includes(item))) {
    throw new NotFoundException(firstMatch(message, NOT_FOUND) ?? message);
  }
  if (FORBIDDEN.some((item) => message.includes(item))) {
    throw new ForbiddenException(firstMatch(message, FORBIDDEN) ?? message);
  }
  if (CONFLICT.some((item) => message.includes(item))) {
    throw new ConflictException(firstMatch(message, CONFLICT) ?? message);
  }
  if (
    message.includes('required') ||
    message.includes('expired') ||
    message.includes('revoked') ||
    message.includes('canceled') ||
    message.includes('must') ||
    message.includes('invalid') ||
    message.includes('different')
  ) {
    throw new BadRequestException(stripRpcPrefix(message));
  }

  throw new InternalServerErrorException(stripRpcPrefix(message));
}

function firstMatch(message: string, candidates: string[]): string | undefined {
  return candidates.find((item) => message.includes(item));
}

function stripRpcPrefix(message: string): string {
  return message.replace(/^.*ERROR:\s*/i, '').trim();
}
