import { Routes } from '@angular/router';

// Écrans du porteur : CFL-60
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  { path: 'login', loadComponent: () => import('./features/welcome-page.component').then((m) => m.WelcomePageComponent) },
  { path: '**', redirectTo: '' },
];
