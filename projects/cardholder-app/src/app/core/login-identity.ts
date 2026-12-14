import { Injectable, signal } from '@angular/core';

/**
 * Numéro de téléphone saisi à la connexion, gardé en mémoire pour la ré-authentification (PAN complet) :
 * le porteur ne retape que son mot de passe. Jamais persisté ; absent après une reprise de session
 * (Android), l'écran se rabat alors sur le téléphone du porteur connu de la banque.
 */
@Injectable({ providedIn: 'root' })
export class LoginIdentity {
  private readonly phone = signal<string | null>(null);
  readonly phoneNumber = this.phone.asReadonly();

  remember(phoneNumber: string): void {
    this.phone.set(phoneNumber);
  }

  forget(): void {
    this.phone.set(null);
  }
}
