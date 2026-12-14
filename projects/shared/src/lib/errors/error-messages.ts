import type { PendingReason, RefusalCode, TransactionStatus } from '@cartati/shared/api/acquirer';

/**
 * Traduction en français des codes stables des contrats (ProblemDetail.code et codes de refus).
 * Le front affiche ces libellés, jamais le `detail` technique du backend.
 */

/** Codes de refus d'une autorisation (réponse 200/201 avec status REFUSEE). */
export const REFUSAL_MESSAGES: Readonly<Record<RefusalCode, string>> = {
  SOLDE_INSUFFISANT: 'Solde insuffisant.',
  CARTE_BLOQUEE: 'Carte bloquée. Contactez votre banque.',
  CARTE_EXPIREE: 'Carte expirée.',
  PLAFOND_DEPASSE: 'Plafond de la carte dépassé.',
  OTP_INVALIDE: 'Code de confirmation incorrect.',
  FRAUDE_SUSPECTEE: 'Paiement refusé par mesure de sécurité.',
  BANQUE_INDISPONIBLE: 'La banque de la carte ne répond pas. Réessayez plus tard.',
};

/** Codes produits par le front lui-même (pas de réponse exploitable du serveur). */
export const CLIENT_ERROR_CODES = {
  timeout: 'DELAI_DEPASSE',
  network: 'RESEAU_INDISPONIBLE',
  unknown: 'ERREUR_INCONNUE',
} as const;

