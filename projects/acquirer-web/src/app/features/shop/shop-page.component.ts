import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { MoneyPipe } from '@cartati/shared';
import { CATALOG, Product } from './catalog';
import { CartStore, MAX_QUANTITY } from './cart.store';

@Component({
  selector: 'ct-shop-page',
  standalone: true,
  imports: [MatCardModule, MatButtonModule, RouterLink, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ct-page">
      <header class="head">
        <h1>Catalogue</h1>
        @if (!cart.isEmpty()) {
          <a mat-flat-button routerLink="/shop/cart" data-testid="go-to-cart">
            Voir le panier · <span class="ct-amount">{{ cart.totalCents() | money }}</span>
          </a>
        }
      </header>
      <div class="grid">
        @for (product of catalog; track product.id) {
          <mat-card appearance="outlined" [attr.data-testid]="'product-' + product.id">
            <div class="thumb" [style.background]="product.color" aria-hidden="true">{{ product.name.charAt(0) }}</div>
            <mat-card-header>
              <mat-card-title>{{ product.name }}</mat-card-title>
              <mat-card-subtitle class="ct-amount">{{ product.priceCents | money }}</mat-card-subtitle>
            </mat-card-header>
            <mat-card-content>
              <p>{{ product.description }}</p>
            </mat-card-content>
            <mat-card-actions align="end">
              @if (cart.quantityOf(product.id); as quantity) {
                <span class="in-cart">{{ quantity }} dans le panier</span>
              }
              <button
                mat-stroked-button
                type="button"
                [disabled]="cart.quantityOf(product.id) >= maxQuantity"
                (click)="add(product)"
              >
                Ajouter au panier
              </button>
            </mat-card-actions>
          </mat-card>
        }
      </div>
    </section>
  `,
  styles: `
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 16px;
    }
    .thumb {
      height: 120px;
      display: grid;
      place-items: center;
      color: #fff;
      font-size: 48px;
      font-weight: 700;
      border-radius: 12px 12px 0 0;
    }
    .in-cart {
      margin-right: auto;
      padding-left: 8px;
      color: #5f6368;
      font-size: 13px;
    }
  `,
})
export class ShopPageComponent {
  protected readonly cart = inject(CartStore);
  private readonly snackBar = inject(MatSnackBar);
  protected readonly catalog = CATALOG;
  protected readonly maxQuantity = MAX_QUANTITY;

  protected add(product: Product): void {
    this.cart.add(product.id);
    this.snackBar.open(`${product.name} ajouté au panier`, undefined, { duration: 2000 });
  }
}
