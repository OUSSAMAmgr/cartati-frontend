import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { toApiError } from '@cartati/shared';
import { CardsService, IssuedCardResponse } from '@cartati/shared/api/issuer';
import { VirtualCardForm, parseVirtualCardForm } from './virtual-card-rules';

/**
 * Création d'une carte virtuelle par le porteur (une instance par écran). La réponse de l'émetteur est la seule
 * qui contienne le PAN complet et le CVV (`Cache-Control: no-store`) : ils restent dans la mémoire de l'écran,
 * effacés quand le porteur confirme les avoir notés ou quitte l'écran ; jamais stockés ni journalisés.
 * La création n'est pas idempotente : un seul envoi à la fois (double appui ignoré), pas de nouvel essai
 * automatique ; une carte créée malgré une réponse perdue apparaît dans la liste et se révoque.
 */
@Injectable()
export class VirtualCardCreationStore {
  private readonly api = inject(CardsService);

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly issued = signal<IssuedCardResponse | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.forget());
  }

  /** @returns false si la saisie est refusée avant l'envoi (message dans error) */
  create(form: VirtualCardForm): boolean {
    if (this.busy()) {
      return false;
    }
    const parsed = parseVirtualCardForm(form);
    if (!parsed.ok) {
      this.error.set(parsed.error);
      return false;
    }
    this.busy.set(true);
    this.error.set(null);
    this.api.issueVirtual({ issueVirtualCardRequest: parsed.request }).subscribe({
      next: (issued) => {
        this.busy.set(false);
        this.issued.set(issued);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        const apiError = toApiError(error);
        this.error.set(
          apiError.outcomeUnknown
            ? 'Réponse de la banque non reçue : vérifiez vos cartes avant de recommencer (une carte a pu être créée).'
            : apiError.message,
        );
      },
    });
    return true;
  }

  /** Efface le PAN et le CVV ; renvoie l'id de la carte créée (pour ouvrir son détail). */
  forget(): string | null {
    const id = this.issued()?.card?.id ?? null;
    this.issued.set(null);
    return id;
  }
}
