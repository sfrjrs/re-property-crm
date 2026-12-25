import { HttpClient } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  HostListener,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { PropertyPhoto, PropertyWithPhotos } from '@re-property-crm/shared';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  isPhotoPrepareError,
  propertyPhotoPreparer,
} from './prepare-property-photo';

const MAX_PHOTOS = 5;
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), select:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

@Component({
  selector: 'app-property-photos',
  templateUrl: './property-photos.html',
  styleUrl: './property-photos.scss',
})
export class PropertyPhotos {
  private readonly http = inject(HttpClient);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly lightboxDialog =
    viewChild<ElementRef<HTMLElement>>('lightboxDialog');

  readonly propertyId = input.required<string>();
  readonly photos = input.required<PropertyPhoto[]>();

  readonly refreshed = output<PropertyWithPhotos>();

  protected readonly busy = signal(false);
  protected readonly preparing = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly lightboxIndex = signal<number | null>(null);
  protected readonly lightboxOpen = computed(() => this.lightboxIndex() !== null);
  protected readonly lightboxPhoto = computed(() => {
    const index = this.lightboxIndex();
    if (index === null) {
      return null;
    }
    return this.photos()[index] ?? null;
  });
  protected readonly hasMultiplePhotos = computed(() => this.photos().length > 1);

  protected readonly maxPhotos = MAX_PHOTOS;
  protected readonly choosePhotoLabel = computed(() => {
    if (!this.busy()) {
      return 'Choose photo';
    }
    return this.preparing() ? 'Preparing…' : 'Uploading…';
  });

  private opener: HTMLButtonElement | null = null;
  private addedScrollLock = false;
  private inertedNodes: HTMLElement[] = [];

  constructor() {
    effect(() => {
      const index = this.lightboxIndex();
      const count = this.photos().length;
      if (index === null) {
        return;
      }
      if (count === 0) {
        this.closeLightbox();
        return;
      }
      if (index >= count) {
        this.lightboxIndex.set(count - 1);
      }
    });

    this.destroyRef.onDestroy(() => this.releaseLightboxChrome());
  }

