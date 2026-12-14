import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { toApiError } from '@cartati/shared';
import { AdminService, CircuitState } from '@cartati/shared/api/switch';
import { Subject, catchError, exhaustMap, merge, of, timer } from 'rxjs';
import { CIRCUIT_STATE_LABELS, bulkheadLabel, circuitSeverity, faultSummary, rateLabel } from './circuit-view';

/** Période de rafraîchissement de l'état des circuits pendant la démo des pannes. */
export const CIRCUITS_REFRESH_MS = 3000;

/**
 * État des circuit breakers et bulkheads par émetteur (registres Resilience4j du switch), relu toutes les 3 s
 * tant que l'écran est affiché (exhaustMap : jamais deux lectures en même temps).
 */
@Component({
  selector: 'ct-circuits-page',
  standalone: true,
  imports: [DatePipe, MatButtonModule, MatCardModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ct-page">
      <header class="head">
        <h1>Circuits par émetteur</h1>
        <button mat-stroked-button type="button" (click)="refresh$.next()" data-testid="circuits-refresh">Actualiser</button>
      </header>
      <p class="muted">Actualisé toutes les 3 secondes. @if (updatedAt(); as at) { Dernière lecture : {{ at | date: 'HH:mm:ss' }}. }</p>
      @if (error()) {
        <p class="error" role="alert" data-testid="circuits-error">{{ error() }}</p>
      }
      <div class="grid">
        @for (circuit of circuits(); track circuit.issuerId) {
          <mat-card [attr.data-testid]="'circuit-' + circuit.issuerId" [class]="'sev-' + severity(circuit)">
            <mat-card-header>
              <mat-card-title>{{ circuit.issuerId }}</mat-card-title>
              <mat-card-subtitle data-testid="circuit-state">{{ stateLabels[circuit.state] }}</mat-card-subtitle>
            </mat-card-header>
            <mat-card-content>
              <dl>
                <dt>Taux d'échec</dt>
                <dd data-testid="circuit-failure-rate">{{ rate(circuit.failureRate) }}</dd>
                <dt>Appels lents</dt>
                <dd>{{ rate(circuit.slowCallRate) }}</dd>
                <dt>Appels mesurés / en échec</dt>
                <dd>{{ circuit.bufferedCalls }} / {{ circuit.failedCalls }}</dd>
                <dt>Refusés (circuit ouvert)</dt>
                <dd data-testid="circuit-not-permitted">{{ circuit.notPermittedCalls }}</dd>
                <dt>Bulkhead</dt>
                <dd>{{ bulkhead(circuit) }}</dd>
                <dt>Panne injectée</dt>
                <dd data-testid="circuit-fault">{{ fault(circuit) }}</dd>
              </dl>
            </mat-card-content>
          </mat-card>
        } @empty {
          @if (!error()) {
            <p class="muted">Lecture en cours…</p>
          }
        }
      </div>
    </section>
  `,
  styles: `
    .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }
    dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 8px 0 0; }
    dt { color: #5f6368; }
    dd { margin: 0; font-variant-numeric: tabular-nums; }
    .sev-ok { border-left: 6px solid #2e7d32; }
    .sev-warn { border-left: 6px solid #ed6c02; }
    .sev-down { border-left: 6px solid #b3261e; }
    .muted { color: #5f6368; }
    .error { color: #b3261e; }
  `,
})
export class CircuitsPageComponent implements OnInit {
  private readonly api = inject(AdminService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly stateLabels = CIRCUIT_STATE_LABELS;
  protected readonly rate = rateLabel;
  protected readonly bulkhead = bulkheadLabel;
  protected readonly fault = (circuit: CircuitState) => faultSummary(circuit.faultMode);
  protected readonly severity = (circuit: CircuitState) => circuitSeverity(circuit.state);

  protected readonly circuits = signal<CircuitState[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly updatedAt = signal<Date | null>(null);
  protected readonly refresh$ = new Subject<void>();

  ngOnInit(): void {
    merge(timer(0, CIRCUITS_REFRESH_MS), this.refresh$)
      .pipe(
        exhaustMap(() =>
          this.api.getCircuits().pipe(
            catchError((error: unknown) => {
              this.error.set(toApiError(error).message);
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((circuits) => {
        if (circuits) {
          this.error.set(null);
          this.circuits.set(circuits);
          this.updatedAt.set(new Date());
        }
      });
  }
}
