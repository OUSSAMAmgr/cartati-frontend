import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTabsModule } from '@angular/material/tabs';
import {
  MoneyPipe,
  PENDING_REASON_LABELS,
  REFUSAL_MESSAGES,
  TRANSACTION_STATUS_LABELS,
  cvvValidator,
  expiryValidator,
  normalizePan,
  panValidator,
  parseExpiry,
} from '@cartati/shared';
import { Channel, Payment } from '@cartati/shared/api/acquirer';
import { isApproved } from '../checkout/payment-polling';
import { KEYPAD_LAYOUT, KeypadKey, centsToDigits, digitsToCents, keyFromKeyboard, pressKey } from './keypad';
import { QrScannerComponent } from './qr-scanner.component';
import { TerminalFlow } from './terminal-flow';
import { WalletPayload, parseWalletPayload, walletPayloadProblem } from './wallet-payload';

const KEY_LABELS: Partial<Record<KeypadKey, string>> = { back: '⌫', clear: 'C' };

/**
 * Terminal simulé (TPE) du commerçant : pavé numérique pour le montant, puis carte saisie (onglet « Carte »,
 * canal POS) ou QR du portefeuille (onglet « Mobile », canal WALLET : caméra ou collage du contenu), et ticket.
 */
@Component({
  selector: 'ct-terminal-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    DatePipe,
    MatCardModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatTabsModule,
    MoneyPipe,
    QrScannerComponent,
  ],
  providers: [TerminalFlow],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './terminal-page.component.html',
  styleUrl: './terminal-page.component.scss',
})
export class TerminalPageComponent implements OnInit {
  protected readonly flow = inject(TerminalFlow);
  protected readonly keys = KEYPAD_LAYOUT;
  protected readonly statusLabels = TRANSACTION_STATUS_LABELS;

  protected readonly digits = signal('');
  protected readonly amount = computed(() => digitsToCents(this.digits()));
  protected readonly cameraOn = signal(false);
  protected readonly qr = signal<WalletPayload | null>(null);
  protected readonly qrError = signal<string | null>(null);

  protected readonly cardForm = new FormGroup({
    pan: new FormControl('', { nonNullable: true, validators: [Validators.required, panValidator] }),
    expiry: new FormControl('', { nonNullable: true, validators: [Validators.required, expiryValidator()] }),
    cvv: new FormControl('', { nonNullable: true, validators: [Validators.required, cvvValidator] }),
  });
  protected readonly payload = new FormControl('', { nonNullable: true });

  ngOnInit(): void {
    this.flow.start();
  }

  protected keyLabel(key: KeypadKey): string {
    return KEY_LABELS[key] ?? key;
  }

  protected press(key: KeypadKey): void {
    if (this.flow.view().kind === 'entry') {
      this.digits.update((digits) => pressKey(digits, key));
    }
  }

  /** Clavier physique : chiffres et retour arrière hors des champs de saisie. */
  @HostListener('document:keydown', ['$event'])
  protected onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
      return;
    }
    const key = keyFromKeyboard(event.key);
    if (key) {
      event.preventDefault();
      this.press(key);
    }
  }

  protected payByCard(event?: Event): void {
    event?.preventDefault();
    if (this.cardForm.invalid) {
      this.cardForm.markAllAsTouched();
      return;
    }
    const { pan, expiry, cvv } = this.cardForm.getRawValue();
    const parsed = parseExpiry(expiry);
    if (!parsed) {
      return;
    }
    this.flow.submit(this.amount(), {
      channel: Channel.POS,
      card: { pan: normalizePan(pan), expiryMonth: parsed.month, expiryYear: parsed.year, cvv },
    });
  }

  /** QR lu par la caméra ou collé : validé, puis montant repris du QR si le pavé est vide. */
  protected readQr(text: string): void {
    const result = parseWalletPayload(text);
    if (!result.ok) {
      this.qr.set(null);
      this.qrError.set(result.error);
      return;
    }
    this.cameraOn.set(false);
    this.qr.set(result.payload);
    this.qrError.set(null);
    if (this.amount() === 0 && result.payload.amount !== null) {
      this.digits.set(centsToDigits(result.payload.amount));
    }
  }

  protected payByWallet(): void {
    const qr = this.qr();
    if (!qr) {
      this.qrError.set('Scannez ou collez le QR code du client.');
      return;
    }
    const problem = walletPayloadProblem(qr, this.amount());
    if (problem) {
      this.qrError.set(problem);
      return;
    }
    this.flow.submit(this.amount(), { channel: Channel.WALLET, wallet: qr.wallet });
  }

  protected newSale(): void {
    this.digits.set('');
    this.cardForm.reset();
    this.payload.reset();
    this.qr.set(null);
    this.qrError.set(null);
    this.cameraOn.set(false);
    this.flow.newSale();
  }

  protected approved(payment: Payment): boolean {
    return isApproved(payment);
  }

  protected refusalMessage(payment: Payment): string {
    return payment.refusalCode ? REFUSAL_MESSAGES[payment.refusalCode] : 'Paiement refusé.';
  }

  protected pendingMessage(payment: Payment | null): string {
    return payment?.pendingReason ? PENDING_REASON_LABELS[payment.pendingReason] : 'En attente de la réponse de la banque.';
  }

  protected tokenEnd(qr: WalletPayload): string {
    return qr.wallet.token.slice(-4);
  }

  protected print(): void {
    window.print();
  }
}
