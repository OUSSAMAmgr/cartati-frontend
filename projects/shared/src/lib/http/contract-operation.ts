/** Une opération d'un contrat OpenAPI, vue par les interceptors (table générée depuis les contrats épinglés). */
export interface ContractOperation {
  readonly method: string;
  /** Chemin du contrat, ex. /api/acquirer/payments/{transactionId} */
  readonly path: string;
  readonly pattern: RegExp;
  readonly operationId: string;
  /** Extension x-timeout-ms du contrat, null si absente */
  readonly timeoutMs: number | null;
  /** Le contrat déclare l'en-tête Idempotency-Key : la requête peut être rejouée sans double effet */
  readonly idempotencyKey: boolean;
}
