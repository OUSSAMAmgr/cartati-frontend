import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { RouterLink } from '@angular/router';
import { MoneyPipe } from '@cartati/shared';
import { ShopConfigService } from '../../core/shop-config';
import { CartStore, MAX_QUANTITY } from './cart.store';

@Component({
  selector: 'ct-cart-page',
  standalone: true,
  imports: [MatCardModule, MatButtonModule, RouterLink, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ct-page">
      <h1>Panier</h1>
      @if (cart.isEmpty()) {
        <mat-card appearance="outlined" class="empty">
          <mat-card-content>
            <p>Votre panier est vide.</p>
            <a mat-flat-button routerLink="/shop">Retour au catalogue</a>
          </mat-card-content>
        </mat-card>
      } @else {
        <mat-card appearance="outlined">
          <mat-card-content>
            <table class="lines">
              <caption class="cdk-visually-hidden">Articles du panier</caption>
              <thead>
                <tr>
                  <th scope="col">Article</th>
                  <th scope="col">Prix</th>
                  <th scope="col">Quantité</th>
                  <th scope="col" class="num">Total</th>
                  <th scope="col"><span class="cdk-visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                @for (line of cart.lines(); track line.product.id) {
                  <tr [attr.data-testid]="'line-' + line.product.id">
                    <td>{{ line.product.name }}</td>
                    <td class="ct-amount">{{ line.product.priceCents | money }}</td>
                    <td class="qty">
                      <button
                        mat-icon-button
                        type="button"
                        [attr.aria-label]="'Retirer un ' + line.product.name"
                        (click)="cart.setQuantity(line.product.id, line.quantity - 1)"
                      >
                        −
                      </button>
                      <span data-testid="quantity">{{ line.quantity }}</span>
                      <button
                        mat-icon-button
                        type="button"
                        [attr.aria-label]="'Ajouter un ' + line.product.name"
                        [disabled]="line.quantity >= maxQuantity"
                        (click)="cart.setQuantity(line.product.id, line.quantity + 1)"
                      >
                        +
                      </button>
                    </td>
                    <td class="num ct-amount">{{ line.totalCents | money }}</td>
                    <td class="num">
                      <button mat-button type="button" (click)="cart.remove(line.product.id)">Supprimer</button>
                    </td>
                  </tr>
                }
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colspan="3">Total à payer</th>
                  <td class="num ct-amount total" data-testid="cart-total">{{ cart.totalCents() | money }}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </mat-card-content>
          <mat-card-actions align="end">
            <a mat-button routerLink="/shop">Continuer mes achats</a>
            @if (shop.canCheckout()) {
              <a mat-flat-button routerLink="/shop/checkout" data-testid="checkout-button">Payer</a>
            } @else {
              <span class="no-checkout">Paiement non configuré pour cette boutique</span>
            }
          </mat-card-actions>
        </mat-card>
      }
    </section>
  `,
  styles: `
    .lines {
      width: 100%;
      border-collapse: collapse;
    }
    th,
    td {
      padding: 8px;
      text-align: left;
      border-bottom: 1px solid #e0e0e6;
    }
    .num {
      text-align: right;
    }
    .qty {
      white-space: nowrap;
    }
    .total {
      font-weight: 700;
      font-size: 18px;
    }
    .no-checkout {
      color: #5f6368;
      font-size: 13px;
      padding: 0 8px;
    }
    .empty p {
      margin-top: 0;
    }
  `,
})
export class CartPageComponent {
  protected readonly cart = inject(CartStore);
  protected readonly shop = inject(ShopConfigService);
  protected readonly maxQuantity = MAX_QUANTITY;
}
