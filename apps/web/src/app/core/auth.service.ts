import { HttpClient } from '@angular/common/http';
import { computed, inject, Service, signal } from '@angular/core';
import type { EmailOtpType, Session } from '@supabase/supabase-js';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { isSupabaseConfigured, supabase } from './supabase.client';

@Service()
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly sessionSignal = signal<Session | null>(null);
  private readonly readyPromise: Promise<void>;
  private resolveReady: () => void = () => undefined;

  readonly session = this.sessionSignal.asReadonly();
  readonly isConfigured = isSupabaseConfigured;
  readonly isSignedIn = computed(() => Boolean(this.sessionSignal()));
  readonly userId = computed(() => this.sessionSignal()?.user.id ?? null);
  readonly sessionEmail = computed(
    () => this.sessionSignal()?.user.email ?? null,
  );

  constructor() {
    this.readyPromise = new Promise<void>((resolve) => {
      this.resolveReady = resolve;
    });

    if (!supabase) {
      this.resolveReady();
      return;
    }

    void supabase.auth.getSession().then(({ data }) => {
      this.sessionSignal.set(data.session);
      this.resolveReady();
    });

    supabase.auth.onAuthStateChange((_event, session) => {
      this.sessionSignal.set(session);
    });
  }

  whenReady(): Promise<void> {
    return this.readyPromise;
  }

  async signIn(email: string, password: string): Promise<string | null> {
    if (!supabase) {
      return 'Add your Supabase URL and publishable key in apps/web/src/environments/environment.ts.';
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      return error.message;
    }

    const accessToken = data.session?.access_token;
    if (accessToken) {
      try {
        await firstValueFrom(
          this.http.post(
            `${environment.apiBaseUrl}/auth/password-established`,
            {},
            { headers: { Authorization: `Bearer ${accessToken}` } },
          ),
        );
      } catch {
        // Sign-in already succeeded. The flag can be marked on a later visit.
      }
    }

    return null;
  }

  async requestPasswordReset(email: string, redirectTo: string): Promise<void> {
    if (!supabase) {
      throw new Error(
        'Add your Supabase URL and publishable key in apps/web/src/environments/environment.ts.',
      );
    }

    await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  }

  async updatePassword(password: string): Promise<string | null> {
    if (!supabase) {
      return 'Add your Supabase URL and publishable key in apps/web/src/environments/environment.ts.';
    }

    const { data, error } = await supabase.auth.updateUser({ password });
    if (error) {
      return 'Could not update your password. Try again.';
    }

    const accessToken =
      data.user && this.sessionSignal()?.access_token
        ? this.sessionSignal()?.access_token
        : (await supabase.auth.getSession()).data.session?.access_token;
    if (accessToken) {
      try {
        await firstValueFrom(
          this.http.post(
            `${environment.apiBaseUrl}/auth/password-established`,
            {},
            { headers: { Authorization: `Bearer ${accessToken}` } },
          ),
        );
      } catch {
        // Password already changed. The flag can be marked on a later visit.
      }
    }

    await this.refreshSession();
    return null;
  }

  async sendMagicLink(email: string, redirectTo: string): Promise<void> {
    if (!supabase) {
      throw new Error(
        'Add your Supabase URL and publishable key in apps/web/src/environments/environment.ts.',
      );
    }

    await supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: redirectTo,
      },
    });
  }

  async verifyOtp(tokenHash: string, type: string): Promise<string | null> {
    if (!supabase) {
      return 'Sign-in is not configured.';
    }
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as EmailOtpType,
    });
    return error?.message ?? null;
  }

  async exchangeCode(code: string): Promise<string | null> {
    if (!supabase) {
      return 'Sign-in is not configured.';
    }
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    return error?.message ?? null;
  }

  async refreshSession(): Promise<Session | null> {
    if (!supabase) {
      return null;
    }
    const { data } = await supabase.auth.getSession();
    this.sessionSignal.set(data.session);
    return data.session;
  }

  async signOut(): Promise<void> {
    await supabase?.auth.signOut();
  }

  accessToken(): string | null {
    return this.sessionSignal()?.access_token ?? null;
  }
}
