import { HttpClient } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import type {
  AdminOrganization,
  CreateOrganizationResponse,
  EmailChangeLinkResponse,
  EmailStatus,
  InviteLinkResponse,
  OwnerEmailChangeResponse,
  OwnerTransferResponse,
  PreviousOwnerDisposition,
} from '@re-property-crm/shared';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { apiErrorMessage } from '../../core/api-error';

type DrawerMode = 'create' | 'edit-name' | 'change-email' | 'transfer' | null;

interface IssuedLink {
  title: string;
  url: string;
  emailStatus: EmailStatus;
}

@Component({
  selector: 'app-admin-organizations-page',
  templateUrl: './admin-organizations-page.html',
  styleUrl: './admin-organizations-page.scss',
})
export class AdminOrganizationsPage {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly drawer = viewChild<ElementRef<HTMLElement>>('drawer');
  private lastTrigger: HTMLElement | null = null;

  protected readonly organizations = signal<AdminOrganization[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly copied = signal(false);
  protected readonly issuedLink = signal<IssuedLink | null>(null);

  protected readonly drawerMode = signal<DrawerMode>(null);
  protected readonly activeOrg = signal<AdminOrganization | null>(null);
  protected readonly formError = signal<string | null>(null);

  protected readonly orgName = signal('');
  protected readonly ownerEmail = signal('');
  protected readonly ownerName = signal('');
  protected readonly newEmail = signal('');
  protected readonly transferEmail = signal('');
  protected readonly transferName = signal('');
  protected readonly previousOwner = signal<PreviousOwnerDisposition>('keep_admin');
  protected readonly pendingRevoke = signal<{
    inviteId: string;
    label: string;
  } | null>(null);

  constructor() {
    void this.reload();
    this.destroyRef.onDestroy(() => this.syncBodyScrollLock(false));
  }

  protected formatDate(value: string | null | undefined): string {
    if (!value) {
      return '—';
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
  }

  protected inviteLabel(org: AdminOrganization): string {
    if (org.inviteStatus === 'accepted') {
      return 'Accepted';
    }
    if (org.inviteStatus === 'revoked') {
      return 'Revoked';
    }
    if (org.inviteStatus === 'expired') {
      return 'Expired';
    }
    return `Pending · expires ${this.formatDate(org.inviteExpiresAt)}`;
  }

  protected inviteBadgeClass(org: AdminOrganization): string {
    if (org.inviteStatus === 'accepted') {
      return 'badge badge--brand';
    }
    if (org.inviteStatus === 'expired' || org.inviteStatus === 'revoked') {
      return 'badge badge--warning';
    }
    return 'badge badge--neutral';
  }

  protected pendingLabel(org: AdminOrganization): string {
    if (org.pendingEmailChange) {
      return `Email change to ${org.pendingEmailChange.newEmail}`;
    }
    if (org.pendingTransfer) {
      const expiry = this.transferExpired(org)
        ? 'expired'
        : `expires ${this.formatDate(org.pendingTransfer.expiresAt)}`;
      return `Transfer to ${org.pendingTransfer.email} · ${expiry}`;
    }
    return '—';
  }

  protected transferExpired(org: AdminOrganization): boolean {
    const expiresAt = org.pendingTransfer?.expiresAt;
    if (!expiresAt) {
      return false;
    }
    return new Date(expiresAt).getTime() <= Date.now();
  }

  protected openCreate(event?: Event): void {
    this.orgName.set('');
    this.ownerEmail.set('');
    this.ownerName.set('');
    this.openDrawer('create', null, event);
  }

  protected openManage(
    org: AdminOrganization,
    mode: Exclude<DrawerMode, 'create' | null>,
    event?: Event,
  ): void {
    this.ownerName.set(org.owner.name ?? '');
    this.newEmail.set('');
    this.transferEmail.set('');
    this.transferName.set('');
    this.previousOwner.set('keep_admin');
    this.openDrawer(mode, org, event);
  }

  protected closeDrawer(): void {
    if (!this.drawerMode()) {
      return;
    }
    this.drawerMode.set(null);
    this.activeOrg.set(null);
    this.formError.set(null);
    this.syncBodyScrollLock(false);
    const trigger = this.lastTrigger;
    this.lastTrigger = null;
    setTimeout(() => trigger?.focus(), 0);
  }

  protected askRevoke(inviteId: string | null, label: string): void {
    if (!inviteId) {
      return;
    }
    this.pendingRevoke.set({ inviteId, label });
  }

  protected cancelRevoke(): void {
    this.pendingRevoke.set(null);
  }

  protected async confirmRevoke(): Promise<void> {
    const pending = this.pendingRevoke();
    if (!pending) {
      return;
    }
    this.pendingRevoke.set(null);
    await this.revokeInviteById(pending.inviteId);
  }

  protected dismissLink(): void {
    this.issuedLink.set(null);
    this.copied.set(false);
  }

  protected async copyIssuedLink(): Promise<void> {
    const url = this.issuedLink()?.url;
    if (!url) {
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      this.copied.set(true);
    } catch {
      this.copied.set(false);
    }
  }

  protected drawerTitle(): string {
    switch (this.drawerMode()) {
      case 'create':
        return 'Add organization';
      case 'edit-name':
        return 'Edit owner name';
      case 'change-email':
        return 'Change owner email';
      case 'transfer':
        return 'Transfer ownership';
      default:
        return 'Organization';
    }
  }

  protected setOrgName(event: Event): void {
    this.orgName.set((event.target as HTMLInputElement).value);
  }

  protected setOwnerEmail(event: Event): void {
    this.ownerEmail.set((event.target as HTMLInputElement).value);
  }

  protected setOwnerName(event: Event): void {
    this.ownerName.set((event.target as HTMLInputElement).value);
  }

  protected setNewEmail(event: Event): void {
    this.newEmail.set((event.target as HTMLInputElement).value);
  }

  protected setTransferEmail(event: Event): void {
    this.transferEmail.set((event.target as HTMLInputElement).value);
  }

  protected setTransferName(event: Event): void {
    this.transferName.set((event.target as HTMLInputElement).value);
  }

  protected async createOrganization(): Promise<void> {
    const name = this.orgName().trim();
    const ownerEmail = this.ownerEmail().trim();
    if (!name || !ownerEmail) {
      this.formError.set('Organization name and owner email are required.');
      return;
    }
    await this.runDrawer(async () => {
      const result = await firstValueFrom(
        this.http.post<CreateOrganizationResponse>(
          `${environment.apiBaseUrl}/admin/organizations`,
          {
            name,
            ownerEmail,
            ownerName: this.ownerName().trim() || undefined,
          },
        ),
      );
      this.showLink(
        result.emailStatus === 'sent' ? 'Invite sent' : 'Invite created',
        result.inviteLink,
        result.emailStatus,
      );
      this.closeDrawer();
      await this.reload();
    });
  }

  protected async saveOwnerName(): Promise<void> {
    const org = this.activeOrg();
    if (!org) {
      return;
    }
    await this.runDrawer(async () => {
      await firstValueFrom(
        this.http.patch(`${environment.apiBaseUrl}/admin/organizations/${org.id}/owner`, {
          name: this.ownerName(),
        }),
      );
      this.closeDrawer();
      await this.reload();
    });
  }

  protected async changeOwnerEmail(): Promise<void> {
    const org = this.activeOrg();
    const newEmail = this.newEmail().trim();
    if (!org || !newEmail) {
      this.formError.set('A new email is required.');
      return;
    }
    await this.runDrawer(async () => {
      const result = await firstValueFrom(
        this.http.post<OwnerEmailChangeResponse>(
          `${environment.apiBaseUrl}/admin/organizations/${org.id}/owner/email-change`,
          { newEmail },
        ),
      );
      const url = result.confirmLink || result.inviteLink;
      if (url) {
        const pendingInvite = org.inviteStatus !== 'accepted';
        this.showLink(
          pendingInvite
            ? result.emailStatus === 'sent'
              ? 'Invite sent'
              : 'Invite created'
            : result.emailStatus === 'sent'
              ? 'Confirmation sent'
              : 'Confirmation created',
          url,
          result.emailStatus,
        );
      }
      this.closeDrawer();
      await this.reload();
    });
  }

  protected async transferOwnership(): Promise<void> {
    const org = this.activeOrg();
    const email = this.transferEmail().trim();
    if (!org || !email) {
      this.formError.set('The new owner email is required.');
      return;
    }
    await this.runDrawer(async () => {
      const body: {
        email: string;
        name?: string;
        previousOwner?: PreviousOwnerDisposition;
      } = {
        email,
        name: this.transferName().trim() || undefined,
      };
      if (org.inviteStatus === 'accepted') {
        body.previousOwner = this.previousOwner();
      }
      const result = await firstValueFrom(
        this.http.post<OwnerTransferResponse>(
          `${environment.apiBaseUrl}/admin/organizations/${org.id}/owner-transfer`,
          body,
        ),
      );
      this.showLink(
        result.emailStatus === 'sent' ? 'Invite sent' : 'Invite created',
        result.inviteLink,
        result.emailStatus,
      );
      this.closeDrawer();
      await this.reload();
    });
  }

  protected async resendInvite(org: AdminOrganization): Promise<void> {
    await this.resendInviteById(org.inviteId);
  }

  protected async resendTransfer(org: AdminOrganization): Promise<void> {
    await this.resendInviteById(org.pendingTransfer?.inviteId ?? null);
  }

  protected async revokeTransfer(org: AdminOrganization): Promise<void> {
    this.askRevoke(
      org.pendingTransfer?.inviteId ?? null,
      'Revoke this transfer? The current link will stop working.',
    );
  }

  private async resendInviteById(inviteId: string | null): Promise<void> {
    if (!inviteId) {
      return;
    }
    await this.runRow(async () => {
      const result = await firstValueFrom(
        this.http.post<InviteLinkResponse>(
          `${environment.apiBaseUrl}/admin/invites/${inviteId}/resend`,
          {},
        ),
      );
      this.showLink(
        result.emailStatus === 'sent' ? 'Invite sent' : 'Invite created',
        result.inviteLink,
        result.emailStatus,
      );
      await this.reload();
    });
  }

  protected async revokeInvite(org: AdminOrganization): Promise<void> {
    this.askRevoke(org.inviteId, 'Revoke this invite? The current link will stop working.');
  }

  private async revokeInviteById(inviteId: string | null): Promise<void> {
    if (!inviteId) {
      return;
    }
    await this.runRow(async () => {
      await firstValueFrom(
        this.http.post(
          `${environment.apiBaseUrl}/admin/invites/${inviteId}/revoke`,
          {},
        ),
      );
      await this.reload();
    });
  }

  protected async resendEmailChange(org: AdminOrganization): Promise<void> {
    const changeId = org.pendingEmailChange?.id;
    if (!changeId) {
      return;
    }
    await this.runRow(async () => {
      const result = await firstValueFrom(
        this.http.post<EmailChangeLinkResponse>(
          `${environment.apiBaseUrl}/admin/email-changes/${changeId}/resend`,
          {},
        ),
      );
      this.showLink(
        result.emailStatus === 'sent' ? 'Confirmation sent' : 'Confirmation created',
        result.confirmLink,
        result.emailStatus,
      );
      await this.reload();
    });
  }

  protected async cancelEmailChange(org: AdminOrganization): Promise<void> {
    const changeId = org.pendingEmailChange?.id;
    if (!changeId) {
      return;
    }
    await this.runRow(async () => {
      await firstValueFrom(
        this.http.post(
          `${environment.apiBaseUrl}/admin/email-changes/${changeId}/cancel`,
          {},
        ),
      );
      await this.reload();
    });
  }

  private openDrawer(
    mode: DrawerMode,
    org: AdminOrganization | null,
    event?: Event,
  ): void {
    const target = event?.currentTarget;
    this.lastTrigger = target instanceof HTMLElement ? target : this.lastTrigger;
    this.formError.set(null);
    this.activeOrg.set(org);
    this.drawerMode.set(mode);
    this.syncBodyScrollLock(true);
    setTimeout(() => this.focusFirstDrawerControl(), 0);
  }

  @HostListener('document:keydown', ['$event'])
  protected onDocumentKeydown(event: KeyboardEvent): void {
    if (!this.drawerMode()) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeDrawer();
      return;
    }
    if (event.key === 'Tab') {
      this.trapFocus(event);
    }
  }

  private focusFirstDrawerControl(): void {
    this.drawerFocusable()[0]?.focus();
  }

  private trapFocus(event: KeyboardEvent): void {
    const focusable = this.drawerFocusable();
    if (focusable.length === 0) {
      return;
    }
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    const active = document.activeElement;
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private drawerFocusable(): HTMLElement[] {
    const root = this.drawer()?.nativeElement;
    if (!root) {
      return [];
    }
    return [
      ...root.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), select:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ];
  }

  private syncBodyScrollLock(locked: boolean): void {
    if (typeof document === 'undefined') {
      return;
    }
    document.body.classList.toggle('scroll-locked', locked);
    document.querySelector('.sidebar')?.toggleAttribute('inert', locked);
    document.querySelector('.topbar')?.toggleAttribute('inert', locked);
  }

  private showLink(title: string, url: string, emailStatus: EmailStatus): void {
    this.issuedLink.set({ title, url, emailStatus });
    this.copied.set(false);
  }

  private async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const rows = await firstValueFrom(
        this.http.get<AdminOrganization[]>(
          `${environment.apiBaseUrl}/admin/organizations`,
        ),
      );
      this.organizations.set(rows);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Could not load organizations.'));
    } finally {
      this.loading.set(false);
    }
  }

  private async runDrawer(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.formError.set(null);
    try {
      await action();
    } catch (error) {
      this.formError.set(apiErrorMessage(error, 'The request could not be completed.'));
    } finally {
      this.busy.set(false);
    }
  }

  private async runRow(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'The request could not be completed.'));
    } finally {
      this.busy.set(false);
    }
  }
}
