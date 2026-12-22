import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter } from 'rxjs';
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
  private readonly destroyRef = inject(DestroyRef);

  private readonly menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');
  private readonly drawer = viewChild<ElementRef<HTMLElement>>('drawer');

  protected readonly organizations = inject(OrganizationService);
  protected readonly drawerOpen = signal(false);
  protected readonly isMobile = signal(false);
  protected readonly mobileDrawerOpen = computed(
    () => this.isMobile() && this.drawerOpen(),
  );
  protected readonly drawerInert = computed(
    () => this.isMobile() && !this.drawerOpen(),
  );
  protected readonly backgroundInert = this.mobileDrawerOpen;

  private focusMainAfterNav = false;

  protected readonly userEmail = computed(() => {
    const me = this.organizations.me;
    return me.hasValue() ? (me.value()!.user.email ?? '') : '';
  });

  protected readonly userInitials = computed(() => {
    const email = this.userEmail().trim();
    if (!email) {
      return 'U';
    }
    return email.slice(0, 1).toUpperCase();
  });

  constructor() {
    if (typeof window !== 'undefined') {
      const media = window.matchMedia('(max-width: 1023px)');
      this.isMobile.set(media.matches);
      const onChange = (event: MediaQueryListEvent) => {
        this.isMobile.set(event.matches);
        if (!event.matches) {
          this.drawerOpen.set(false);
        }
      };
      media.addEventListener('change', onChange);
      this.destroyRef.onDestroy(() => media.removeEventListener('change', onChange));
    }

    effect(() => {
      this.syncBodyScrollLock(this.mobileDrawerOpen());
    });

    this.destroyRef.onDestroy(() => this.syncBodyScrollLock(false));

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        const shouldFocusMain = this.focusMainAfterNav || this.drawerOpen();
        if (this.drawerOpen()) {
          this.closeDrawer(false);
        }
        if (shouldFocusMain && this.isMobile()) {
          this.focusMainAfterNav = false;
          this.afterRender(() => this.focusPageHeading());
        }
      });
  }

  protected onOrganizationChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.organizations.select(value);
    if (this.isMobile() && this.drawerOpen()) {
      this.closeDrawer(false);
    }
  }

  protected onDrawerNav(): void {
    if (!this.isMobile()) {
      return;
    }
    this.focusMainAfterNav = true;
    if (this.drawerOpen()) {
      this.closeDrawer(false);
    }
    // Same-route clicks do not emit NavigationEnd.
    setTimeout(() => {
      if (this.focusMainAfterNav) {
        this.focusMainAfterNav = false;
        this.focusPageHeading();
      }
    }, 50);
  }

  protected skipToContent(event: Event): void {
    event.preventDefault();
    document.getElementById('main')?.focus();
  }

  protected toggleDrawer(): void {
    if (this.drawerOpen()) {
      this.closeDrawer();
      return;
    }
    this.openDrawer();
  }

  protected openDrawer(): void {
    this.drawerOpen.set(true);
    this.afterRender(() => this.focusFirstDrawerControl());
  }

  protected closeDrawer(restoreFocus = true): void {
    if (!this.drawerOpen()) {
      return;
    }
    this.drawerOpen.set(false);
    if (restoreFocus) {
      this.afterRender(() => this.menuButton()?.nativeElement.focus());
    }
  }

  private afterRender(callback: () => void): void {
    setTimeout(callback, 0);
  }

  @HostListener('document:keydown', ['$event'])
  protected onDocumentKeydown(event: KeyboardEvent): void {
    if (!this.drawerOpen() || !this.isMobile()) {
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

  protected async signOut(): Promise<void> {
    this.organizations.resetForSignOut();
    await this.auth.signOut();
    await this.router.navigateByUrl('/login');
  }

  private focusFirstDrawerControl(): void {
    const first = this.drawerFocusable()[0];
    first?.focus();
  }

  private focusPageHeading(): void {
    const main = document.getElementById('main');
    const heading = main?.querySelector('h1');
    if (heading instanceof HTMLElement) {
      if (!heading.hasAttribute('tabindex')) {
        heading.setAttribute('tabindex', '-1');
      }
      heading.focus();
      return;
    }
    main?.focus();
  }

  private syncBodyScrollLock(locked: boolean): void {
    if (typeof document === 'undefined') {
      return;
    }
    document.body.classList.toggle('scroll-locked', locked);
  }

  private trapFocus(event: KeyboardEvent): void {
    const focusable = this.drawerFocusable();
    if (focusable.length === 0) {
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    const activeInDrawer = active instanceof HTMLElement && focusable.includes(active);
    if (!activeInDrawer) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }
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
}
