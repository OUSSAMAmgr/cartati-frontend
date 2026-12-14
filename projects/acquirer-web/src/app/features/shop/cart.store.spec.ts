import { TestBed } from '@angular/core/testing';
import { CATALOG } from './catalog';
import { CART_STORAGE_KEY, CartStore, MAX_QUANTITY } from './cart.store';

describe('CartStore', () => {
  const create = () => TestBed.inject(CartStore);
  const flush = () => TestBed.flushEffects();

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  it('starts_empty', () => {
    const cart = create();
    expect(cart.isEmpty()).toBe(true);
    expect(cart.totalCents()).toBe(0);
    expect(cart.itemCount()).toBe(0);
  });

  it('adds_products_and_sums_in_integer_cents', () => {
    const cart = create();
    cart.add('the-menthe'); // 45,00
    cart.add('the-menthe');
    cart.add('savon-noir'); // 35,50
    expect(cart.itemCount()).toBe(3);
    expect(cart.totalCents()).toBe(2 * 4500 + 3550);
    expect(Number.isInteger(cart.totalCents())).toBe(true);
    expect(cart.lines().map((line) => [line.product.id, line.quantity, line.totalCents])).toEqual([
      ['the-menthe', 2, 9000],
      ['savon-noir', 1, 3550],
    ]);
  });

  it('bounds_quantity_to_max_and_removes_at_zero', () => {
    const cart = create();
    cart.setQuantity('tajine', MAX_QUANTITY + 5);
    expect(cart.quantityOf('tajine')).toBe(MAX_QUANTITY);
    cart.setQuantity('tajine', 0);
    expect(cart.isEmpty()).toBe(true);
    cart.add('tajine');
    cart.setQuantity('tajine', -3);
    expect(cart.isEmpty()).toBe(true);
  });

  it('ignores_unknown_products_and_fractional_quantities', () => {
    const cart = create();
    cart.add('inconnu');
    cart.setQuantity('tajine', 1.5);
    expect(cart.isEmpty()).toBe(true);
  });

  it('persists_to_session_storage_and_restores', () => {
    const cart = create();
    cart.add('babouches', 2);
    flush();
    expect(JSON.parse(sessionStorage.getItem(CART_STORAGE_KEY) ?? '[]')).toEqual([{ productId: 'babouches', quantity: 2 }]);

    TestBed.resetTestingModule();
    expect(create().quantityOf('babouches')).toBe(2);
  });

  it('drops_tampered_storage_entries', () => {
    sessionStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify([
        { productId: 'tajine', quantity: 1 },
        { productId: 'inconnu', quantity: 1 },
        { productId: 'savon-noir', quantity: 999 },
        { productId: 'tapis', quantity: 0.5 },
      ]),
    );
    expect(create().lines().map((line) => line.product.id)).toEqual(['tajine']);
  });

  it('survives_unreadable_storage', () => {
    sessionStorage.setItem(CART_STORAGE_KEY, '{pas du json');
    expect(create().isEmpty()).toBe(true);
  });

  it('clears', () => {
    const cart = create();
    cart.add(CATALOG[0].id);
    cart.clear();
    expect(cart.isEmpty()).toBe(true);
  });
});
