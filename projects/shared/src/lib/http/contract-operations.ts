import { ContractOperation } from './contract-operation';
import { CONTRACT_OPERATIONS } from './contract-operations.generated';

/** Budget Front→A du contrat (15 s), appliqué aux opérations sans x-timeout-ms. */
export const DEFAULT_TIMEOUT_MS = 15_000;

/** Chemin d'une URL absolue ou relative, sans origine ni paramètres. */
export function pathOf(url: string): string {
  return new URL(url, 'http://cartati.invalid').pathname;
}

/** Opération du contrat correspondant à la requête (chemins littéraux avant les chemins à variable). */
export function findOperation(method: string, url: string): ContractOperation | undefined {
  const path = pathOf(url);
  const verb = method.toUpperCase();
  return CONTRACT_OPERATIONS.find((op) => op.method === verb && op.pattern.test(path));
}
