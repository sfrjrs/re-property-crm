import { computed, Service, signal } from '@angular/core';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './supabase.client';

@Service()
export class AuthService {
  private readonly sessionSignal = signal<Session | null>(null);

  readonly session = this.sessionSignal.asReadonly();
  readonly isConfigured = isSupabaseConfigured;
  readonly isSignedIn = computed(() => Boolean(this.sessionSignal()));
  readonly userId = computed(() => this.sessionSignal()?.user.id ?? null);

  constructor() {
    if (!supabase) {
      return;
    }

    void supabase.auth.getSession().then(({ data }) => {
      this.sessionSignal.set(data.session);
    });

    supabase.auth.onAuthStateChange((_event, session) => {
      this.sessionSignal.set(session);
    });
  }

  async signIn(email: string, password: string): Promise<string | null> {
    if (!supabase) {
      return 'Add your Supabase URL and publishable key in apps/web/src/environments/environment.ts.';
    }

    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return error?.message ?? null;
  }

  async signOut(): Promise<void> {
    await supabase?.auth.signOut();
  }

  accessToken(): string | null {
    return this.sessionSignal()?.access_token ?? null;
  }
}