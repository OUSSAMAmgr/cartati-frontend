import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatToolbarModule } from '@angular/material/toolbar';
import { RouterLink, RouterOutlet } from '@angular/router';
import { ShopConfigService } from './core/shop-config';
import { CartStore } from './features/shop/cart.store';

@Component({
  selector: 'ct-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, MatToolbarModule, MatButtonModule, MatBadgeModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <mat-toolbar color="primary" class="toolbar">
      <a routerLink="/shop" class="brand">{{ config.shopName() }}</a>
      <span class="ct-spacer"></span>
      <a
        mat-button
        routerLink="/shop/cart"
        data-testid="cart-link"
        [matBadge]="cart.itemCount()"
        [matBadgeHidden]="cart.itemCount() === 0"
        matBadgeColor="accent"
        aria-label="Panier"
        >Panier</a
      >
    </mat-toolbar>
    <main>
      <router-outlet />
    </main>
  `,
  styles: `
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 10;
    }
    .brand {
      color: inherit;
      text-decoration: none;
      font-weight: 600;
    }
  `,
})
export class AppComponent {
  protected readonly config = inject(ShopConfigService);
  protected readonly cart = inject(CartStore);
}
