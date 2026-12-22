import { Component, inject, signal } from '@angular/core';
import { email, form, FormField, required } from '@angular/forms/signals';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';

interface LoginCredentials {
  email: string;
  password: string;
}

@Component({
  selector: 'app-login-page',
  imports: [FormField],
  templateUrl: './login-page.html',
  styleUrl: './login-page.scss',
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly configured = this.auth.isConfigured;
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected readonly credentials = signal<LoginCredentials>({
    email: '',
    password: '',
  });

  protected readonly credentialsForm = form(this.credentials, (path) => {
    required(path.email);
    email(path.email);
    required(path.password);
  });

  protected async signIn(): Promise<void> {
    const current = this.credentials();
    this.busy.set(true);
    this.error.set(null);

    const message = await this.auth.signIn(current.email, current.password);
    this.busy.set(false);

    if (message) {
      this.error.set(message);
      return;
    }

    await this.router.navigateByUrl('/properties');
  }
}