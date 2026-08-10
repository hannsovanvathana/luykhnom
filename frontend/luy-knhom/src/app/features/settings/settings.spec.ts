import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { SettingsComponent } from './settings';

describe('SettingsComponent', () => {
  let fixture: ComponentFixture<SettingsComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    window.localStorage.removeItem('lk_hidden_features_v1');
    await TestBed.configureTestingModule({
      imports: [SettingsComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(SettingsComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();

    http.expectOne('/api/me').flush({
      id: 1,
      displayName: 'សុវណ្ណ',
      username: 'sovann',
      bakongAccountId: 'sovann@bank',
      roastMode: false,
      xp: 20,
      level: 2,
      usdToKhrRate: 4100,
    });
    http.expectOne('/api/me/preferences').flush({
      presets: [],
      dailyLimitMinor: null,
      digestHour: 21,
      enableDailyDigest: true,
    });
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    window.localStorage.removeItem('lk_hidden_features_v1');
  });

  it('renders the Khmer-first settings navigation', () => {
    const text = fixture.nativeElement.textContent;

    expect(text).toContain('កាបូបលុយ');
    expect(text).toContain('អំណោយ');
  });

  it('keeps advanced forms in simple collapsed disclosure rows', () => {
    const disclosures: HTMLDetailsElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.disclosure-list details'),
    );

    expect(disclosures).toHaveLength(4);
    expect(disclosures.every((item) => !item.open)).toBe(true);

    (disclosures[0].querySelector('summary') as HTMLElement).click();
    fixture.detectChanges();
    expect(disclosures[0].open).toBe(true);
  });

  it('can switch between a simple interface and all optional features', () => {
    const manager: HTMLDetailsElement = fixture.nativeElement.querySelector('.feature-manager');
    manager.open = true;
    fixture.detectChanges();

    const switches = (): HTMLButtonElement[] =>
      Array.from(fixture.nativeElement.querySelectorAll('.feature-toggle'));
    expect(switches()).toHaveLength(8);
    expect(switches().every((button) => button.getAttribute('aria-pressed') === 'true')).toBe(true);

    (fixture.nativeElement.querySelector('.feature-actions__simple') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(switches().every((button) => button.getAttribute('aria-pressed') === 'false')).toBe(
      true,
    );
    expect(manager.querySelector('summary')?.textContent).toContain('បានបើក 0');

    const actions: HTMLButtonElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.feature-actions button'),
    );
    actions[1].click();
    fixture.detectChanges();
    expect(switches().every((button) => button.getAttribute('aria-pressed') === 'true')).toBe(true);
  });

  it('rejects an invalid Bakong account before calling the API', async () => {
    const input: HTMLInputElement = fixture.nativeElement.querySelector('.account-form .field');
    input.value = 'invalid account';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    const save: HTMLButtonElement = fixture.nativeElement.querySelector('.account-form .save');
    save.click();
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('.account-form [role="alert"]')?.textContent,
    ).toContain('name@bank');
    http.expectNone('/api/me/bakong-account');
  });

  it('shows loading feedback only on the section being saved', () => {
    const rateSave: HTMLButtonElement = fixture.nativeElement.querySelector('.rate__save');
    rateSave.click();
    fixture.detectChanges();

    expect(rateSave.textContent).toContain('កំពុងរក្សាទុក');
    expect(fixture.nativeElement.querySelector('.daily__save').textContent).toContain(
      'រក្សាទុកការកំណត់ប្រចាំថ្ងៃ',
    );

    http.expectOne('/api/me/exchange-rate').flush({
      id: 1,
      displayName: 'សុវណ្ណ',
      username: 'sovann',
      bakongAccountId: 'sovann@bank',
      roastMode: false,
      xp: 20,
      level: 2,
      usdToKhrRate: 4100,
    });
  });
});
