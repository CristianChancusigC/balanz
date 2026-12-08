import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { LoginPageComponent } from './login-page.component';

describe('LoginPageComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoginPageComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('renders login form and submits trimmed identifier to /api/auth/login', async () => {
    const fixture = TestBed.createComponent(LoginPageComponent);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Balanz');

    const component = fixture.componentInstance as unknown as {
      form: { setValue: (v: { identifier: string; password: string }) => void };
      onSubmit: () => void;
    };
    component.form.setValue({ identifier: '  cristian  ', password: 'Password123!' });
    component.onSubmit();

    const req = httpMock.expectOne('/api/auth/login');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ identifier: 'cristian', password: 'Password123!' });
    req.flush({ detail: 'Credenciales inválidas' }, { status: 401, statusText: 'Unauthorized' });

    await fixture.whenStable();
    fixture.detectChanges();
    expect(compiled.textContent).toContain('Credenciales inválidas');
  });
});
