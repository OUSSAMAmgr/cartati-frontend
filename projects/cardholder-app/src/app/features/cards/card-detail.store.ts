import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { AuthSession, toApiError } from '@cartati/shared';
import { BlockCardRequestReasonEnum, CardResponse, CardsService, RevealedCard } from '@cartati/shared/api/issuer';
import { Observable, switchMap } from 'rxjs';
import { CardholderContext } from '../../core/cardholder-context';
import { LoginIdentity } from '../../core/login-identity';
import { cardActions, parseLimits } from './card-rules';

/** Durée d'affichage du PAN complet : ensuite il est effacé de la mémoire de l'écran. */
export const REVEAL_DISPLAY_MS = 30_000;

/**
 * État de l'écran « détail de la carte » (une instance par écran) : lecture, blocage, opposition,
 * déblocage, plafonds, PAN complet après ré-authentification. Une seule opération à la fois ; chaque
 * réponse de l'émetteur remplace la carte affichée (l'émetteur reste juge des règles).
 */
@Injectable()
export class CardDetailStore {
  private readonly api = inject(CardsService);
  private readonly session = inject(AuthSession);
  private readonly identity = inject(LoginIdentity);
  private readonly context = inject(CardholderContext);

  private readonly state = signal<CardResponse | null>(null);
  private revealTimer: ReturnType<typeof setTimeout> | null = null;

  readonly card = this.state.asReadonly();
  readonly actions = computed(() => cardActions(this.state()));
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  /** PAN complet : en mémoire pendant REVEAL_DISPLAY_MS seulement, jamais stocké ailleurs */
  readonly revealed = signal<RevealedCard | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.hidePan());
  }

  load(cardId: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.findById({ id: cardId }).subscribe({
      next: (card) => {
        this.loading.set(false);
        this.state.set(card);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.error.set(toApiError(error).message);
      },
    });
  }

  block(reason: BlockCardRequestReasonEnum): void {
    const done = reason === BlockCardRequestReasonEnum.TEMPORARY ? 'Carte bloquée.' : 'Opposition enregistrée : la carte est bloquée définitivement.';
    this.run((id) => this.api.block({ id, blockCardRequest: { reason } }), done);
  }

  unblock(): void {
    this.run((id) => this.api.unblock({ id }), 'Carte débloquée.');
  }

  /** @returns false si la saisie est refusée avant l'envoi (message dans error) */
  changeLimits(dailyInput: string, monthlyInput: string): boolean {
    const limits = parseLimits(dailyInput, monthlyInput);
    if (!limits.ok) {
      this.notice.set(null);
      this.error.set(limits.error);
      return false;
    }
    const { dailyLimit, monthlyLimit } = limits;
    this.run((id) => this.api.changeLimits({ id, cardLimitsRequest: { dailyLimit, monthlyLimit } }), 'Plafonds mis à jour.');
    return true;
  }

  /**
   * PAN complet : l'émetteur exige un JWT de moins de 120 s. Le porteur retape son mot de passe, l'app
   * ouvre une session neuve puis demande le PAN, affiché REVEAL_DISPLAY_MS puis effacé.
   */
  revealPan(password: string): void {
    const card = this.state();
    const phoneNumber = this.identity.phoneNumber() ?? this.context.cardholder()?.phoneNumber;
    if (!card?.id || this.busy()) {
      return;
    }
    if (!phoneNumber) {
      this.error.set('Reconnectez-vous pour afficher le numéro complet.');
      return;
    }
    const id = card.id;
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    this.session
      .login(phoneNumber, password)
      .pipe(switchMap(() => this.api.revealPan({ id })))
      .subscribe({
        next: (revealed) => {
          this.busy.set(false);
          this.showPan(revealed);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(toApiError(error).message);
        },
      });
  }

  hidePan(): void {
    if (this.revealTimer !== null) {
      clearTimeout(this.revealTimer);
      this.revealTimer = null;
    }
    this.revealed.set(null);
  }

  private showPan(revealed: RevealedCard): void {
    this.hidePan();
    this.revealed.set(revealed);
    this.revealTimer = setTimeout(() => this.hidePan(), REVEAL_DISPLAY_MS);
  }

  private run(call: (cardId: string) => Observable<CardResponse>, done: string): void {
    const id = this.state()?.id;
    if (!id || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    call(id).subscribe({
      next: (card) => {
        this.busy.set(false);
        this.state.set(card);
        this.notice.set(done);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.error.set(toApiError(error).message);
      },
    });
  }
}
