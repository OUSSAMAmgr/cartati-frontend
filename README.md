# CARTATI · Frontend commun (équipes A, B et C)

Développé **en fin de projet**, une fois le backend terminé, par les trois équipes ensemble.
Workspace Angular CLI multi-projets (Angular 18), créé au lot L18.

| Projet | Équipe | Contenu |
|---|---|---|
| `projects/shared` | A + B + C | clients API générés depuis `cartati-socle/contracts`, interceptors (auth, correlation, idempotency, timeout, retry, error), guards par rôle, pipes `money` / `maskPan`, conversion en centimes, Luhn, traduction des codes de refus |
| `projects/acquirer-web` | A | boutique + page de paiement + OTP + écran « en attente », terminal (pavé, carte, scan QR), espace commerçant |
| `projects/cardholder-app` | C | Ionic 8 + Capacitor 6 (web + Android) : comptes, opérations, cartes, opposition, plafonds, virtuelles, prépayée, boîte SMS OTP, portefeuille QR |
| `projects/switch-console` | B | journal des transactions (PAN masqué), mode panne (RESILIENCE_TESTER), circuits, compensation et écarts de réconciliation |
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
  (`contracts.version`, actuellement `contracts-v2.0.0`) : `scripts/generate-api.sh` (Java 17+ requis) écrit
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

## Application `acquirer-web` (équipe A)
```bash
npx ng serve acquirer-web    # http://localhost:4200, /api relayé vers http://localhost:8080 (proxy.conf.json)
```
- **Boutique** (`/shop`, publique) : catalogue statique (prix en centimes), panier en signals conservé dans
  `sessionStorage` (références et quantités seulement, jamais de donnée de paiement).
- **Configuration** : `/shop-config.json` (`shopName`, `merchantKey` = clé publiable `pk_` du commerçant,
  visible dans `GET /api/acquirer/merchants/me`). En développement, l'écrire dans
  `projects/acquirer-web/public/shop-config.json` (sans la commiter) ; dans l'image, variables
  `SHOP_MERCHANT_KEY` et `SHOP_NAME` (script `nginx/40-shop-config.sh` au démarrage). Sans clé, la boutique
  s'affiche mais le paiement est désactivé.
- **Page de paiement** (`/shop/checkout`) : à l'ouverture, session de paiement chez l'acquéreur avec la clé
  publiable (montant du panier figé, `transactionId` généré par A **à l'ouverture de la page**). La session
  (id, transactionId, jeton `X-Checkout-Token`) est gardée dans `sessionStorage` : un rechargement reprend la
  même session au lieu d'en ouvrir une seconde. Formulaire carte (Luhn, MM/AA, CVV), bouton désactivé pendant
  l'envoi et `Idempotency-Key` = transactionId (double clic = un seul paiement), modale OTP (compteur d'essais),
  écran « en attente » qui interroge la session (2 s puis backoff, ~2 min) sur délai dépassé, erreur réseau ou
  `ISSUER_TIMEOUT` : jamais « accepté » sans réponse du serveur. PAN, CVV et OTP ne sont jamais stockés.
- **Connexion commerçant** (`/login`, `/change-password`, `/forbidden`) : utilisateur MERCHANT de user-service,
  access token en mémoire (un rechargement redemande la connexion). Terminal et espace commerçant sont gardés
  par `roleGuard(Role.MERCHANT)` ; le commerçant (`merchantId`) est lu par `GET /merchants/me`.
