import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { DEFAULT_SHOP_CONFIG, SHOP_CONFIG_URL, ShopConfigService } from './shop-config';


describe('ShopConfigService', () => {
  let service: ShopConfigService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ShopConfigService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads_the_publishable_key_and_shop_name', () => {
    service.load(TestBed.inject(HttpClient)).subscribe();
    http.expectOne(SHOP_CONFIG_URL).flush({ shopName: 'Souk en ligne', merchantKey: ' pk_abc ' });
    expect(service.shopName()).toBe('Souk en ligne');
    expect(service.merchantKey()).toBe('pk_abc');
    expect(service.canCheckout()).toBe(true);
  });

  it('falls_back_to_defaults_when_the_file_is_missing', () => {
    let done = false;
    service.load(TestBed.inject(HttpClient)).subscribe({ complete: () => (done = true) });
    http.expectOne(SHOP_CONFIG_URL).flush('absent', { status: 404, statusText: 'Not Found' });
    expect(done).toBe(true);
    expect(service.shopName()).toBe(DEFAULT_SHOP_CONFIG.shopName);
    expect(service.canCheckout()).toBe(false);
  });

  it('refuses_checkout_without_a_publishable_key', () => {
    service.set({ merchantKey: 'sk_secret' });
    expect(service.canCheckout()).toBe(false);
  });
});
