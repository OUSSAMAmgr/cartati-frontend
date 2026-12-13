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
