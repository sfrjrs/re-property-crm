import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { PropertyPhoto, PropertyWithPhotos } from '@re-property-crm/shared';
import {
  MAX_PHOTO_UPLOAD_BYTES,
  PhotoPrepareError,
  propertyPhotoPreparer,
} from './prepare-property-photo';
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

describe('PropertyPhotos upload', () => {
  let fixture: ComponentFixture<PropertyPhotos>;
  let http: HttpTestingController;
  let prepare: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PropertyPhotos],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PropertyPhotos);
    fixture.componentRef.setInput('propertyId', PROPERTY_ID);
    fixture.componentRef.setInput('photos', []);
    fixture.detectChanges();
    prepare = vi.spyOn(propertyPhotoPreparer, 'prepare');
  });

  afterEach(() => {
    prepare.mockRestore();
    fixture.destroy();
    http.verify();
  });

  function fileInput(): HTMLInputElement {
    return fixture.nativeElement.querySelector('.upload input') as HTMLInputElement;
  }

  async function chooseFile(file: File): Promise<void> {
    const input = fileInput();
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: {
        0: file,
        length: 1,
        item: (index: number) => (index === 0 ? file : null),
      },
    });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();
  }

  function processedFile(): File {
    return new File([new Uint8Array(24)], 'porch.jpg', { type: 'image/jpeg' });
  }

  it('explains that large photos are resized and metadata is removed', () => {
    const copy = fixture.nativeElement.textContent as string;
    expect(copy).toContain('Large photos are automatically resized and compressed');
    expect(copy).toContain('Location and camera metadata are removed');
  });

  it('posts the processed JPEG even when the picker file is larger than 10 MB', async () => {
    const prepared = processedFile();
    prepare.mockResolvedValue(prepared);
    const oversized = new File(
      [new Uint8Array(MAX_PHOTO_UPLOAD_BYTES + 32)],
      'patio.png',
      { type: 'image/png' },
    );

    await chooseFile(oversized);

    const req = http.expectOne(`/api/properties/${PROPERTY_ID}/photos`);
    expect(req.request.method).toBe('POST');
    const body = req.request.body as FormData;
    const uploaded = body.get('file') as File;
    expect(uploaded).toBe(prepared);
    expect(uploaded.name).toBe('porch.jpg');
    expect(uploaded.type).toBe('image/jpeg');
    expect(uploaded.size).toBeLessThan(oversized.size);

    req.flush({
      id: PROPERTY_ID,
      photos: [photo('p1', 0)],
    } as PropertyWithPhotos);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('shows Preparing while the photo is processed, then Uploading', async () => {
    let resolvePrepare: ((file: File) => void) | undefined;
    prepare.mockImplementation(
      () =>
        new Promise<File>((resolve) => {
          resolvePrepare = resolve;
        }),
    );

    const choosePromise = chooseFile(
      new File([new Uint8Array(16)], 'front.jpg', { type: 'image/jpeg' }),
    );
    await Promise.resolve();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Preparing…');

    resolvePrepare?.(processedFile());
    await choosePromise;
    await Promise.resolve();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Uploading…');

    const req = http.expectOne(`/api/properties/${PROPERTY_ID}/photos`);
    req.flush({
      id: PROPERTY_ID,
      photos: [photo('p1', 0)],
    } as PropertyWithPhotos);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('does not POST the raw file when decoding fails', async () => {
    prepare.mockRejectedValue(
      new PhotoPrepareError(
        'decode',
        'Could not read this photo. Choose a JPEG, PNG, or WebP image and try again.',
      ),
    );

    await chooseFile(new File([new Uint8Array(16)], 'broken.heic', { type: 'image/heic' }));

    http.expectNone(`/api/properties/${PROPERTY_ID}/photos`);
    expect(fixture.nativeElement.textContent).toContain('Could not read this photo');
    expect(fixture.nativeElement.textContent).not.toContain('under 10 MB');
  });

  it('shows a distinct error when processing cannot fit the photo under the limit', async () => {
    prepare.mockRejectedValue(
      new PhotoPrepareError(
        'too-large',
        'This photo is still too large after resizing and compression. Try a smaller image.',
      ),
    );

    await chooseFile(new File([new Uint8Array(16)], 'dense.jpg', { type: 'image/jpeg' }));

    http.expectNone(`/api/properties/${PROPERTY_ID}/photos`);
    expect(fixture.nativeElement.textContent).toContain(
      'still too large after resizing and compression',
    );
  });

  it('shows an API upload error without implying the picker file must already be under 10 MB', async () => {
    prepare.mockResolvedValue(processedFile());

    await chooseFile(new File([new Uint8Array(16)], 'front.jpg', { type: 'image/jpeg' }));

    const req = http.expectOne(`/api/properties/${PROPERTY_ID}/photos`);
    req.flush({ message: 'File too large' }, { status: 413, statusText: 'Payload Too Large' });
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();

    const copy = fixture.nativeElement.textContent as string;
    expect(copy).toContain('Could not upload this photo');
    expect(copy).not.toContain('under 10 MB');
  });
});
