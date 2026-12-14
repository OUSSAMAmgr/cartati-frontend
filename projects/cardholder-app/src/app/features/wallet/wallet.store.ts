import { Injectable, computed, inject, signal } from '@angular/core';
import { toApiError } from '@cartati/shared';
import { CardResponse, CardsService } from '@cartati/shared/api/issuer';
import { TokenView, TokensService } from '@cartati/shared/api/token';
import { Observable, finalize, forkJoin, map, switchMap } from 'rxjs';
import { CardholderContext } from '../../core/cardholder-context';
import { deviceId } from '../../core/device-id';
import { loadOverview } from '../home/overview';
import { deviceTokens, walletEligibleCards } from './wallet-rules';

/**
 * Portefeuille de ce téléphone (une instance par écran) : tokens de l'appareil (token-service, PAN masqué
 * seulement), cartes du porteur que l'on peut y ajouter, ajout (provisioning par l'émetteur, qui seul déchiffre
 * le PAN) et retrait (token suspendu : tout cryptogramme ultérieur est refusé).
 */
@Injectable()
export class WalletStore {
  private readonly tokensApi = inject(TokensService);
  private readonly cardsApi = inject(CardsService);
  private readonly context = inject(CardholderContext);

  readonly device = deviceId();
  private readonly allTokens = signal<TokenView[]>([]);
  private readonly cards = signal<CardResponse[]>([]);

  readonly tokens = computed(() => deviceTokens(this.allTokens(), this.device));
  readonly eligible = computed(() => walletEligibleCards(this.cards(), this.tokens(), Date.now()));
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  /** Tokens et cartes relus ensemble (après un ajout, un retrait, en tirant vers le bas) */
  load(done?: () => void): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({ tokens: this.tokensApi.listTokens({}), cards: this.loadCards() })
      .pipe(
        finalize(() => {
          this.loading.set(false);
          done?.();
        }),
      )
      .subscribe({
        next: ({ tokens, cards }) => {
          this.allTokens.set(tokens);
          this.cards.set(cards);
        },
        error: (error: unknown) => this.error.set(toApiError(error).message),
      });
  }

  /** Ajout idempotent chez l'émetteur par (carte, appareil) : un nouvel essai rend le même token. */
  add(card: CardResponse): void {
    const id = card.id;
    if (!id || this.busy()) {
      return;
    }
    this.run(this.cardsApi.addToWallet({ id, walletProvisioningRequest: { deviceId: this.device } }), `Carte ${card.maskedPan} ajoutée au portefeuille.`);
  }

  remove(token: TokenView): void {
    if (this.busy()) {
      return;
    }
    this.run(this.tokensApi.suspendToken({ token: token.token }), `Carte ${token.maskedPan} retirée du portefeuille.`);
  }

  private run(call: Observable<unknown>, done: string): void {
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    call.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        this.notice.set(done);
        this.load();
      },
      error: (error: unknown) => this.error.set(toApiError(error).message),
    });
  }

  private loadCards(): Observable<CardResponse[]> {
    return this.context.load().pipe(
      switchMap(() => loadOverview(this.cardsApi, this.context.accounts())),
      map((overview) => overview.flatMap((entry) => entry.cards)),
    );
  }
}
