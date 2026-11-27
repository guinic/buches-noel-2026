# Commande de bûches 2026 — Plan d'implémentation

> **Pour les agents :** exécuter tâche par tâche (superpowers:executing-plans). Cases `- [ ]` pour le suivi.

**Objectif :** une page de commande statique (GitHub Pages) qui lit le stock et enregistre les commandes dans un Google Sheet privé via Apps Script.

**Architecture :** HTML/CSS/JS sans build (modules ES). Un script Apps Script lié au Sheet expose `doGet` (état public : prix, stock restant, ouverture) et `doPost` (commande). La logique pure du script et du panier est testée sous Node (`node --test`). Si `scriptUrl` est vide, la page utilise un faux serveur (`js/mock.js`) au même contrat.

**Tech :** HTML, CSS, JS (ES2022, modules), Google Apps Script (V8), Node 24 `node:test`, Python PIL pour les images.

**Spec :** `docs/2026-11-27-commande-buches-design.md`

## Contraintes globales

- Ids produits : `passion-4`, `passion-8`, `intense-4`, `intense-8`, `douceur-4`, `douceur-8`.
- Stock par défaut : 10 (4 pers.), 30 (8 pers.). Prix provisoires : 25 € (4 pers.), 45 € (8 pers.).
- Clôture : 12/12/2026 23:59 Europe/Brussels. Seuil autre date/lieu : 4 bûches (tous formats). Plage : 2026-12-19 → 2026-12-31.
- Statuts : `Confirmée`, `À confirmer`, `Annulée`. Paiement : `retrait` | `virement`. Retrait : `standard` | `autre`.
- Aucune donnée client, IBAN ou secret dans le dépôt. `doGet`/`doPost` ne renvoient jamais d'autres commandes.
- Textes en français, vouvoiement.

## Contrat HTTP (partagé par `Code.gs` et `js/mock.js`)

`GET ?action=etat` →
`{ ok, ouvert, cloture: ISO, seuilAutre, datesAutre:{min,max}, produits:{ id:{prix, restant} } }`

`POST` (corps JSON en `text/plain`) :
`{ nom, telephone, email, remarque, quantites:{id:n}, retrait, dateSouhaitee, lieuSouhaite, precisions, paiement, site }` (`site` = piège à robots)

Succès : `{ ok:true, numero:"B-012", lignes:[{id,buche,format,quantite,prix,sousTotal}], totalBuches, total, statut, retrait, dateSouhaitee, lieuSouhaite, paiement, virement:{iban,beneficiaire,communication}|null }`
Échec : `{ ok:false, code:"FERME"|"STOCK"|"INVALIDE"|"ERREUR", message, champs?:{champ:msg}, restant?:{id:n} }`

## Points de vigilance (Review Focus)

1. Deux commandes simultanées sur le dernier article → la seconde reçoit `STOCK`, rien n'est écrit. Test : `verifierStock` refuse quand quantité > restant.
2. Client qui passe à « autre » puis redescend sous 4 → l'envoi part en `standard`, sans date/lieu. Test panier : `retraitEffectif`.
3. Quantités falsifiées (négatives, décimales, id inconnu, chaîne) → `INVALIDE`. Test `validerCommande`.
4. Texte commençant par `=` → stocké avec apostrophe. Test `neutraliser`.
5. Réseau coupé à l'envoi → message d'échec + bouton réessayer, jamais d'écran de succès. Vérifié dans le navigateur avec le faux serveur (`?demo=reseau`).

---

### Tâche 1 : Images

**Fichiers :** créer `images/{passion,intense,douceur}-{photo,coupe}.jpg`

- [ ] Recadrer chaque visuel 1280×720 : coupe = boîte `(69,70,604,650)`, photo = `(676,70,1211,650)`. JPEG qualité 85, progressif.
- [ ] Vérifier visuellement les 6 fichiers (aucun bord blanc ou brun).

### Tâche 2 : Logique du script (pure) + tests

**Fichiers :** créer `apps-script/Code.gs`, `tests/charger-gs.mjs`, `tests/code-gs.test.mjs`

**Interfaces produites (globales dans `Code.gs`) :**
- `PRODUITS` : tableau `{id, buche, format}` dans l'ordre des colonnes.
- `neutraliser(texte: string): string`
- `formaterNumero(n: number): string` → `"B-001"`
- `calculerRestant(stock: {id:n}, lignes: any[][]): {id:n}` — `lignes` = valeurs des colonnes F→K + statut (index 6). Ignore `Annulée`, traite vide comme 0.
- `validerCommande(data, params, maintenant: Date): {ok:true, commande} | {ok:false, code, message, champs?}` — `params` = `{prix, stock, cloture: Date, seuilAutre, dateMin, dateMax}` ; `commande` normalisée = `{nom, telephone, email, remarque, quantites, totalBuches, total, retrait, dateSouhaitee, lieuSouhaite, precisions, paiement, statut, lignes}`.
- `verifierStock(quantites, restant): string[]` — ids en dépassement.
- `ligneTableur(commande, numero, date: Date): any[]` — 21 valeurs dans l'ordre des colonnes A→U, textes neutralisés, `Payé` = false.