- **Terminal** (`/terminal`) : pavé numérique de TPE (le montant se remplit par la droite, en centimes, clavier
  physique accepté), onglet « Carte » (canal POS, PAN/MM-AA/CVV) et onglet « Mobile » (canal WALLET) : scan du
  QR à la caméra (`@zxing/ngx-scanner`, chargé à la demande) ou collage du contenu du QR (secours de démo). Le
  QR est la réponse du token-service (`{token, cryptogram, atc, amount, expiresAt…}`) ; seul
  `{token, cryptogram, atc}` est envoyé, le montant du QR remplit le pavé vide et un QR expiré ou d'un autre
  montant est signalé avant l'envoi. `transactionId` généré à l'ouverture de la vente (`Idempotency-Key`),
  même écran « en attente » que la boutique, ticket (PAN masqué, code d'autorisation, canal).
- **Espace commerçant** (`/merchant`) : liste paginée des transactions (`GET /payments`) filtrable par statut,
  jours UTC (fin incluse, envoyée au lendemain 00:00Z) et montants (saisis en MAD, envoyés en centimes) ; les
  filtres sont dans l'URL (`?status=&from=&to=&min=&max=&page=&size=`, montants en centimes). Détail
  (`/merchant/payments/:transactionId`) : historique des statuts, remboursements, capture et annulation si
  AUTORISEE (avec confirmation), remboursement total ou partiel si CAPTUREE, plafonné au restant remboursable
  (capturé − remboursé) ; `refundId` = `Idempotency-Key`, généré à l'ouverture du formulaire et conservé après un
  échec (un nouvel essai ne crédite qu'une fois). Relevé du jour (`/merchant/statement`) : totaux par statut,
  remboursé, net, et export CSV produit par l'acquéreur (`Accept: text/csv`).

## Application `cardholder-app` (équipe C)
```bash
npx ng serve cardholder-app  # http://localhost:8100, /api relayé vers http://localhost:8080 (proxy.conf.json)
```
Ionic 8 (composants standalone de `@ionic/angular/standalone`, style `md` partout) + Capacitor 6 : **une seule
base de code** servie en web (image Nginx, `--build-arg APP=cardholder-app`) et packagée en Android (L22,
`capacitor.config.ts` à la racine, projet natif `projects/cardholder-app/android`). Seuls `core/runtime.ts` et
`core/native-shell.ts` dépendent de la plateforme :
- API : même origine sur le web ; URL de la gateway sur Android (`NATIVE_GATEWAY_URL`, émulateur : `10.0.2.2`).
- Refresh token : stockage sécurisé du téléphone (`capacitor-secure-storage-plugin` : Android Keystore, iOS
  Keychain) sur Android ; **mémoire** sur le web (l'implémentation web du plugin écrit dans `localStorage` : jamais
  pour un jeton). L'access token reste en mémoire partout (`AuthSession` de la lib).
- Réseau : plugin `@capacitor/network` (bannière « hors ligne ») ; aucune opération mise en file pour plus tard.
- Android : barre d'état aux couleurs de l'app (`@capacitor/status-bar`), écran de démarrage masqué une fois
  Angular affiché (`@capacitor/splash-screen`).

### APK de démo (Android)
```bash
npm run android:apk   # = scripts/build-android.sh : ng build → npx cap sync android → gradlew assembleDebug
                      # → dist/cartati-porteur-debug.apk (signé avec la clé de debug)
adb install -r dist/cartati-porteur-debug.apk   # émulateur Android démarré, stack Compose lancée sur l'hôte
```
Prérequis : JDK 17+ (21 testé, d'où Gradle 8.7 dans le wrapper : 8.2 ne tourne pas sur Java 21), SDK Android
(plateforme 34, build-tools 34.0.0) dans `ANDROID_HOME`, défaut `%LOCALAPPDATA%\Android\Sdk`. La CI produit le
même APK en artefact sur chaque push. Réseau de démo : la WebView sert l'app sur `http://localhost` (origine
acceptée par le CORS de la gateway, pas de contenu mixte) et appelle la gateway sur `http://10.0.2.2:8080` (l'hôte
vu de l'émulateur) ; le trafic en clair n'est permis que vers ces deux hôtes (`res/xml/network_security_config.xml`).
Sauvegarde Android désactivée (`allowBackup=false`, règles d'extraction vides). Sur un vrai téléphone : remplacer
`NATIVE_GATEWAY_URL` (`core/runtime.ts`) par l'adresse de la machine sur le réseau local, ou une gateway en HTTPS.

Écrans (rôle CLIENT, `roleGuard` de la lib ; l'émetteur vérifie de toute façon que la carte ou le compte
appartient au porteur du JWT) :
- `/login`, `/change-password` (mot de passe provisoire), `/forbidden` ; blocage après 5 échecs : message
  `ACCOUNT_BLOCKED` de user-service.
- Onglets `/tabs/home` · `/tabs/operations` · `/tabs/wallet` · `/tabs/inbox` (chaque onglet garde sa pile d'écrans).
- **Accueil** : comptes (solde disponible, provisions en cours, plafond KYC d'une prépayée) et cartes (PAN
  masqué, statut), relus à chaque affichage et en tirant vers le bas.
- **Opérations** : une ligne par `transactionId` (statut, commerçant, montant, code de refus), défilement infini
  (pages de 20, doublons ignorés si un paiement décale les pages), choix du compte s'il y en a plusieurs.
- **Carte** (`/tabs/home/cards/:id`) : blocage temporaire et déblocage, opposition perte/vol (définitive :
  plus de déblocage proposé), plafonds jour/mois saisis en dirhams (centimes sans float ; journalier ≤ mensuel
  vérifié par l'app, maximums de la banque par l'émetteur : `PLAFONDS_INVALIDES`), PAN complet après
  ré-authentification (mot de passe → nouvelle session, JWT de moins de 120 s exigé par l'émetteur), affiché
  30 s puis effacé. Hors ligne : boutons désactivés.
- **Carte virtuelle** (`/tabs/home/virtual-cards/new`) : compte courant de financement, montant maximum cumulé
  (≤ 5 000 MAD, vérifié par l'émetteur), usage unique ou durée (30 min à 24 h), commerçant unique facultatif.
  PAN et CVV affichés **une seule fois** (réponse `no-store`), effacés dès « J'ai noté » ou en quittant l'écran ;
  création non idempotente : un envoi à la fois, pas de nouvel essai automatique. Détail : usage, montant max,
  compte à rebours de validité (statut « Expirée » une fois échue), révocation ; ni opposition ni plafonds.
- **Prépayée** (émise par un agent) : solde, provisions, niveau KYC et plafond de solde, recharge depuis un compte
  courant (`topupId` généré à l'ouverture, gardé après un échec, renouvelé après un succès : jamais deux
  recharges), plafond KYC et solde source vérifiés avant l'envoi ; clôture avec virement du solde sur le compte
  courant choisi.
- **Portefeuille** (`/tabs/wallet`) : cartes de ce téléphone (tokens du token-service, PAN masqué seulement ;
  `deviceId` généré une fois et gardé dans le stockage local), ajout d'une carte active (provisioning par
  l'émetteur : le PAN ne vient jamais sur le téléphone), retrait (token suspendu). Paiement : montant saisi →
  cryptogramme à usage unique lié au montant (ATC incrémenté) → **QR** (`angularx-qrcode`, canvas) contenant la
  réponse `Cryptogram` `{token, cryptogram, atc, amount, issuedAt, expiresAt}`, compte à rebours de 60 s mesuré
  depuis la réception (insensible à l'horloge du téléphone), QR effacé à l'expiration ; contenu copiable (secours
  de démo : collé dans le terminal).
- **SMS** : boîte simulée de l'émetteur relue toutes les 5 s tant que l'onglet est affiché (`exhaustMap`, sans
  retry), code OTP mis en avant, grisé après 5 min. L'OTP n'est jamais journalisé ni conservé par l'app.

## Application `switch-console` (équipe B)
```bash
npx ng serve switch-console  # http://localhost:4300, /api relayé vers http://localhost:8080 (proxy.conf.json)
docker run -p 4300:8080 -e GATEWAY_URL=http://host.docker.internal:8080 -e JAEGER_URL=http://localhost:16686 cartati/switch-console
```
Réservée aux rôles **ADMIN** et **RESILIENCE_TESTER** (garde `roleGuard`, contrôle réel par la gateway et le switch) ;
l'origine `http://localhost:4300` est dans `CORS_ALLOWED_ORIGINS` de la gateway (socle, CFL-64).
- **Journal** (`/journal`) : `GET /api/switch/transactions`, filtres dans l'URL (`tx`, `status`, `issuer`, `merchant`,
  `from`/`to` en jours UTC, fin envoyée au lendemain 00:00Z), PAN masqué, code de refus ou motif d'attente, latence
  de l'émetteur, état du reversal, lien **Jaeger** (`<JAEGER_URL>/search?service=switch-service&tags={"transactionId":…}` :
  aucun traceId n'est stocké, chaque span porte le tag `transactionId`). `JAEGER_URL` est lue au démarrage de l'image
  (`/console-config.json`, script `nginx/41-console-config.sh`, http(s) seulement).
- **Circuits** (`/circuits`) : état Resilience4j par émetteur (taux d'échec et d'appels lents, refus circuit ouvert,
  bulkhead, panne injectée), relu toutes les 3 s (`exhaustMap`).
- **Mode panne** (`/faults`) : le RESILIENCE_TESTER (testeur de résilience) choisit l'émetteur (ou `ALL`) et la panne (`SLOW_BANK` avec délai obligatoire,
  `BANK_DOWN`, `LOST_RESPONSE`, `DUPLICATE_MESSAGE`, `NONE`), une durée facultative, et lève toutes les pannes
  (confirmation en deux clics) ; l'ADMIN voit les pannes actives en lecture seule. Effet attendu affiché sous le choix.
- **Compensation** (`/clearing`) : fichiers (journée, émetteur), production manuelle (jamais rejouée
  automatiquement), téléchargement du CSV (Blob, BOM UTF-8), et pour l'ADMIN « Réconcilier » (idempotent par fichier).
- **Réconciliations** (`/reconciliations`, ADMIN : `issuer.yaml` les réserve à AGENT et ADMIN) : liste de l'émetteur,
  détail avec totaux fichier / émetteur et écarts par type (`MANQUANT_CHEZ_EMETTEUR`, `MANQUANT_DANS_FICHIER`,
  `MONTANT_DIFFERENT`).

## Tests Playwright (`e2e/`)
```bash
E2E_ADMIN_PASSWORD=<mot de passe admin de la stack> npm run e2e   # lance ng serve acquirer-web si besoin
E2E_BASE_URL=http://localhost:4200 E2E_ADMIN_PASSWORD=... npm run e2e   # contre l'image Nginx déjà lancée
E2E_ADMIN_PASSWORD=... npm run e2e -- --project cardholder              # app porteur seule (Pixel 7, port 8100)
E2E_CONSOLE_URL=http://localhost:4300 E2E_ADMIN_PASSWORD=... npm run e2e -- --project console  # console du switch
```
Sans `E2E_BASE_URL`, `E2E_CARDHOLDER_URL` ou `E2E_CONSOLE_URL`, Playwright lance le `ng serve` correspondant ;
sur une machine chargée, préférer les images Nginx (trois `ng serve` et la stack saturent la machine de dev).
`switch-console.spec.ts` (projet `console`) : commerçant refusé ; le testeur de résilience injecte `BANK_DOWN` (SLOW_BANK sans
délai refusé par le formulaire), un paiement est refusé `BANQUE_INDISPONIBLE` sans débit, la panne apparaît sur le
circuit, le journal retrouve la transaction par son id (PAN masqué, lien Jaeger sur le tag), puis toutes les pannes
sont levées ; l'administrateur (lecture seule des pannes) produit le fichier de la journée, télécharge le CSV
(`H;<fileId>;BANK_C;…`, aucun PAN complet) et ouvre la réconciliation de l'émetteur.

**Parcours complet** (`journey.spec.ts`, projet `journey`, critère du lot L23) : les trois fronts dans des contextes
séparés. Sans panne : achat de 90,00 MAD à la boutique → OTP lu dans la boîte SMS de l'app porteur (Pixel 7) et
recopié → accepté, débité une fois → opération « Autorisée » dans l'app (PAN masqué) → capture puis remboursement
de 30,00 MAD dans l'espace commerçant → console (ADMIN) : transaction au journal, fichier de compensation produit
(lignes `D;CAPTURE` 9000 et `D;REFUND` 3000, aucun PAN complet), réconciliation de l'émetteur terminée sans écart
sur la transaction. Avec panne : le testeur de résilience injecte `LOST_RESPONSE` depuis la console → la boutique reste « en
attente » (jamais « accepté »), le journal montre `EN_ATTENTE` / `ISSUER_TIMEOUT` → panne levée → le reversal
annule le paiement (« Paiement annulé »), solde intact, journal « Annulée » et « Reversal acquitté ».
```bash
E2E_BASE_URL=http://localhost:4200 E2E_CARDHOLDER_URL=http://localhost:8100 E2E_CONSOLE_URL=http://localhost:4300 \
  E2E_ADMIN_PASSWORD=... npm run e2e -- --project journey
```
Les gestes de la console sont dans `e2e/support/console-ui.ts` : un délai dépassé n'étant jamais rejoué par le
front (budget de 2 s des lectures de la console), la recherche ou la pose de panne est relancée comme le ferait
l'opérateur ; « Réconcilier » attend la fin de chaque demande (409 `RECONCILIATION_EN_COURS` si l'annonce Kafka
est en cours de traitement). Le parcours ouvre l'app porteur **après** le chargement de la boutique et ferme chaque
front dès qu'il ne sert plus (voir la dette du lot L23 dans `PROGRESS.md`).
Les données (commerçant, porteur, compte, cartes) sont créées par l'API de la stack (`e2e/support/stack-api.ts`).
`acquirer-shop.spec.ts` : paiement accepté après OTP avec double clic (une requête, un débit), refus carte
bloquée, saisie invalide, reprise après rechargement. `acquirer-terminal.spec.ts` : connexion exigée, carte
au terminal (double appui = une requête, un débit), QR du portefeuille collé accepté puis refusé s'il est rejoué. `acquirer-merchant.spec.ts` : filtres (URL), annulation (provision libérée),
capture puis remboursement partiel plafonné, relevé et CSV. Aucune violation de CSP tolérée. Un seul worker :
les scénarios partagent la stack. Le front doit être
servi sur une origine autorisée par la gateway (`CORS_ALLOWED_ORIGINS`, 4200 pour le front A, 8100 pour l'app porteur, 4300 pour la console).
`cardholder-app.spec.ts` (projet `cardholder`, Pixel 7) : connexion refusée ; consulter ses cartes, bloquer
(paiement POS alors refusé `CARTE_BLOQUEE`), débloquer, opposition pour perte ; plafonds (saisie refusée,
enregistrés, maximum de la banque) et PAN complet après ré-authentification ; SMS d'OTP d'un paiement en ligne
dans la boîte et paiement « En attente » dans les opérations. Ionic garde les écrans précédents dans le DOM :
viser l'écran affiché (`.ion-page:not(.ion-page-hidden)`). `cardholder-virtual-prepaid.spec.ts` : virtuelle à usage
unique créée dans l'app, payée au terminal par l'API (accordée puis refusée : « Utilisée »), révoquée ; prépayée
(plafond KYC refusé avant l'envoi, recharge, clôture avec remboursement). `cardholder-wallet.spec.ts` (critère du
lot L22) : carte ajoutée au portefeuille, QR généré pour 87,50 MAD, **image du QR décodée** (pixels du canvas →
ZXing), présentée au terminal du front A (second navigateur) : acceptée et débitée une fois, puis refusée si
rejouée ; QR expiré après 60 s (`page.clock`), retrait du portefeuille. Un paiement WALLET jetable préchauffe
d'abord le chemin switch → token-service (budget de 1 s dépassé à froid).

## CI et image
- `.github/workflows/ci.yml` : lint, Jest (couverture), `scripts/check-no-float.sh` (refuse `parseFloat`,
  `toFixed`, `* 100`… hors tests et code généré), clients régénérés depuis les contrats épinglés et comparés
  au code versionné, build de la lib puis de chaque application (`scripts/apps.sh`), image GHCR par application
  sur push (`ghcr.io/<owner>/cartati-<app>:<sha>` et `develop`/`latest`).
- Image : `docker build --build-arg APP=<application> -t cartati/<application> .` (node 20 → `nginx:1.27-alpine`,
  non root, port 8080). `docker run -p 4200:8080 -e GATEWAY_URL=http://host.docker.internal:8080 cartati/<application>`.
  Nginx sert le SPA (repli sur `index.html`, `index.html` jamais en cache, fichiers hashés en cache 1 an) et relaie
  `/api/` vers `GATEWAY_URL` (lecture 16 s : budget Front→A de 15 s). En-têtes : CSP stricte (aucun script inline ni
  externe, `connect-src 'self'`, `frame-ancestors 'none'`), `nosniff`, `Referrer-Policy: no-referrer`,
  `Permissions-Policy` (caméra autorisée pour le scan QR).
__