/** Codes d'erreur (ProblemDetail.code) des 5 contrats HTTP, plus ceux du front. */
export const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  // Front
  DELAI_DEPASSE: "Le serveur n'a pas répondu à temps.",
  RESEAU_INDISPONIBLE: 'Connexion impossible. Vérifiez votre réseau.',
  ERREUR_INCONNUE: 'Une erreur inattendue est survenue.',
  // Requête et sécurité
  VALIDATION_ERROR: 'Certaines informations sont invalides.',
  MALFORMED_REQUEST: 'Requête illisible.',
  UNAUTHENTICATED: 'Votre session a expiré. Reconnectez-vous.',
  FORBIDDEN_OPERATION: "Vous n'avez pas le droit d'effectuer cette opération.",
  RATE_LIMITED: 'Trop de requêtes. Patientez quelques secondes.',
  IDEMPOTENCY_CONFLICT: 'Cette opération a déjà été envoyée avec des données différentes.',
  MODIFICATION_CONCURRENTE: 'Les données ont été modifiées entre-temps. Rechargez la page.',
  SERVICE_INDISPONIBLE: 'Service momentanément indisponible.',
  // Authentification (user-service)
  INVALID_CREDENTIALS: 'Numéro de téléphone ou mot de passe incorrect.',
  ACCOUNT_BLOCKED: 'Compte bloqué après plusieurs échecs de connexion. Contactez un agent.',
  PASSWORD_CHANGE_REQUIRED: 'Vous devez changer votre mot de passe.',
  INVALID_PASSWORD_CHANGE: 'Le nouveau mot de passe ne respecte pas les règles.',
  INVALID_REFRESH_TOKEN: 'Votre session a expiré. Reconnectez-vous.',
  REAUTHENTIFICATION_REQUISE: 'Saisissez de nouveau votre mot de passe pour continuer.',
  USER_NOT_FOUND: 'Utilisateur inconnu.',
  USER_ALREADY_EXISTS: 'Un utilisateur existe déjà avec ce numéro.',
  INVALID_CLIENT: 'Client de service inconnu.',
  UNSUPPORTED_GRANT_TYPE: "Type d'authentification non supporté.",
  // Paiement (acquéreur, switch)
  ...REFUSAL_MESSAGES,
  TRANSACTION_INCONNUE: 'Transaction introuvable.',
  TRANSITION_INTERDITE: "Opération impossible dans l'état actuel de la transaction.",
  MONTANT_SUPERIEUR_AUTORISE: 'Le montant dépasse le montant autorisé.',
  REMBOURSEMENT_EXCESSIF: 'Le remboursement dépasse le montant restant remboursable.',
  OTP_NON_ATTENDU: "Aucun code de confirmation n'est attendu pour ce paiement.",
  SWITCH_INDISPONIBLE: 'Le réseau de paiement est indisponible. Réessayez plus tard.',
  BIN_INCONNU: "Carte non reconnue par le réseau.",
  EMETTEUR_INCONNU: 'Banque émettrice inconnue.',
  COMMERCANT_INCONNU: 'Commerçant inconnu.',
  COMMERCANT_EXISTANT: 'Ce commerçant existe déjà.',
  CLE_MARCHAND_INVALIDE: 'Clé commerçant invalide.',
  SESSION_INCONNUE: 'Session de paiement introuvable.',
  SESSION_EXPIREE: 'La session de paiement a expiré. Recommencez votre achat.',
  JETON_SESSION_INVALIDE: 'Session de paiement invalide.',
  DATE_COMPENSATION_INVALIDE: 'Date de compensation invalide.',
  FICHIER_INCONNU: 'Fichier de compensation introuvable.',
  FICHIER_INVALIDE: 'Fichier de compensation invalide.',
  // Console du switch (codes du switch-service absents du contrat)
  COMPENSATION_ECHOUEE: 'La production du fichier de compensation a échoué.',
  MODE_PANNE_INVALIDE: 'Panne refusée : émetteur inconnu, ou délai manquant pour une banque lente.',
  // Portefeuille (token-service)
  TOKEN_INCONNU: 'Carte du portefeuille inconnue.',
  TOKEN_INACTIF: "Cette carte n'est plus active dans le portefeuille.",
  CRYPTOGRAMME_INVALIDE: 'QR code invalide.',
  CRYPTOGRAMME_EXPIRE: 'QR code expiré. Générez-en un nouveau.',
  CRYPTOGRAMME_REJOUE: 'Ce QR code a déjà été utilisé.',
  TOKEN_SERVICE_INDISPONIBLE: 'Le portefeuille est momentanément indisponible.',
  // Émetteur
  CARTE_INCONNUE: 'Carte introuvable.',
  CARTE_INVALIDE: 'Données de carte invalides.',
  CARTE_INACTIVE: "Cette carte n'est pas active.",
  CARTE_CLOSE: 'Cette carte est clôturée.',
  CARTE_VIRTUELLE_INVALIDE: 'Paramètres de carte virtuelle invalides.',
  OPPOSITION_DEFINITIVE: 'Carte en opposition définitive (perte ou vol) : elle ne peut pas être débloquée.',
  PROVISIONS_EN_COURS: 'Des paiements sont encore en cours sur cette carte.',
  OPERATION_NON_SUPPORTEE: "Opération non disponible pour ce type de carte.",
  PLAFONDS_INVALIDES: 'Plafonds hors des bornes autorisées pour cette carte.',
  PLAFOND_KYC_DEPASSE: 'Recharge au-delà du plafond de votre niveau de vérification.',
  COMPTE_INCONNU: 'Compte introuvable.',
  COMPTE_INVALIDE: 'Compte invalide pour cette opération.',
  PORTEUR_INCONNU: 'Porteur introuvable.',
  PORTEUR_EXISTANT: 'Ce porteur existe déjà.',
  RECONCILIATION_INCONNUE: 'Réconciliation introuvable.',
  RECONCILIATION_EN_COURS: 'Une réconciliation de ce fichier est déjà en cours.',
};

/** Message français d'un code (refus ou erreur) ; repli sur le message générique. */
export function messageForCode(code: string | null | undefined): string {
  return code && Object.hasOwn(ERROR_MESSAGES, code) ? ERROR_MESSAGES[code] : ERROR_MESSAGES[CLIENT_ERROR_CODES.unknown];
}

export const TRANSACTION_STATUS_LABELS: Readonly<Record<TransactionStatus, string>> = {
  EN_ATTENTE: 'En attente',
  AUTORISEE: 'Autorisée',
  REFUSEE: 'Refusée',
  ANNULEE: 'Annulée',
  CAPTUREE: 'Capturée',
  REMBOURSEE: 'Remboursée',
};

export const PENDING_REASON_LABELS: Readonly<Record<PendingReason, string>> = {
  OTP_REQUIRED: 'Code de confirmation attendu',
  ISSUER_TIMEOUT: "La banque n'a pas encore répondu ; le paiement n'est pas accepté.",
};