- [ ] Écrire les tests (`node --test tests/`) :
  - `neutraliser('=SOMME(A1)')` → `"'=SOMME(A1)"` ; `'Jean'` inchangé ; `'+32 470'` → `"'+32 470"`.
  - `formaterNumero(7)` → `'B-007'`, `formaterNumero(1234)` → `'B-1234'`.
  - `calculerRestant` : stock 10, lignes `[[2,0,0,0,0,0,'Confirmée'],[3,0,0,0,0,0,'Annulée'],['',0,0,0,0,0,'']]` → `passion-4` = 8.
  - `validerCommande` : commande valide → `ok`, total = Σ prix×qté recalculé (ignore tout total envoyé) ; `maintenant` > clôture → `FERME` ; 0 bûche → `INVALIDE` ; qté `-1`, `1.5`, `"abc"` ou id inconnu → `INVALIDE` ; e-mail `"x@"` → champ `email` ; téléphone `"12345"` → champ `telephone` ; `retrait:'autre'` avec 3 bûches → `INVALIDE` ; `autre` avec 4 bûches sans date → champ `dateSouhaitee` ; date `2026-12-18` → champ `dateSouhaitee` ; `autre` valide → statut `À confirmer` ; standard → `Confirmée` et date/lieu vides ; paiement absent → champ `paiement`.
  - `verifierStock({passion-4:3},{passion-4:2})` → `['passion-4']`.
  - `ligneTableur` : 21 colonnes, `ligne[1]==='B-012'`, `ligne[19]===false`.
- [ ] Les lancer : échec attendu (fonctions absentes).
- [ ] Implémenter les fonctions pures dans `Code.gs`. Le chargeur `tests/charger-gs.mjs` exécute `Code.gs` dans un `vm.Context` et renvoie le contexte.
- [ ] Relancer : tout passe.

### Tâche 3 : Couche Google du script

**Fichiers :** compléter `apps-script/Code.gs`

- [ ] `onOpen()` : menu « Bûches » → « Initialiser le tableur » (`initialiser`).
- [ ] `initialiser()` : fuseau `Europe/Brussels` ; crée seulement les onglets manquants `Commandes` (en-têtes, ligne figée, validation Statut, cases Payé, formats), `Paramètres` (clé / valeur / description, valeurs par défaut des contraintes globales, IBAN `À compléter`), `Totaux` (formules `SUMIFS(..., Commandes!S:S, "<>Annulée")`, `VLOOKUP` vers Paramètres, total par goût et général).
- [ ] `lireParametres_()` → objet `params` (convertit les dates en `yyyy-MM-dd` pour `dateMin/dateMax`) + `nomPatisserie, iban, beneficiaire, notifier`.
- [ ] `doGet(e)` → contrat `etat`. `doPost(e)` : piège → `{ok:true, numero:'B-000'}` sans écrire ; `validerCommande` ; `LockService.getScriptLock().waitLock(15000)` ; `calculerRestant` sur `Commandes` ; `verifierStock` → `STOCK` + `restant` ; numéro via `PropertiesService` (`dernierNumero`, initialisé au max existant) ; `appendRow(ligneTableur(...))` ; libère le verrou ; puis e-mails dans un `try/catch` (client + notification si `notifier`). Toute exception → `ERREUR`.
- [ ] `emailClientHtml(commande, numero, params): string` — récapitulatif, retrait, paiement (IBAN si virement ; mention « attendre confirmation » si `À confirmer`).
- [ ] `node --check` passe sur une copie `.js` du fichier ; tests de la tâche 2 toujours verts.

### Tâche 4 : Panier (pur) + tests

**Fichiers :** créer `js/panier.js`, `tests/panier.test.mjs`

**Interfaces produites :**
- `totaux(quantites, prix): {totalBuches, total}`
- `peutChoisirAutre(totalBuches, seuil): boolean`
- `retraitEffectif(choix, totalBuches, seuil): 'standard'|'autre'`
- `bornerQuantite(q, restant): number` (entier entre 0 et restant)
- `formatEuro(n): string` → `"45,00 €"` (fr-BE)

- [ ] Tests : `totaux({passion-4:2, intense-8:1},{passion-4:25,intense-8:45})` → `{4, 95}` ; `retraitEffectif('autre',3,4)` → `'standard'` ; `retraitEffectif('autre',4,4)` → `'autre'` ; `bornerQuantite(5,3)` → 3, `bornerQuantite(-1,3)` → 0 ; `formatEuro(95)` contient `95,00`.
- [ ] Échec, implémentation, succès.

### Tâche 5 : Page de commande

**Fichiers :** créer `index.html`, `css/style.css`, `js/config.js`, `js/api.js`, `js/mock.js`, `js/app.js`, `.claude/launch.json`

**Interfaces :**
- `config.js` exporte `CONFIG = {scriptUrl, contact:{telephone,email}, retraitStandard, buches:[{cle, nom, description, allergenes, photo, coupe, formats:[{id, libelle}]}]}`.
- `api.js` exporte `chargerEtat(): Promise<Etat>` et `envoyerCommande(data): Promise<Reponse>` ; délègue à `mock.js` si `scriptUrl` vide.
- `mock.js` : mêmes fonctions, stock en mémoire ; `?demo=epuise` (passion-4 à 0, intense-8 à 2), `?demo=stock` (l'envoi répond `STOCK`), `?demo=reseau` (l'envoi rejette), `?demo=ferme`.

- [ ] Charger le skill frontend-design ; construire la page selon la section 6 de la spec (crème / chocolat / brun `#794436` / or, serif + sans, mobile d'abord, récap collant).
- [ ] États : chargement, indisponible (contact), fermé, épuisé, « Plus que N », erreurs par champ, envoi, succès, échec avec réessayer.
- [ ] Vérifier dans le navigateur (serveur `python -m http.server`) : chaque scénario `?demo=`, seuil des 4 bûches, mobile 375 px, console sans erreur.

### Tâche 6 : Guide d'installation

**Fichiers :** créer `docs/guide-installation.md`, `README.md`

- [ ] Étapes : créer le Sheet, coller `Code.gs`, initialiser, remplir Paramètres, déployer (exécuter en tant que moi / accès tout le monde), autoriser, coller l'URL dans `js/config.js`, publier sur GitHub Pages, commande test, mise à jour du script (nouvelle version du déploiement).
