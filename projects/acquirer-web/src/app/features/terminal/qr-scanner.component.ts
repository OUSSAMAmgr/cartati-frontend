import { ChangeDetectionStrategy, Component, output, signal } from '@angular/core';
import { ZXingScannerModule } from '@zxing/ngx-scanner';
import { BarcodeFormat } from '@zxing/library';

/**
 * Lecture du QR à la caméra (@zxing/ngx-scanner), chargée seulement quand le commerçant l'active (@defer
 * dans le terminal). Émet le texte brut du QR ; sa validation est faite par parseWalletPayload.
 * Le flux vidéo reste dans le navigateur : rien n'est envoyé ni enregistré.
 */
@Component({
  selector: 'ct-qr-scanner',
  standalone: true,
  imports: [ZXingScannerModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <zxing-scanner
      class="scanner"
      [formats]="formats"
      [tryHarder]="true"
      (scanSuccess)="scanned.emit($event)"
      (permissionResponse)="onPermission($event)"
      (camerasNotFound)="problem.set('Aucune caméra détectée : collez le contenu du QR ci-dessous.')"
    />
    @if (problem()) {
      <p class="problem" role="status" data-testid="scanner-problem">{{ problem() }}</p>
    }
  `,
  styles: `
    .scanner { display: block; max-width: 360px; }
    .problem { color: #8a5300; }
  `,
})
export class QrScannerComponent {
  readonly scanned = output<string>();
  protected readonly formats = [BarcodeFormat.QR_CODE];
  protected readonly problem = signal<string | null>(null);

  protected onPermission(granted: boolean): void {
    this.problem.set(granted ? null : 'Accès à la caméra refusé : collez le contenu du QR ci-dessous.');
  }
}
