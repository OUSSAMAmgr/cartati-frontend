import { Routes } from '@angular/router';

/**
 * Trois zones (PLAN.md) : boutique de démo (/shop, publique), terminal (/terminal) et espace commerçant
 * (/merchant, rôle MERCHANT) au lot L20.
 */
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'shop' },
  {
    path: 'shop',
    title: 'Boutique · CARTATI',
    loadComponent: () => import('./features/shop/shop-page.component').then((m) => m.ShopPageComponent),
  },
  {
    path: 'shop/cart',
    title: 'Panier · CARTATI',
    loadComponent: () => import('./features/shop/cart-page.component').then((m) => m.CartPageComponent),
  },
  {
    path: 'shop/checkout',
    title: 'Paiement · CARTATI',
    loadComponent: () => import('./features/checkout/checkout-page.component').then((m) => m.CheckoutPageComponent),
  },
  { path: '**', redirectTo: 'shop' },
];
