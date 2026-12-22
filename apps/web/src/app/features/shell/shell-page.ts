import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { OrganizationService } from '../../core/organization.service';

@Component({
  selector: 'app-shell-page',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './shell-page.html',
  styleUrl: './shell-page.scss',
})
export class ShellPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly organizations = inject(OrganizationService);

  protected onOrganizationChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.organizations.select(value);
  }

  protected async signOut(): Promise<void> {
    this.organizations.resetForSignOut();
    await this.auth.signOut();
    await this.router.navigateByUrl('/login');
  }
}