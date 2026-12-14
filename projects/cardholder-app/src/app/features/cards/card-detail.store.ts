import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { ApiError, AuthSession, formatCents, newUuid, toApiError } from '@cartati/shared';
import {
  AccountResponseTypeEnum,
  BlockCardRequestReasonEnum,
  CardClosureResponse,
  CardResponse,
  CardResponseTypeEnum,
  CardsService,
  RevealedCard,
} from '@cartati/shared/api/issuer';
import { Observable, switchMap } from 'rxjs';
import { CardholderContext } from '../../core/cardholder-context';
import { LoginIdentity } from '../../core/login-identity';
import { cardActions, parseLimits } from './card-rules';
import { parseTopup } from './prepaid-rules';

/** Durée d'affichage du PAN complet : ensuite il est effacé de la mémoire de l'écran. */
export const REVEAL_DISPLAY_MS = 30_000;

/**
 * État de l'écran « détail de la carte » (une instance par écran) : lecture, blocage, opposition,
 * déblocage, plafonds, PAN complet après ré-authentification, recharge et clôture d'une prépayée,
 * révocation d'une virtuelle. Une seule opération à la fois ; chaque réponse de l'émetteur remplace la
 * carte affichée (l'émetteur reste juge des règles).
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

  /** Compte de la carte (prépayée : son solde propre ; virtuelle : son compte de financement) */
  readonly account = computed(() => this.context.accounts().find((account) => account.id === this.state()?.accountId) ?? null);
  /** Comptes courants ouverts du porteur : source d'une recharge, destination du solde d'une prépayée close */
  readonly currentAccounts = computed(() => this.context.accounts().filter((account) => account.type === AccountResponseTypeEnum.CURRENT));

  /**
   * Clé d'idempotence de la recharge (topupId) : générée à l'ouverture de l'écran, gardée après un échec (un nouvel
   * essai ne recharge pas deux fois), renouvelée après un succès ou un IDEMPOTENCY_CONFLICT (autre montant).
   */
  private topupId = newUuid();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.hidePan());
  }

  load(cardId: string): void {
    this.loading.set(true);
    this.error.set(null);
    // Comptes du porteur (soldes de la prépayée, comptes courants) : déjà lus par l'accueil, sauf lien direct
    this.context.load().subscribe({ error: () => undefined });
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

  /**
   * Recharge d'une prépayée depuis un compte courant du porteur (montant saisi en dirhams).
   * @returns false si la saisie est refusée avant l'envoi (message dans error)
   */
  topUp(amountInput: string, sourceAccountId: string): boolean {
    const source = this.currentAccounts().find((account) => account.id === sourceAccountId) ?? null;
    const topup = parseTopup(amountInput, this.account(), source);
    if (!topup.ok) {
      this.notice.set(null);
      this.error.set(topup.error);
      return false;
    }
    const topupRequest = { topupId: this.topupId, amount: topup.amount, sourceAccountId };
    this.execute(
      (id) => this.api.topUp({ id, topupRequest }),
      () => {
        this.topupId = newUuid();
        this.refreshAccounts();
        return `Recharge de ${formatCents(topup.amount)} effectuée.`;
      },
      (error) => {
        if (error.code === 'IDEMPOTENCY_CONFLICT') {
          this.topupId = newUuid();
        }
        if (error.outcomeUnknown) {
          return 'Réponse de la banque non reçue : réessayez, la recharge ne sera pas faite deux fois.';
        }
        return error.message;
      },
    );
    return true;
  }

  /**
   * Clôture d'une prépayée (solde viré sur le compte courant choisi, sinon le plus ancien) ou révocation d'une
   * virtuelle. Idempotente chez l'émetteur : un nouvel essai renvoie la même réponse.
   */
  close(refundAccountId?: string): void {
    const closeCardRequest = refundAccountId ? { refundAccountId } : undefined;
    this.execute(
      (id) => this.api.closeCard({ id, closeCardRequest }),
      (closure: CardClosureResponse) => {
        if (closure.card) {
          this.state.set(closure.card);
        }
        this.refreshAccounts();
        if (closure.card?.type === CardResponseTypeEnum.VIRTUAL) {
          return 'Carte virtuelle révoquée : elle ne peut plus payer.';
        }
        return closure.refundedAmount
          ? `Carte clôturée : ${formatCents(closure.refundedAmount)} remboursés sur votre compte courant.`
          : 'Carte clôturée.';
      },
    );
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
    this.execute(call, (card) => {
      this.state.set(card);
      return done;
    });
  }

  /** Une opération à la fois sur la carte affichée ; message de succès ou d'erreur en français. */
  private execute<T>(
    call: (cardId: string) => Observable<T>,
    onSuccess: (response: T) => string,
    onError: (error: ApiError) => string = (error) => error.message,
  ): void {
    const id = this.state()?.id;
    if (!id || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    call(id).subscribe({
      next: (response) => {
        this.busy.set(false);
        this.notice.set(onSuccess(response));
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.error.set(onError(toApiError(error)));
      },
    });
  }

  /** Soldes relus après une recharge ou une clôture (l'accueil les relit aussi à son retour). */
  private refreshAccounts(): void {
    this.context.load(true).subscribe({ error: () => undefined });
  }
}
