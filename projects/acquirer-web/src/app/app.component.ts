import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatToolbarModule } from '@angular/material/toolbar';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthSession } from '@cartati/shared';
import { Role } from '@cartati/shared/api/user';
import { ShopConfigService } from './core/shop-config';
import { CartStore } from './features/shop/cart.store';

@Component({
  selector: 'ct-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatToolbarModule, MatButtonModule, MatBadgeModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <mat-toolbar color="primary" class="toolbar">
      <a routerLink="/shop" class="brand">{{ config.shopName() }}</a>
      <span class="ct-spacer"></span>
      @if (isMerchant()) {
        <a mat-button routerLink="/terminal" routerLinkActive="active" data-testid="nav-terminal">Terminal</a>
        <a mat-button routerLink="/merchant" routerLinkActive="active" data-testid="nav-merchant">Transactions</a>
      }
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
      @if (session.isAuthenticated()) {
        <button mat-button type="button" data-testid="logout" (click)="logout()">Déconnexion</button>
      } @else {
        <a mat-button routerLink="/login" data-testid="nav-login">Espace commerçant</a>
      }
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
    .active {
      background: rgba(255, 255, 255, 0.16);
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
  protected readonly session = inject(AuthSession);
  protected readonly isMerchant = computed(() => this.session.roles().includes(Role.MERCHANT));

  protected logout(): void {
    this.session.logout().subscribe();
  }
}
