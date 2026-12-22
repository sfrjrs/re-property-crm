import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ConfirmEmailPage } from './confirm-email-page';

const TOKEN = 'email-change-token';

describe('ConfirmEmailPage', () => {
  let fixture: ComponentFixture<ConfirmEmailPage>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ConfirmEmailPage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ token: TOKEN }) },
            paramMap: of(convertToParamMap({ token: TOKEN })),
          },
        },
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ConfirmEmailPage);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
  });

  async function loadPending(): Promise<void> {
    await fixture.whenStable();
    http.expectOne(`/api/email-changes/${TOKEN}`).flush({
      status: 'pending',
      maskedEmail: 'n***@example.com',
    });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('does not offer retry after a successful confirmation', async () => {
    await loadPending();
    const button = fixture.nativeElement.querySelector('button.btn--primary') as HTMLButtonElement;
    button.click();
    fixture.detectChanges();

    http.expectOne(`/api/email-changes/${TOKEN}/confirm`).flush({ status: 'confirmed' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Email confirmed');
    expect(fixture.nativeElement.textContent).not.toContain('Retry confirmation');
  });

  it('offers retry only after confirmation fails', async () => {
    await loadPending();
    const button = fixture.nativeElement.querySelector('button.btn--primary') as HTMLButtonElement;
    button.click();
    fixture.detectChanges();

    http.expectOne(`/api/email-changes/${TOKEN}/confirm`).flush(
      { message: 'Could not confirm this email change.' },
      { status: 500, statusText: 'Server Error' },
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Retry confirmation');
    expect(fixture.nativeElement.textContent).not.toContain('Email confirmed');
  });
});
