import { httpResource } from '@angular/common/http';
import {
  computed,
  DestroyRef,
  effect,
  inject,
  Service,
  signal,
} from '@angular/core';
import type { MeResponse, OrganizationMembership } from '@re-property-crm/shared';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

@Service()
export class OrganizationService {
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly selectedIdSignal = signal<string | null>(null);
  private readonly trackedUserId = signal<string | null>(null);

  readonly me = httpResource<MeResponse>(() => {
    const userId = this.auth.userId();
    if (!this.auth.isConfigured || !userId) {
      return undefined;
    }
    return `${environment.apiBaseUrl}/me`;
  });

  readonly memberships = computed<OrganizationMembership[]>(() =>
    this.me.hasValue() ? this.me.value()!.memberships : [],
  );

  readonly isPlatformAdmin = computed(
    () => this.me.hasValue() && this.me.value()!.isPlatformAdmin === true,
  );

  readonly hasNoOrganizations = computed(
    () => this.me.hasValue() && this.memberships().length === 0,
  );

  readonly selectedOrganizationId = this.selectedIdSignal.asReadonly();

  readonly selectedMembership = computed(
    () =>
      this.memberships().find(
        (membership) => membership.organizationId === this.selectedIdSignal(),
      ) ?? null,
  );

  constructor() {
    effect(() => {
      const userId = this.auth.userId();
      if (!userId) {
        this.trackedUserId.set(null);
        this.selectedIdSignal.set(null);
        return;
      }
      if (this.trackedUserId() !== userId) {
        this.trackedUserId.set(userId);
        this.me.reload();
      }
    });

    effect(() => {
      const memberships = this.memberships();
      const selected = this.selectedIdSignal();

      if (memberships.length === 0) {
        if (selected !== null) {
          this.selectedIdSignal.set(null);
        }
        return;
      }

      const selectedIsValid = memberships.some(
        (membership) => membership.organizationId === selected,
      );
      if (!selectedIsValid) {
        this.selectedIdSignal.set(memberships[0].organizationId);
      }
    });

    if (typeof window !== 'undefined') {
      const reload = () => this.reloadMe();
      const onVisibility = () => {
        if (document.visibilityState === 'visible') {
          this.reloadMe();
        }
      };
      window.addEventListener('focus', reload);
      document.addEventListener('visibilitychange', onVisibility);
      this.destroyRef.onDestroy(() => {
        window.removeEventListener('focus', reload);
        document.removeEventListener('visibilitychange', onVisibility);
      });
    }
  }

  select(organizationId: string): void {
    this.selectedIdSignal.set(organizationId);
  }

  reloadMe(): void {
    if (this.auth.userId()) {
      this.me.reload();
    }
  }

  resetForSignOut(): void {
    this.selectedIdSignal.set(null);
  }
}
