# CARTATI · Frontend commun (équipes A, B et C)

Développé **en fin de projet**, une fois le backend terminé, par les trois équipes ensemble.
Workspace Angular CLI multi-projets (Angular 18), créé au lot L18.

| Projet | Équipe | Contenu |
|---|---|---|
| `projects/shared` | A + B + C | clients API générés depuis `cartati-socle/contracts`, interceptors (auth, correlation, idempotency, timeout, retry, error), guards par rôle, pipes `money` / `maskPan`, conversion en centimes, Luhn, traduction des codes de refus |
| `projects/acquirer-web` | A | boutique + page de paiement + OTP + écran « en attente », terminal (pavé, carte, scan QR), espace commerçant |
| `projects/cardholder-app` | C | Ionic 8 + Capacitor 6 (web + Android) : comptes, opérations, cartes, opposition, plafonds, virtuelles, prépayée, boîte SMS OTP, portefeuille QR |
| `projects/switch-console` | B | journal des transactions (PAN masqué), mode panne (TEACHER), circuits, compensation et écarts de réconciliation |
| `e2e/` | A + B + C | Playwright : parcours complet |

Règles : aucun appel HTTP écrit à la main (clients générés), montants en centimes (jamais de float),
PAN jamais stocké, `transactionId` généré à l'ouverture de la page de paiement.
Le détail des écrans est dans `docs/plan/PLAN.md` (dossier de pilotage), section « Frontend et application mobile ».

## Démarrage
```bash
npm ci                     # Node 20+ (Angular 18.2)
npm test                   # Jest : lib shared et applications
npm run lint               # ESLint (angular-eslint)
npx ng build shared        # lib @cartati/shared (ng-packagr)
npm run e2e                # Playwright contre la stack de cartati-socle (GATEWAY_URL, défaut http://localhost:8080)
```

## Outillage du workspace
- Workspace Angular CLI sans application racine (`ng new --create-application=false`), projets dans `projects/`.
- Angular Material, Jest (`jest-preset-angular`, configuration unique `jest.config.js`), ESLint, Playwright (`e2e/`).
- `@cartati/shared` est résolu vers ses sources (`tsconfig.json`, `paths`) : une application n'attend pas le build de la lib.

## Lib `@cartati/shared`
- **Clients générés** (openapi-generator 7.10.0, `typescript-angular`) depuis les contrats épinglés
  (`contracts.version`, actuellement `contracts-v1.6.0`) : `scripts/generate-api.sh` (Java 17+ requis) écrit
  `projects/shared/api/<user|acquirer|switch|token|issuer>/`, un point d'entrée secondaire chacun :
  `import { PaymentsService } from '@cartati/shared/api/acquirer'`. Le code généré est versionné ; la CI le
  régénère et échoue s'il diffère. `scripts/contract-operations.mjs` en tire la table des opérations
  (`x-timeout-ms`, en-tête `Idempotency-Key` déclaré) utilisée par les interceptors.
- **`provideCartati({ apiBaseUrl?, auth?, refreshTokenStore? })`** : HttpClient + interceptors, chemins
  relatifs (`/api/...`, même origine que Nginx) par défaut.
- **Interceptors**, dans l'ordre : `error` (ProblemDetail → `ApiError`, message français par `code`),
  `correlation` (`X-Correlation-Id`), `idempotency` (`Idempotency-Key`), `retry` (GET ou idempotent, réseau/503,
  backoff, `Retry-After`), `timeout` (budget `x-timeout-ms` du contrat, 15 s par défaut), `auth` (JWT en mémoire,
  refresh unique partagé, redirection vers la connexion).
- **Session et gardes** : `AuthSession` (signals), `roleGuard(...roles)`, `authGuard`.
- **Montants** : `toCents('12,50')` → `1250` sans aucun float, `formatCents` et pipe `money` (MAD, fr-MA).
- **Carte** : `isLuhnValid`, `parseExpiry`/`isExpiryValid`, `isCvvValid`, validateurs de formulaire, pipe `maskPan`.
- **Codes** : `messageForCode`, `REFUSAL_MESSAGES`, `TRANSACTION_STATUS_LABELS`.
