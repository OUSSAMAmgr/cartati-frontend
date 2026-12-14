import { Routes } from '@angular/router';
import { roleGuard } from '@cartati/shared';
import { Role } from '@cartati/shared/api/user';

/**
 * Console du switch (équipe B, PLAN.md) : journal, circuits, mode panne, compensation, réconciliation.
 * Réservée aux rôles ADMIN et RESILIENCE_TESTER (contrat switch.yaml) ; l'injection de panne au seul RESILIENCE_TESTER et les
 * réconciliations de l'émetteur (issuer.yaml : AGENT, ADMIN) à l'ADMIN. Les gardes évitent seulement un écran
 * inutilisable : le contrôle réel est fait par la gateway et les services.
 */
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'journal' },
  {
    path: '',
    canActivateChild: [roleGuard(Role.ADMIN, Role.RESILIENCE_TESTER)],
    children: [
      {
        path: 'journal',
        title: 'Journal · Console du switch',
        loadComponent: () => import('./features/journal/journal-page.component').then((m) => m.JournalPageComponent),
      },
      {
        path: 'circuits',
        title: 'Circuits · Console du switch',
        loadComponent: () => import('./features/circuits/circuits-page.component').then((m) => m.CircuitsPageComponent),
      },
      {
        path: 'faults',
        title: 'Mode panne · Console du switch',
        loadComponent: () => import('./features/faults/faults-page.component').then((m) => m.FaultsPageComponent),
      },
      {
        path: 'clearing',
        title: 'Compensation · Console du switch',
        loadComponent: () => import('./features/clearing/clearing-page.component').then((m) => m.ClearingPageComponent),
      },
      {
        path: 'reconciliations',
        title: 'Réconciliations · Console du switch',
        canActivate: [roleGuard(Role.ADMIN)],
        loadComponent: () =>
          import('./features/reconciliations/reconciliations-page.component').then((m) => m.ReconciliationsPageComponent),
      },
      {
        path: 'reconciliations/:reconciliationId',
        title: 'Réconciliation · Console du switch',
        canActivate: [roleGuard(Role.ADMIN)],
        loadComponent: () =>
          import('./features/reconciliations/reconciliation-detail-page.component').then((m) => m.ReconciliationDetailPageComponent),
      },
    ],
  },
  {
    path: 'login',
    title: 'Connexion · Console du switch',
    loadComponent: () => import('./features/auth/login-page.component').then((m) => m.LoginPageComponent),
  },
  {
    path: 'change-password',
    title: 'Mot de passe · Console du switch',
    canActivate: [roleGuard()],
    loadComponent: () => import('./features/auth/change-password-page.component').then((m) => m.ChangePasswordPageComponent),
  },
  {
    path: 'forbidden',
    title: 'Accès refusé · Console du switch',
    loadComponent: () => import('./features/auth/forbidden-page.component').then((m) => m.ForbiddenPageComponent),
  },
  { path: '**', redirectTo: 'journal' },
];
