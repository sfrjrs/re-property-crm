const LOCAL_DEV_ORIGIN = 'http://localhost:4200';

export function normalizeOrigin(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

function addOrigin(origins: Set<string>, value: string | undefined): void {
  if (!value) {
    return;
  }

  const origin = normalizeOrigin(value);
  if (origin) {
    origins.add(origin);
  }
}

export function resolveCorsOrigins(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const origins = new Set<string>([LOCAL_DEV_ORIGIN]);

  addOrigin(origins, env.APP_PUBLIC_URL);

  for (const part of env.CORS_ORIGINS?.split(',') ?? []) {
    addOrigin(origins, part);
  }

  return [...origins];
}
