import { Injectable, computed, effect, signal } from '@angular/core';
import { CATALOG, Product, findProduct } from './catalog';

export interface CartLine {
  readonly product: Product;
  readonly quantity: number;
  /** prix × quantité, en centimes */
  readonly totalCents: number;
}

interface StoredLine {
  readonly productId: string;
  readonly quantity: number;
}

export const MAX_QUANTITY = 10;
export const CART_STORAGE_KEY = 'cartati.shop.cart';

/**
 * Panier de la boutique (signals). Conservé dans sessionStorage : il survit à un rechargement de l'onglet ;
 * il ne contient que des références de produits et des quantités (aucune donnée de paiement).
 */
@Injectable({ providedIn: 'root' })
export class CartStore {
  private readonly items = signal<readonly StoredLine[]>(readStorage());

  readonly lines = computed<readonly CartLine[]>(() =>
    this.items().flatMap(({ productId, quantity }) => {
      const product = findProduct(productId);
      return product ? [{ product, quantity, totalCents: product.priceCents * quantity }] : [];
    }),
  );
  readonly itemCount = computed(() => this.lines().reduce((count, line) => count + line.quantity, 0));
  readonly totalCents = computed(() => this.lines().reduce((total, line) => total + line.totalCents, 0));
  readonly isEmpty = computed(() => this.lines().length === 0);

  constructor() {
    effect(() => writeStorage(this.items()));
  }

  quantityOf(productId: string): number {
    return this.items().find((line) => line.productId === productId)?.quantity ?? 0;
  }

  add(productId: string, quantity = 1): void {
    this.setQuantity(productId, this.quantityOf(productId) + quantity);
  }

  /** Quantité bornée à [0, MAX_QUANTITY] ; 0 retire la ligne. Produit inconnu : ignoré. */
  setQuantity(productId: string, quantity: number): void {
    if (!CATALOG.some((product) => product.id === productId) || !Number.isInteger(quantity)) {
      return;
    }
    const bounded = Math.max(0, Math.min(MAX_QUANTITY, quantity));
    const others = this.items().filter((line) => line.productId !== productId);
    const existing = this.items().findIndex((line) => line.productId === productId);
    if (bounded === 0) {
      this.items.set(others);
    } else if (existing === -1) {
      this.items.set([...others, { productId, quantity: bounded }]);
    } else {
      this.items.set(this.items().map((line) => (line.productId === productId ? { productId, quantity: bounded } : line)));
    }
  }

  remove(productId: string): void {
    this.setQuantity(productId, 0);
  }

  clear(): void {
    this.items.set([]);
  }
}

function readStorage(): readonly StoredLine[] {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(CART_STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed)
      ? parsed.filter(
          (line): line is StoredLine =>
            typeof line?.productId === 'string' &&
            Number.isInteger(line?.quantity) &&
            line.quantity > 0 &&
            line.quantity <= MAX_QUANTITY &&
            findProduct(line.productId) !== undefined,
        )
      : [];
  } catch {
    return [];
  }
}

function writeStorage(lines: readonly StoredLine[]): void {
  try {
    sessionStorage.setItem(CART_STORAGE_KEY, JSON.stringify(lines));
  } catch {
    // stockage indisponible (navigation privée stricte) : le panier reste en mémoire
  }
}
