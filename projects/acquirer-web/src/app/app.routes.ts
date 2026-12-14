import { Routes } from '@angular/router';
import { roleGuard } from '@cartati/shared';
import { Role } from '@cartati/shared/api/user';

/**
 * Trois zones (PLAN.md) : boutique de démo (/shop, publique), terminal (/terminal) et espace commerçant
 * (/merchant), ces deux derniers réservés au rôle MERCHANT (la garde évite un écran inutilisable ; le contrôle
 * réel est fait par la gateway et l'acquéreur).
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
  {
    path: 'terminal',
    title: 'Terminal · CARTATI',
    canActivate: [roleGuard(Role.MERCHANT)],
    loadComponent: () => import('./features/terminal/terminal-page.component').then((m) => m.TerminalPageComponent),
  },
  {
    path: 'login',
    title: 'Connexion · CARTATI',
    loadComponent: () => import('./features/auth/login-page.component').then((m) => m.LoginPageComponent),
  },
  {
    path: 'change-password',
    title: 'Mot de passe · CARTATI',
    canActivate: [roleGuard()],
    loadComponent: () => import('./features/auth/change-password-page.component').then((m) => m.ChangePasswordPageComponent),
  },
  {
    path: 'forbidden',
    title: 'Accès refusé · CARTATI',
    loadComponent: () => import('./features/auth/forbidden-page.component').then((m) => m.ForbiddenPageComponent),
  },
  { path: '**', redirectTo: 'shop' },
];
