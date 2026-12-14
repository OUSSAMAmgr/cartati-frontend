/*
 * API publique de @cartati/shared (lib commune aux équipes A, B et C).
 * Les clients générés depuis les contrats sont des points d'entrée secondaires :
 *   import { PaymentsService } from '@cartati/shared/api/acquirer';
 */
export * from './lib/provide-cartati';
export * from './lib/ids';

export * from './lib/money/money';
export * from './lib/money/money.pipe';

export * from './lib/card/card';
export * from './lib/card/card.validators';
export * from './lib/card/mask-pan.pipe';

export * from './lib/errors/api-error';
export * from './lib/errors/error-messages';

export * from './lib/http/contract-operation';
export * from './lib/http/contract-operations';
export { CONTRACTS_VERSION } from './lib/http/contract-operations.generated';
export * from './lib/http/http-context';
export * from './lib/http/interceptors';

export * from './lib/auth/auth.config';
export * from './lib/auth/auth-session';
export * from './lib/auth/guards';
export * from './lib/auth/jwt';
export * from './lib/auth/password-rules';
export * from './lib/auth/refresh-token-store';