  protected async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }

    if (this.photos().length >= MAX_PHOTOS) {
      this.error.set(`You can upload at most ${MAX_PHOTOS} photos per property.`);
      return;
    }

    this.busy.set(true);
    this.preparing.set(true);
    this.error.set(null);

    try {
      const prepared = await propertyPhotoPreparer.prepare(file);
      this.preparing.set(false);

      const body = new FormData();
      body.append('file', prepared);

      const updated = await firstValueFrom(
        this.http.post<PropertyWithPhotos>(
          `${environment.apiBaseUrl}/properties/${this.propertyId()}/photos`,
          body,
        ),
      );
      this.refreshed.emit(updated);
    } catch (error) {
      this.error.set(uploadErrorMessage(error));
    } finally {
      this.preparing.set(false);
      this.busy.set(false);
    }
  }

  protected async removePhoto(photoId: string): Promise<void> {
    const removedIndex = this.photos().findIndex((photo) => photo.id === photoId);
    this.busy.set(true);
    this.error.set(null);

    try {
      const updated = await firstValueFrom(
        this.http.delete<PropertyWithPhotos>(
          `${environment.apiBaseUrl}/properties/${this.propertyId()}/photos/${photoId}`,
        ),
      );
      this.refreshed.emit(updated);
      this.busy.set(false);
      this.focusAfterRemoval(removedIndex, updated.photos.length);
    } catch {
      this.error.set('Could not remove this photo.');
      this.busy.set(false);
    }
  }

  protected openLightbox(index: number, event: Event): void {
    if (index < 0 || index >= this.photos().length) {
      return;
    }
    this.opener = event.currentTarget as HTMLButtonElement;
    this.lightboxIndex.set(index);
    this.lockBodyScroll();
    this.setBackgroundInert(true);
    afterNextRender(() => this.focusLightbox(), { injector: this.injector });
  }

  protected closeLightbox(): void {
    if (this.lightboxIndex() === null) {
      return;
    }
    const opener = this.opener;
    this.lightboxIndex.set(null);
    this.releaseLightboxChrome();
    this.opener = null;
    afterNextRender(() => opener?.focus(), { injector: this.injector });
  }

  protected showPrevious(): void {
    const count = this.photos().length;
    const index = this.lightboxIndex();
    if (index === null || count < 2) {
      return;
    }
    this.lightboxIndex.set((index - 1 + count) % count);
  }

  protected showNext(): void {
    const count = this.photos().length;
    const index = this.lightboxIndex();
    if (index === null || count < 2) {
      return;
    }
    this.lightboxIndex.set((index + 1) % count);
  }

  @HostListener('document:keydown', ['$event'])
  protected onDocumentKeydown(event: KeyboardEvent): void {
    if (this.lightboxIndex() === null) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeLightbox();
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.showPrevious();
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.showNext();
      return;
    }
    if (event.key === 'Tab') {
      this.trapFocus(event);
    }
  }

  private focusAfterRemoval(removedIndex: number, remaining: number): void {
    afterNextRender(
      () => {
        const root = this.host.nativeElement as HTMLElement;
        if (remaining > 0) {
          const buttons = [
            ...root.querySelectorAll('.photo-grid .photo-remove'),
          ] as HTMLButtonElement[];
          const next =
            buttons[Math.min(Math.max(removedIndex, 0), buttons.length - 1)];
          next?.focus();
          return;
        }
        (root.querySelector('.upload input') as HTMLInputElement | null)?.focus();
      },
      { injector: this.injector },
    );
  }

  private focusLightbox(): void {
    const close = this.lightboxDialog()?.nativeElement.querySelector(
      '.lightbox-close',
    );
    if (close instanceof HTMLElement) {
      close.focus();
      return;
    }
    this.lightboxFocusable()[0]?.focus();
  }

  private trapFocus(event: KeyboardEvent): void {
    const focusable = this.lightboxFocusable();
    if (focusable.length === 0) {
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    const activeInDialog =
      active instanceof HTMLElement && focusable.includes(active);
    if (!activeInDialog) {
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

  private lightboxFocusable(): HTMLElement[] {
    const root = this.lightboxDialog()?.nativeElement;
    if (!root) {
      return [];
    }
    return [...root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)];
  }

  private lockBodyScroll(): void {
    if (typeof document === 'undefined') {
      return;
    }
    if (!document.body.classList.contains('scroll-locked')) {
      document.body.classList.add('scroll-locked');
      this.addedScrollLock = true;
    }
  }

  private unlockBodyScroll(): void {
    if (typeof document === 'undefined' || !this.addedScrollLock) {
      return;
    }
    document.body.classList.remove('scroll-locked');
    this.addedScrollLock = false;
  }

  private setBackgroundInert(inert: boolean): void {
    if (typeof document === 'undefined') {
      return;
    }
    if (!inert) {
      for (const node of this.inertedNodes) {
        node.removeAttribute('inert');
      }
      this.inertedNodes = [];
      return;
    }

    const host = this.host.nativeElement as HTMLElement;
    const candidates = [
      ...document.querySelectorAll<HTMLElement>(
        '.skip-link, .topbar, .sidebar, .scrim',
      ),
    ];
    const pageRoot = host.parentElement;
    if (pageRoot) {
      for (const child of Array.from(pageRoot.children)) {
        if (child instanceof HTMLElement && child !== host) {
          candidates.push(child);
        }
      }
    }

    const inerted: HTMLElement[] = [];
    for (const node of candidates) {
      if (!node.hasAttribute('inert')) {
        node.setAttribute('inert', '');
        inerted.push(node);
      }
    }
    this.inertedNodes = inerted;
  }

  private releaseLightboxChrome(): void {
    this.unlockBodyScroll();
    this.setBackgroundInert(false);
  }
}

function uploadErrorMessage(error: unknown): string {
  if (isPhotoPrepareError(error)) {
    if (error.reason === 'decode') {
      return 'Could not read this photo. Choose a JPEG, PNG, or WebP image and try again.';
    }
    if (error.reason === 'too-large') {
      return 'This photo is still too large after resizing and compression. Try a smaller image.';
    }
    return 'Could not prepare this photo for upload. Try a JPEG, PNG, or WebP image.';
  }
  return 'Could not upload this photo. Try a JPEG, PNG, or WebP image.';
}
