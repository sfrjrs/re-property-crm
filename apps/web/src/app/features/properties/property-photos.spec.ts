import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { PropertyPhoto, PropertyWithPhotos } from '@re-property-crm/shared';
import { PropertyPhotos } from './property-photos';

const PROPERTY_ID = 'prop-1';

function photo(id: string, sortOrder: number): PropertyPhoto {
  return {
    id,
    organizationId: 'org-1',
    propertyId: PROPERTY_ID,
    sortOrder,
    url: `https://example.test/${id}.jpg`,
  };
}

const THREE_PHOTOS = [photo('p1', 0), photo('p2', 1), photo('p3', 2)];

describe('PropertyPhotos lightbox', () => {
  let fixture: ComponentFixture<PropertyPhotos>;
  let http: HttpTestingController;

  beforeEach(async () => {
    document.body.classList.remove('scroll-locked');
    await TestBed.configureTestingModule({
      imports: [PropertyPhotos],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PropertyPhotos);
    fixture.componentRef.setInput('propertyId', PROPERTY_ID);
    fixture.componentRef.setInput('photos', THREE_PHOTOS);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
    document.body.classList.remove('scroll-locked');
  });

  function thumbs(): HTMLButtonElement[] {
    return [
      ...fixture.nativeElement.querySelectorAll('.photo-thumb'),
    ] as HTMLButtonElement[];
  }

  function dialog(): HTMLElement | null {
    return fixture.nativeElement.querySelector('[role="dialog"]');
  }

  async function openFromThumb(index = 0): Promise<HTMLButtonElement> {
    const thumb = thumbs()[index];
    thumb.focus();
    thumb.click();
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();
    return thumb;
  }

  function key(name: string, init: KeyboardEventInit = {}): void {
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: name, bubbles: true, ...init }),
    );
    fixture.detectChanges();
  }

  it('renders thumbnail buttons with accessible labels', () => {
    const labels = thumbs().map((button) => button.getAttribute('aria-label'));
    expect(thumbs()).toHaveLength(3);
    expect(thumbs().every((button) => button.type === 'button')).toBe(true);
    expect(labels).toEqual([
      'View photo 1 of 3',
      'View photo 2 of 3',
      'View photo 3 of 3',
    ]);
  });

  it('opens the lightbox from a thumbnail with dialog semantics', async () => {
    await openFromThumb(1);

    const viewer = dialog();
    expect(viewer).toBeTruthy();
    expect(viewer?.getAttribute('aria-modal')).toBe('true');
    expect(viewer?.getAttribute('aria-label')).toBe('Property photo viewer');
    expect(viewer?.textContent).toContain('2 of 3');
    expect(
      (viewer?.querySelector('.lightbox-image') as HTMLImageElement | null)?.src,
    ).toContain('p2.jpg');
    expect(document.body.classList.contains('scroll-locked')).toBe(true);
  });

  it('navigates with Previous, Next, and arrow keys', async () => {
    await openFromThumb(0);
    const viewer = dialog()!;

    (viewer.querySelector('.lightbox-nav .btn:last-child') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(dialog()?.textContent).toContain('2 of 3');

    key('ArrowRight');
    expect(dialog()?.textContent).toContain('3 of 3');

    key('ArrowLeft');
    expect(dialog()?.textContent).toContain('2 of 3');

    (dialog()?.querySelector('.lightbox-nav .btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(dialog()?.textContent).toContain('1 of 3');
  });

  it('hides previous and next when only one photo exists', async () => {
    fixture.componentRef.setInput('photos', [photo('only', 0)]);
    fixture.detectChanges();
    await openFromThumb(0);

    expect(dialog()?.textContent).toContain('1 of 1');
    expect(dialog()?.querySelector('.lightbox-nav')).toBeNull();
    expect(dialog()?.querySelector('.lightbox-close')).toBeTruthy();
  });

  it('closes with the Close button and restores thumbnail focus', async () => {
    const thumb = await openFromThumb(0);
    (dialog()?.querySelector('.lightbox-close') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();

    expect(dialog()).toBeNull();
    expect(document.body.classList.contains('scroll-locked')).toBe(false);
    expect(document.activeElement).toBe(thumb);
  });

  it('closes on Escape', async () => {
    await openFromThumb(0);
    key('Escape');
    await fixture.whenStable();
    expect(dialog()).toBeNull();
  });

  it('closes on backdrop click', async () => {
    await openFromThumb(0);
    (fixture.nativeElement.querySelector('.lightbox-scrim') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(dialog()).toBeNull();
  });

  it('traps Tab focus inside the dialog', async () => {
    await openFromThumb(0);
    const viewer = dialog()!;
    const focusable = [
      ...viewer.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    last.focus();
    key('Tab');
    expect(document.activeElement).toBe(first);

    first.focus();
    key('Tab', { shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('does not open the lightbox when Remove is clicked', async () => {
    const remove = fixture.nativeElement.querySelector(
      '.photo-remove',
    ) as HTMLButtonElement;
    remove.click();
    fixture.detectChanges();

    const req = http.expectOne(`/api/properties/${PROPERTY_ID}/photos/p1`);
    expect(req.request.method).toBe('DELETE');
    req.flush({
      id: PROPERTY_ID,
      photos: THREE_PHOTOS.slice(1),
    } as PropertyWithPhotos);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(dialog()).toBeNull();
  });

  it('focuses the next remaining Remove button after a photo is removed', async () => {
    fixture.componentInstance.refreshed.subscribe((updated) => {
      fixture.componentRef.setInput('photos', updated.photos);
    });

    const removeButtons = [
      ...fixture.nativeElement.querySelectorAll('.photo-remove'),
    ] as HTMLButtonElement[];
    removeButtons[0].focus();
    removeButtons[0].click();
    fixture.detectChanges();

    const req = http.expectOne(`/api/properties/${PROPERTY_ID}/photos/p1`);
    req.flush({
      id: PROPERTY_ID,
      photos: THREE_PHOTOS.slice(1),
    } as PropertyWithPhotos);
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();

    const remaining = [
      ...fixture.nativeElement.querySelectorAll('.photo-remove'),
    ] as HTMLButtonElement[];
    expect(remaining).toHaveLength(2);
    expect(document.activeElement).toBe(remaining[0]);
    expect(dialog()).toBeNull();
  });

  it('cleans up the scroll lock when destroyed while open', async () => {
    await openFromThumb(0);
    expect(document.body.classList.contains('scroll-locked')).toBe(true);
    fixture.destroy();
    expect(document.body.classList.contains('scroll-locked')).toBe(false);
  });
});
