import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatToolbarModule } from '@angular/material/toolbar';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthSession } from '@cartati/shared';
import { Role } from '@cartati/shared/api/user';

@Component({
  selector: 'ct-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatToolbarModule, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <mat-toolbar color="primary" class="toolbar">
      <a routerLink="/journal" class="brand">Switch CARTATI</a>
      @if (canUseConsole()) {
        <nav>
          <a mat-button routerLink="/journal" routerLinkActive="active" data-testid="nav-journal">Journal</a>
          <a mat-button routerLink="/circuits" routerLinkActive="active" data-testid="nav-circuits">Circuits</a>
          <a mat-button routerLink="/faults" routerLinkActive="active" data-testid="nav-faults">Mode panne</a>
          <a mat-button routerLink="/clearing" routerLinkActive="active" data-testid="nav-clearing">Compensation</a>
          @if (isAdmin()) {
            <a mat-button routerLink="/reconciliations" routerLinkActive="active" data-testid="nav-reconciliations">Réconciliations</a>
          }
        </nav>
      }
      <span class="ct-spacer"></span>
      @if (session.isAuthenticated()) {
        <span class="role" data-testid="current-role">{{ roleLabel() }}</span>
        <button mat-button type="button" data-testid="logout" (click)="logout()">Déconnexion</button>
      }
    </mat-toolbar>
    <main>
      <router-outlet />
    </main>
  `,
  styles: `
    .toolbar { position: sticky; top: 0; z-index: 10; gap: 8px; flex-wrap: wrap; height: auto; min-height: 64px; }
    .active { background: rgba(255, 255, 255, 0.16); }
    .brand { color: inherit; text-decoration: none; font-weight: 600; margin-right: 16px; }
    .role { font-size: 0.85rem; opacity: 0.85; }
  `,
})
export class AppComponent {
  protected readonly session = inject(AuthSession);
  protected readonly isAdmin = computed(() => this.session.roles().includes(Role.ADMIN));
  protected readonly canUseConsole = computed(() => this.session.hasAnyRole([Role.ADMIN, Role.RESILIENCE_TESTER]));
  protected readonly roleLabel = computed(() => {
    const roles = this.session.roles();
    return roles.includes(Role.RESILIENCE_TESTER) ? 'Testeur de résilience' : roles.includes(Role.ADMIN) ? 'Administrateur' : roles.join(', ');
  });

  protected logout(): void {
    this.session.logout().subscribe();
  }
}
