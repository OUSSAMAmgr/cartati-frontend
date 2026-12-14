import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { AuthSession, toApiError, withoutRetry } from '@cartati/shared';
import { AdminService, FaultMode, FaultType } from '@cartati/shared/api/switch';
import { Role } from '@cartati/shared/api/user';
import { forkJoin } from 'rxjs';
import { FAULT_TYPE_LABELS, faultSummary } from '../circuits/circuit-view';
import { ALL_ISSUERS, FAULT_EFFECTS, FaultFormValue, faultFormErrors, toFaultRequest } from './fault-form';

/**
 * Mode panne (démonstration des pannes) : le testeur de résilience (RESILIENCE_TESTER) injecte une panne vers un émetteur, ou la lève ;
 * l'administrateur voit les pannes actives sans pouvoir les modifier (403 côté switch). Les émetteurs proposés
 * sont ceux que le switch connaît (état des circuits).
 */
@Component({
  selector: 'ct-faults-page',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, MatButtonModule, MatCardModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatTableModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ct-page">
      <h1>Mode panne</h1>
      @if (!isResilienceTester()) {
        <p class="info" data-testid="faults-readonly">Lecture seule : seul le testeur de résilience (rôle RESILIENCE_TESTER) injecte ou lève une panne.</p>
      }

      <mat-card>
        <mat-card-header><mat-card-title>Pannes actives</mat-card-title></mat-card-header>
        <mat-card-content>
          @if (faults().length === 0) {
            <p class="muted" data-testid="faults-none">Aucune panne : le switch appelle les émetteurs normalement.</p>
          } @else {
            <table mat-table [dataSource]="faults()" data-testid="faults-table">
              <ng-container matColumnDef="issuerId">
                <th mat-header-cell *matHeaderCellDef>Émetteur</th>
                <td mat-cell *matCellDef="let f">{{ f.issuerId }}</td>
              </ng-container>
              <ng-container matColumnDef="mode">
                <th mat-header-cell *matHeaderCellDef>Panne</th>
                <td mat-cell *matCellDef="let f" data-testid="fault-mode">{{ summary(f) }}</td>
              </ng-container>
              <ng-container matColumnDef="activatedAt">
                <th mat-header-cell *matHeaderCellDef>Depuis (UTC)</th>
                <td mat-cell *matCellDef="let f">{{ f.activatedAt | date: 'HH:mm:ss' : 'UTC' }}</td>
              </ng-container>
              <ng-container matColumnDef="activatedBy">
                <th mat-header-cell *matHeaderCellDef>Par</th>
                <td mat-cell *matCellDef="let f">{{ f.activatedBy ?? '—' }}</td>
              </ng-container>
              <tr mat-header-row *matHeaderRowDef="columns"></tr>
              <tr mat-row *matRowDef="let row; columns: columns" [attr.data-testid]="'fault-row-' + row.issuerId"></tr>
            </table>
          }
        </mat-card-content>
        @if (isResilienceTester() && faults().length > 0) {
          <mat-card-actions>
            @if (confirmClear()) {
              <button mat-flat-button color="warn" type="button" [disabled]="busy()" (click)="clearAll()" data-testid="faults-clear-confirm">
                Confirmer la levée de toutes les pannes
              </button>
              <button mat-button type="button" (click)="confirmClear.set(false)">Annuler</button>
            } @else {
              <button mat-stroked-button color="warn" type="button" [disabled]="busy()" (click)="confirmClear.set(true)" data-testid="faults-clear">
                Lever toutes les pannes
              </button>
            }
          </mat-card-actions>
        }
      </mat-card>

      @if (isResilienceTester()) {
        <mat-card class="form-card">
          <mat-card-header><mat-card-title>Injecter une panne</mat-card-title></mat-card-header>
          <mat-card-content>
            <form [formGroup]="form" (ngSubmit)="apply()" data-testid="fault-form">
              <mat-form-field appearance="outline">
                <mat-label>Émetteur</mat-label>
                <mat-select formControlName="issuerId" data-testid="fault-issuer">
                  @for (issuer of issuers(); track issuer) {
                    <mat-option [value]="issuer">{{ issuer === all ? 'Tous les émetteurs' : issuer }}</mat-option>
                  }
                </mat-select>
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Panne</mat-label>
                <mat-select formControlName="mode" data-testid="fault-type">
                  @for (type of types; track type) {
                    <mat-option [value]="type">{{ typeLabels[type] }}</mat-option>
                  }
                </mat-select>
                <mat-hint data-testid="fault-effect">{{ effect() }}</mat-hint>
              </mat-form-field>
              @if (mode() === slowBank) {
                <mat-form-field appearance="outline">
                  <mat-label>Délai ajouté (ms)</mat-label>
                  <input matInput formControlName="delayMs" inputmode="numeric" data-testid="fault-delay" />
                </mat-form-field>
              }
              <mat-form-field appearance="outline">
                <mat-label>Durée (s, facultative)</mat-label>
                <input matInput formControlName="durationSeconds" inputmode="numeric" data-testid="fault-duration" />
                <mat-hint>Vide : jusqu'à la levée</mat-hint>
              </mat-form-field>
              @for (message of formErrors(); track message) {
                <p class="error" role="alert" data-testid="fault-form-error">{{ message }}</p>
              }
              <button mat-flat-button color="primary" type="submit" [disabled]="busy()" data-testid="fault-apply">Appliquer</button>
            </form>
          </mat-card-content>
        </mat-card>
      }

      @if (notice()) {
        <p class="info" role="status" data-testid="faults-notice">{{ notice() }}</p>
      }
      @if (error()) {
        <p class="error" role="alert" data-testid="faults-error">{{ error() }}</p>
      }
    </section>
  `,
  styles: `
    .form-card { margin-top: 16px; }
    form { display: flex; flex-direction: column; gap: 8px; max-width: 520px; }
    table { width: 100%; }
    .muted { color: #5f6368; }
    .error { color: #b3261e; }
    .info { color: #1b5e20; }
  `,
})
export class FaultsPageComponent implements OnInit {
  private readonly api = inject(AdminService);
  private readonly session = inject(AuthSession);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly all = ALL_ISSUERS;
  protected readonly slowBank = FaultType.SLOW_BANK;
  protected readonly types = Object.values(FaultType);
  protected readonly typeLabels = FAULT_TYPE_LABELS;
  protected readonly columns = ['issuerId', 'mode', 'activatedAt', 'activatedBy'];
  protected readonly summary = (fault: FaultMode) => faultSummary(fault);

  protected readonly isResilienceTester = computed(() => this.session.roles().includes(Role.RESILIENCE_TESTER));
  protected readonly faults = signal<FaultMode[]>([]);
  protected readonly issuers = signal<string[]>([ALL_ISSUERS]);
  protected readonly busy = signal(false);
  protected readonly confirmClear = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly formErrors = signal<string[]>([]);

  protected readonly form = new FormGroup({
    issuerId: new FormControl('', { nonNullable: true }),
    mode: new FormControl<FaultType>(FaultType.BANK_DOWN, { nonNullable: true }),
    delayMs: new FormControl('8000', { nonNullable: true }),
    durationSeconds: new FormControl('', { nonNullable: true }),
  });
  protected readonly mode = signal<FaultType>(FaultType.BANK_DOWN);
  protected readonly effect = computed(() => FAULT_EFFECTS[this.mode()]);

  ngOnInit(): void {
    this.form.controls.mode.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((mode) => this.mode.set(mode));
    this.reload();
  }

  protected apply(): void {
    const value: FaultFormValue = this.form.getRawValue();
    const errors = faultFormErrors(value);
    this.formErrors.set(errors);
    if (errors.length > 0 || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.notice.set(null);
    this.error.set(null);
    this.api.setFaultMode({ faultModeRequest: toFaultRequest(value) }, 'body', false, { context: withoutRetry() }).subscribe({
      next: (fault) => {
        this.busy.set(false);
        this.notice.set(fault.mode === FaultType.NONE ? `Panne levée pour ${fault.issuerId}.` : `Panne appliquée à ${fault.issuerId} : ${faultSummary(fault)}.`);
        this.reload();
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.error.set(toApiError(error).message);
      },
    });
  }

  protected clearAll(): void {
    this.busy.set(true);
    this.notice.set(null);
    this.error.set(null);
    this.api.clearFaultModes('body', false, { context: withoutRetry() }).subscribe({
      next: () => {
        this.busy.set(false);
        this.confirmClear.set(false);
        this.notice.set('Toutes les pannes sont levées.');
        this.reload();
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.confirmClear.set(false);
        this.error.set(toApiError(error).message);
      },
    });
  }

  private reload(): void {
    forkJoin({ faults: this.api.getFaultModes(), circuits: this.api.getCircuits() }).subscribe({
      next: ({ faults, circuits }) => {
        this.faults.set(faults.filter((fault) => fault.mode !== FaultType.NONE));
        const known = circuits.map((circuit) => circuit.issuerId);
        this.issuers.set([...known, ALL_ISSUERS]);
        if (!this.form.controls.issuerId.value && known.length > 0) {
          this.form.controls.issuerId.setValue(known[0]);
        }
      },
      error: (error: unknown) => this.error.set(toApiError(error).message),
    });
  }
}
