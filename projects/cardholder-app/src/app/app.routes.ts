import { Routes } from '@angular/router';
import { Role } from '@cartati/shared/api/user';
import { authGuard, roleGuard } from '@cartati/shared';

/**
 * Routes du porteur. La garde reprend la session si possible (Android : refresh token du stockage
 * sécurisé), impose le changement du mot de passe provisoire et le rôle CLIENT ; l'émetteur vérifie
 * de toute façon que chaque carte ou compte demandé appartient au porteur du JWT (sinon 403/404).
 */
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'tabs/home' },
  { path: 'login', loadComponent: () => import('./features/auth/login-page.component').then((m) => m.LoginPageComponent) },
  {
    path: 'change-password',
    canActivate: [authGuard],
    loadComponent: () => import('./features/auth/change-password-page.component').then((m) => m.ChangePasswordPageComponent),
  },
  { path: 'forbidden', loadComponent: () => import('./features/auth/forbidden-page.component').then((m) => m.ForbiddenPageComponent) },
  {
    path: 'tabs',
    canActivate: [roleGuard(Role.CLIENT)],
    loadComponent: () => import('./features/tabs/tabs-page.component').then((m) => m.TabsPageComponent),
    children: [
      { path: 'home', loadComponent: () => import('./features/home/home-page.component').then((m) => m.HomePageComponent) },
      {
        path: 'home/virtual-cards/new',
        loadComponent: () => import('./features/cards/virtual-card-new-page.component').then((m) => m.VirtualCardNewPageComponent),
      },
      {
        path: 'home/cards/:cardId',
        loadComponent: () => import('./features/cards/card-detail-page.component').then((m) => m.CardDetailPageComponent),
      },
      {
        path: 'operations',
        loadComponent: () => import('./features/operations/operations-page.component').then((m) => m.OperationsPageComponent),
      },
      { path: 'wallet', loadComponent: () => import('./features/wallet/wallet-page.component').then((m) => m.WalletPageComponent) },
      { path: 'inbox', loadComponent: () => import('./features/inbox/inbox-page.component').then((m) => m.InboxPageComponent) },
      { path: '', pathMatch: 'full', redirectTo: 'home' },
    ],
  },
  { path: '**', redirectTo: 'tabs/home' },
];
