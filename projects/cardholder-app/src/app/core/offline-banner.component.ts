import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NetworkStatus } from './network-status';

@Component({
  selector: 'ct-offline-banner',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!network.online()) {
      <div class="offline" role="status" data-testid="offline-banner">
        Hors ligne : les opérations sur vos cartes reprendront avec le réseau.
      </div>
    }
  `,
  styles: `
    .offline { background: #b3261e; color: #fff; padding: 6px 12px; font-size: 14px; text-align: center; }
  `,
})
export class OfflineBannerComponent {
  protected readonly network = inject(NetworkStatus);
}
