# Commande de bûches de Noël 2026 — Conception

*Rédigé le 27 novembre 2026. Les points marqués **(choix de Claude)** n'ont pas été
décidés explicitement et peuvent être corrigés.*

## 1. Intention

Remplacer le formulaire Google « Commande Bûches 2026 » par une page de commande
plus belle et plus riche. Google Forms ne permet ni une vraie mise en page, ni un
stock limité, ni un calcul de total, ni des questions qui n'apparaissent que sous
condition. Les commandes doivent arriver dans un tableur **privé** : nom et
coordonnées du client, détail commandé, nombre total de bûches et montant total,
plus le total par type de bûche.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs**
- Une page sobre et professionnelle, dans l'esprit d'une pâtisserie, avec les photos
  des bûches.
- Le total (bûches et €) calculé en direct pendant que le client choisit.
- Un stock total partagé entre tous les clients, qu'on ne peut jamais dépasser.
- Chaque commande écrite dans un Google Sheet, avec des totaux par type de bûche.
- Un e-mail de confirmation au client.

**Non-objectifs**
- Aucun paiement en ligne.
- Pas de compte client, pas de modification de commande par le client.
- Pas de frais de livraison calculés.

**Anti-objectifs** (ce qui serait un échec même si « ça marche »)
- Des données clients visibles depuis l'extérieur, que ce soit sur GitHub, dans le
  code de la page ou dans une réponse du script.
- Plus de bûches vendues que le stock.
- Un client qui croit avoir commandé alors que rien n'a été enregistré.

## 3. Contraintes

- Le site est hébergé sur **GitHub Pages**. Avec le compte gratuit, le dépôt est
  **public**, donc le dépôt ne doit contenir aucune donnée privée.
- Le compte GitHub `guinic` est déjà connecté sur la machine (`gh`).
- Les données restent dans le Google Drive du pâtissier.
- Les commandes sont ouvertes jusqu'au **samedi 12 décembre 2026 à 23h59** (heure
  de Bruxelles).
- Le retrait standard a lieu le **jeudi 24 décembre 2026**, en journée, à
  **Liège (Belle-Île)**. Les bûches se conservent 2 jours au frigo.

## 4. Approches envisagées

| Approche | Pour | Contre | Retenue ? |
|---|---|---|---|
| **GitHub Pages + script Google (Apps Script) lié au Sheet** | Gratuit. Les données restent dans le Drive. Vérification du stock en direct. E-mails envoyés depuis Gmail. | L'adresse du script est publique : de fausses commandes sont possibles, donc tout doit être contrôlé côté script. Le premier appel prend 1 à 2 s. | **Oui** |
| Service de formulaires (Formspree, Tally…) | Rien à programmer côté serveur | Pas de stock en direct, offre gratuite limitée | Non |
| Base de données (Supabase, Firebase) | Puissant | Plus lourd, et pas de tableur sans étape en plus | Non |
| Tout dans Apps Script (page servie par Google) | Un seul endroit à gérer | Bandeau Google, mise en page contrainte, pas sur GitHub | Non |

**Choix validé par l'utilisateur :** GitHub Pages + Apps Script.

## 5. Fonctionnement (décidé avec l'utilisateur)

### 5.1 Catalogue

Il y a 3 bûches, chacune en 2 formats, soit **6 produits** :

| id | Bûche | Format | Stock total |
|---|---|---|---|
| `passion-4` | Passion | 4 personnes | 10 |
| `passion-8` | Passion | 8 personnes | 30 |
| `intense-4` | Intense | 4 personnes | 10 |
| `intense-8` | Intense | 8 personnes | 30 |
| `douceur-4` | Douceur | 4 personnes | 10 |
| `douceur-8` | Douceur | 8 personnes | 30 |

Les textes sont repris du formulaire Google :

- **Passion** : « Une bûche exotique légère et fruitée composée d'une mousse légère à
  la vanille de Madagascar, d'un confit mangue, d'un crémeux passion, d'un biscuit
  moelleux coco, d'un croustillant coco. »
  Allergènes : lait (lactose), porc (gélatine), œufs, fruits à coque (coco).
- **Intense** : « Une bûche pour les plus gourmands composée d'un croustillant
  chocolat, d'un brownie chocolat, d'un crémeux vanille, d'un praliné noisette fleur
  de sel, d'une mousse au chocolat intense et d'un glaçage miroir chocolat. »
  Allergènes : lait (lactose), porc (gélatine), œufs, fruits à coque (noisette).
- **Douceur** : « Une bûche toute en douceur pour une fin de repas légère composée
  d'une mousse légère à la vanille, d'un crémeux caramel, d'un confit poire avec
  compote de poires fraîches, d'un biscuit moelleux vanille pécan et d'un
  croustillant pécan chocolat. »
  Allergènes : lait (lactose), porc (gélatine), fruits à coque (pécan), œufs.

Images : les 3 visuels du formulaire Google (1280×720). Chacun montre, sur fond
brun, un croquis en coupe à gauche et la photo à droite.

Les visuels sont découpés en deux fichiers par bûche : la photo et le croquis. Ils
sont affichés **côte à côte** dans un cadre brun, légendés « La bûche » et « La
coupe ». C'est une demande de l'utilisateur du 27/11 : le bouton de bascule initial
était trop peu visible.

### 5.2 Stock

- Le stock **restant** d'un produit = stock total − somme des quantités de ce
  produit dans les commandes dont le statut n'est pas « Annulée ».
- Le calcul se fait à partir des lignes du tableur. Si on supprime une ligne ou
  qu'on passe une commande en « Annulée », le stock se libère tout seul
  **(choix de Claude)**.
- À l'ouverture, la page demande le stock restant au script. Le sélecteur de
  quantité ne peut pas dépasser ce stock.
- Un produit à 0 affiche « Épuisé » et ne peut plus être ajouté. Quand il en reste
  3 ou moins, la page affiche « Plus que N » **(choix de Claude)**.
- À l'envoi, le script recompte sous verrou (`LockService`). Si le stock ne suffit
  plus, rien n'est enregistré et la page montre un message clair avec le nouveau
  stock. Les quantités du client sont alors ramenées au maximum possible.

### 5.3 Panier et total

- Chaque produit a un sélecteur − / quantité / +, entre 0 et le stock restant.
- Un récapitulatif reste visible : sur ordinateur dans une colonne à droite, sur
  mobile dans une barre en bas. Il montre le nombre total de bûches et le montant
  total.
- Il faut au moins 1 bûche pour envoyer.
- Les prix viennent du tableur (voir 5.8). **Le script recalcule toujours le total
  lui-même** et ne se fie jamais au montant envoyé par la page.

### 5.4 Retrait / livraison

- Le seuil compte **toutes les bûches, tous formats et goûts confondus**
  **(choix de Claude)**.
- Si le total fait **moins de 4 bûches** : la page affiche seulement « Retrait le
  jeudi 24 décembre, en journée, à Liège (Belle-Île) ».
- Si le total fait **4 bûches ou plus** : un choix apparaît :
  - (•) Le jeudi 24 décembre à Liège (Belle-Île). C'est le choix par défaut.
  - ( ) Autre date ou autre lieu (sur demande). Il ouvre les champs :
    - **Date souhaitée** : obligatoire, entre le **19 et le 31 décembre 2026**
      **(choix de Claude, non contesté)** ;
    - **Lieu / adresse** : obligatoire ;
    - **Précisions** : facultatif.
- Si le client redescend sous 4 bûches après avoir choisi « Autre », le choix
  revient au 24/12 et les champs se masquent.
- Une demande « Autre » est enregistrée avec le statut **« À confirmer »**. Le
  pâtissier recontacte le client. La page et l'e-mail le disent : « Nous vous
  recontacterons pour confirmer la date et le lieu. »
- Une commande standard est enregistrée avec le statut **« Confirmée »**.

### 5.5 Paiement

Le client choisit l'un des deux (obligatoire) :
- **Au retrait** : la confirmation affiche « À régler au retrait ».
- **Virement à l'avance** : la confirmation et l'e-mail affichent l'IBAN, le
  bénéficiaire, le montant et la communication `Bûches B-012`.
  Si la commande est « À confirmer », on ajoute : « Merci d'attendre notre
  confirmation de date et de lieu avant d'effectuer le virement »
  **(choix de Claude)**.

### 5.6 Coordonnées

| Champ | Obligatoire | Contrôle |
|---|---|---|
| Nom et prénom | oui | 2 caractères minimum |
| Téléphone | oui | au moins 9 chiffres ; espaces, `+`, `/`, `.` acceptés |
| E-mail | oui | format e-mail |
| Remarque (allergie, message…) | non | 500 caractères maximum |

Un champ caché « piège à robots » s'ajoute : s'il est rempli, le script répond
« OK » sans rien enregistrer.

### 5.7 Envoi et confirmation

1. Le client clique sur « Envoyer ma commande ». Le bouton se désactive et affiche
   « Envoi… ».
2. Le script vérifie, dans l'ordre : piège à robots, commandes ouvertes, champs
   valides, stock (sous verrou), puis écrit la ligne. Il donne ensuite un numéro
   `B-001`, `B-002`… à partir d'un compteur qui ne recule jamais, même si on
   supprime des lignes.
3. Le script répond `{ ok: true, numero, total, statut, iban… }`, ou
   `{ ok: false, code, message, restant }`. Les codes possibles sont `FERME`,
   `STOCK`, `INVALIDE` et `ERREUR`.
4. En cas de succès, la page remplace le formulaire par un écran de confirmation :
   numéro, récapitulatif, retrait, paiement.
5. Le script envoie au client un e-mail HTML avec le même récapitulatif. Il part
   depuis le Gmail du pâtissier, avec la réponse redirigée vers ce même compte. Un
   e-mail court « Nouvelle commande B-012 » part aussi vers le pâtissier, si
   l'option est activée dans les paramètres **(choix de Claude)**.
6. Si l'e-mail échoue, la commande reste enregistrée (l'e-mail est envoyé après
   l'écriture).
7. En cas d'erreur réseau, la page affiche « La commande n'a pas pu être envoyée »
   et un bouton pour réessayer. Elle ne prétend jamais que la commande est passée.

### 5.8 Le tableur (Google Sheet, privé)

Un menu **« Bûches » → « Initialiser le tableur »**, ajouté par le script, crée les
3 onglets ci-dessous. Il ne crée que les onglets manquants : relancer ne
supprime jamais de commandes. Il règle aussi le fuseau du tableur sur
`Europe/Brussels` **(choix de Claude)**.

**Onglet `Commandes`** : une ligne par commande, dans cet ordre :
Date · N° · Nom · Téléphone · E-mail · Passion 4p · Passion 8p · Intense 4p ·
Intense 8p · Douceur 4p · Douceur 8p · Total bûches · Total € · Retrait · Date
souhaitée · Lieu souhaité · Précisions · Paiement · Statut · Payé · Remarque.
- `Statut` : liste déroulante (Confirmée / À confirmer / Annulée).
- `Payé` : case à cocher.
- Ligne d'en-tête figée, mise en forme lisible.

**Onglet `Totaux`** : formules qui se mettent à jour toutes seules. Pour chaque
produit : prix, stock total, commandé (hors annulées), restant, montant. Plus une
ligne de total général, et un total par goût (4p + 8p).

**Onglet `Paramètres`** : des valeurs que le pâtissier modifie directement, sans
toucher au code. Le script les relit à chaque requête.
- le prix de chacun des 6 produits ;
- le stock total de chacun des 6 produits ;
- la date et l'heure de clôture (12/12/2026 23:59) ;
- le seuil « autre date / lieu » (4) ;
- la plage de dates possibles (19/12 → 31/12) ;
- le nom de la pâtisserie, utilisé dans l'e-mail ;
- l'IBAN et le bénéficiaire ;
- la notification au pâtissier : oui / non.

Le contact affiché en cas de problème (téléphone ou e-mail public) vit dans
`config.js` et non dans le tableur. Il doit rester visible même si le script ne
répond pas **(choix de Claude)**.

### 5.9 Clôture

Après la date de clôture, la réponse du script contient `ouvert: false`. La page
affiche alors « Les commandes sont clôturées » à la place des sélecteurs, mais
garde la présentation des bûches. Le script refuse aussi tout envoi tardif.

### 5.10 Confidentialité et sécurité

- Le Sheet n'est partagé avec personne.
- Le script est déployé en application web, « Exécuter en tant que : moi », avec
  l'accès « Tout le monde ». C'est nécessaire pour que la page publique puisse
  l'appeler.
- Le script **ne renvoie jamais** de données de commande. La lecture (`doGet`) ne
  donne que les prix, le stock restant et les paramètres publics. L'envoi
  (`doPost`) ne renvoie que le numéro et le récapitulatif de **cette** commande.
- Le dépôt GitHub ne contient aucune donnée client, aucun IBAN et aucun mot de
  passe. L'IBAN vit dans l'onglet Paramètres.
- Toutes les règles sont revérifiées côté script : quantités entières ≥ 0, produits
  connus, stock, seuil de 4, plage de dates, champs obligatoires, longueurs
  maximales.
- Une valeur de texte qui commence par `=`, `+`, `-` ou `@` reçoit une apostrophe
  devant, pour qu'un client ne puisse pas injecter une formule dans le tableur.
- Limite connue : quelqu'un de malveillant peut envoyer de fausses commandes
  valides. Le pâtissier les annule dans le tableur, ce qui libère le stock.

## 6. Apparence (choix de Claude, à affiner sur la première version)

Une ambiance sobre de pâtisserie haut de gamme : beaucoup d'air, typographie soignée,
photos mises en valeur, pas de décor de Noël chargé.

- Couleurs :
  - fond crème `#FAF6F0` ;
  - texte chocolat `#2B1D16` ;
  - accent brun repris des visuels `#7A4434` ;
  - détails dorés discrets `#B08D57`.
- Typographies : un serif élégant pour les titres et un sans-serif lisible pour le
  texte, via Google Fonts.
- Responsive, pensé d'abord pour le mobile : beaucoup de clients viendront d'un
  lien partagé sur téléphone.
- Accessible : vrais `<label>`, contrastes AA, navigation au clavier, messages
  d'erreur annoncés.

```
┌───────────────────────────────────────────────┐
│        Bûches de Noël 2026                    │
│   Retrait 24/12 · Belle-Île · jusqu'au 12/12  │
├──────────────────────────────┬────────────────┤
│ [photo]  Passion             │  Votre commande│
│          description…        │  2 × Passion 8p│
│          Allergènes…         │  1 × Intense 4p│
│  4 pers. 00 €   [-] 0 [+]    │  ───────────── │
│  8 pers. 00 €   [-] 2 [+]    │  3 bûches      │
│  [Voir la coupe]             │  00,00 €       │
│ [photo]  Intense …           │                │
│ [photo]  Douceur …           │                │
├──────────────────────────────┤                │
│ Vos coordonnées              │                │
│ Retrait / livraison          │                │
│ Paiement                     │                │
│ [ Envoyer ma commande ]      │                │
└──────────────────────────────┴────────────────┘
```

## 7. Structure des fichiers

```
Formulaire/                 → dépôt GitHub public, servi par GitHub Pages
  index.html
  css/style.css
  js/config.js              → URL du script, contact public, textes du catalogue (pas de prix)
  js/app.js                 → affichage, panier, validation, envoi
  js/mock-backend.js        → faux serveur pour l'aperçu local (si URL vide)
  images/                   → passion-photo.jpg, passion-coupe.jpg, …
  apps-script/Code.gs       → à coller dans l'éditeur Apps Script du Sheet
  docs/                     → cette conception + guide d'installation
  tests/                    → tests Node de la logique du script
```

- Le catalogue (textes, allergènes, images) vit dans `config.js`. Les **prix et le
  stock** viennent uniquement du tableur. Les ids des produits doivent correspondre
  des deux côtés.
- Si l'URL du script est vide, la page utilise le faux serveur, pour tester sans
  rien déployer.

## 8. Mise en ligne

1. Le pâtissier crée un Google Sheet vide, ouvre Extensions → Apps Script, colle
   `Code.gs`, lance « Initialiser le tableur » et remplit les Paramètres.
2. Il déploie en application web : exécuter en tant que moi, accès tout le monde.
   Il copie l'URL obtenue.
3. Claude colle l'URL dans `config.js`, crée le dépôt GitHub public
   `buches-noel-2026` et active GitHub Pages. Le site sera à l'adresse
   `https://guinic.github.io/buches-noel-2026/` **(choix de Claude)**.
   **Claude demande l'accord avant de publier.**
4. Un guide pas à pas avec captures textuelles se trouve dans
   `docs/guide-installation.md`.

## 9. Vérification

- Tests Node de la logique pure du script : validation, calcul du total, stock,
  seuil de 4, plage de dates, neutralisation des formules.
- Test de la page dans le navigateur avec le faux serveur :
  - ajout et retrait de bûches ;
  - le choix d'une autre date apparaît et disparaît autour de 4 bûches ;
  - un produit épuisé ;
  - une erreur de stock à l'envoi ;
  - l'écran de confirmation ;
  - l'affichage mobile.
- Après le déploiement réel : une commande test de bout en bout, puis sa
  suppression du tableur.

## 10. Laissé au constructeur

- Le découpage exact des images (repérage des deux cadres).
- Le choix précis des polices dans l'esprit décrit.
- Le texte exact de l'e-mail et des messages d'erreur, dans un ton chaleureux et
  professionnel, avec vouvoiement.

## 11. À fournir (valeurs provisoires en attendant)

- Les prix des 6 produits.
- L'IBAN et le nom du bénéficiaire.
- Le nom de la pâtisserie, s'il y en a un, pour l'en-tête et l'e-mail.
- Un contact (téléphone ou e-mail) à afficher en cas de problème.

## 12. Modification et annulation par le client (ajout du 27/11)

**Demande de l'utilisateur :** le client peut modifier ou annuler sa commande, via un lien
reçu par e-mail, **jusqu'à la date de clôture**. Cette date est lue dans l'onglet
Paramètres : si on la change, la limite change aussi.

**Approche retenue :** un lien secret par commande. Les alternatives écartées :
- un code à recopier sur la page : moins pratique pour le client ;
- une modification par simple réponse à l'e-mail : tout à la main pour le pâtissier.

**Le lien**
- À la création, le script tire une clé aléatoire de 64 caractères (`Utilities.getUuid()`
  ×2). Elle est stockée dans une colonne cachée `Jeton` du tableur.
- L'e-mail contient un bouton « Modifier ou annuler ma commande » qui pointe vers
  `<adresse du site>?modifier=<clé>`. Il précise « jusqu'au JJ/MM/AAAA à HH:MM ».
- L'adresse du site est un paramètre `adresse_site`, qui vaut par défaut
  `https://guinic.github.io/buches-noel-2026/`. Elle n'est jamais prise
  dans la requête : sinon, quelqu'un pourrait faire envoyer depuis le Gmail du
  pâtissier un lien vers un autre site.
- La clé seule donne accès à la commande. La page ne transmet pas son adresse aux
  autres sites (`<meta name="referrer" content="no-referrer">`).
- Les commandes passées avant cette évolution (sans clé) ne sont pas modifiables par
  lien.

**Côté page** (`?modifier=<clé>`)
- La page charge la commande : `GET ?action=commande&jeton=…`. La réponse contient
  aussi les prix, et le stock restant calculé **sans cette commande**.
- Elle affiche « Vous modifiez la commande B-012 ». Les quantités et tous les champs
  sont pré-remplis, et le bouton devient « Enregistrer les modifications ».
- Un bouton « Annuler ma commande » ouvre une confirmation dans la page (pas de
  fenêtre du navigateur) : « Oui, annuler la commande B-012 » / « Non, la garder ».
- Si la case Payé est cochée, la page prévient : « Cette commande est déjà réglée :
  nous reviendrons vers vous pour le remboursement ou le complément. »
- Cas particuliers :
  - clé inconnue → « Ce lien n'est pas valide » ;
  - commande annulée → « Cette commande a été annulée » ;
  - après la clôture → « Les modifications sont closes ».
  Chaque message propose un lien vers une nouvelle commande, et le contact s'il est
  renseigné.
- Après l'enregistrement, l'écran de confirmation indique « Vos modifications sont
  enregistrées » ou « Votre commande B-012 est annulée ».
- L'écran de confirmation d'une nouvelle commande ajoute : « Vous pourrez la modifier
  ou l'annuler jusqu'au … grâce au lien reçu par e-mail. »

**Côté script**
- `POST {action:'modifier', jeton, …champs}` :
  - mêmes contrôles qu'une commande, y compris la clôture → `FERME` ;
  - sous verrou : retrouver la ligne, refuser si elle est annulée, puis revérifier le
    stock **hors cette commande** ;
  - mettre la ligne à jour sur place, en gardant la date, le numéro et la case Payé ;
  - remplir la colonne « Modifiée le ».
- `POST {action:'annuler', jeton}` : même contrôle de clôture, puis le statut passe à
  « Annulée » et « Modifiée le » est rempli.
- **Statut après une modification :**
  - retrait standard → « Confirmée » ;
  - autre date ou lieu, **inchangés** par rapport à avant → le statut précédent est
    gardé ;
  - autre date ou lieu, **nouveaux ou modifiés** → « À confirmer ».
- **E-mails :** le client reçoit « Commande B-012 modifiée » (récapitulatif et lien) ou
  « Commande B-012 annulée ». Le pâtissier reçoit la notification correspondante, avec
  « déjà payée : à régulariser » si la case Payé est cochée.
- **Tableur :** deux colonnes s'ajoutent après U : V « Modifiée le » et W « Jeton »
  (cachée). Le script les crée tout seul sur un tableur existant.
- Le stock restant ignore toujours les lignes « Annulée ». Une annulation libère donc
  le stock immédiatement.

**Mise en place**
1. Recoller `Code.gs` dans Apps Script.
2. Déployer une **nouvelle version** du même déploiement : l'URL ne change pas.
3. Le test de bout en bout du lien n'est possible qu'une fois la page publiée,
   puisque le lien pointe vers GitHub Pages. Avant ça, tout est testé avec le faux
   serveur : `?modifier=demo`, `?modifier=payee`, `?modifier=annulee`,
   `?modifier=ferme` et `?modifier=inconnu`.

## 13. Ton personnel et e-mails pour Manon (ajout du 28/11)

**Demande de l'utilisateur :**
- Les bûches sont faites par **Manon Bodmer**, qui n'est pas pâtissière professionnelle, pour
  des proches. La page devient plus personnelle et passe au **tutoiement**.
- Une autre personne doit recevoir les e-mails et avoir accès au tableur.
- Il faut un moyen simple de remettre la numérotation à zéro.

**Ce qui change**
- **Titre et textes.** Le titre devient « Les bûches de Manon ». L'introduction dit que Manon
  prépare trois bûches maison. Tous les textes passent au tutoiement : page, messages
  d'erreur du script et e-mails. Les messages parlent de Manon à la troisième personne, par
  exemple « Manon te recontactera… ».
- **Nouveaux paramètres.** `emails_notification` donne la liste des destinataires des
  notifications. `email_reponse` fixe l'adresse de réponse des e-mails envoyés aux clients.
  Vides, ils retombent sur le compte du script. Les adresses ne sont saisies que dans le
  tableur, jamais dans le dépôt, qui est public.
- **Nouveau menu.** « Bûches → Remettre la numérotation à zéro » recale le compteur sur le
  plus grand numéro encore présent dans l'onglet (B-001 si l'onglet est vide), après une
  confirmation.
- **Accès au tableur.** Il se donne par le partage Google en tant qu'Éditeur, sans rien
  changer au code.

## 14. Ajustements du 5 décembre

**Demandes de l'utilisateur**
- **Introduction** à la première personne (« je prépare… »). Le reste de la page parle de
  Manon à la troisième personne.
- **Autre date ou autre lieu** possible dès 1 bûche, sans minimum. La page insiste : le retrait
  se fait normalement le 24 décembre à Belle-Île, Manon doit valider, le client recevra un
  e-mail, ou peut la contacter directement. Manon répond en répondant à l'e-mail de
  notification (`replyTo` = client).
- **Remarque** : l'exemple « allergie » est retiré. La page précise que les recettes ne
  peuvent pas être adaptées et que les allergènes sont indiqués.
- **Modification et annulation** : la page (en-tête, note sous le bouton, confirmation) et
  l'e-mail précisent qu'elles se font avant la clôture, avec le lien reçu par e-mail. Le jour
  affiché vient de la date `cloture` des Paramètres.
- **Paiement** uniquement en liquide au retrait. Le choix du mode de paiement et le virement
  disparaissent. Le script force `paiement = retrait`, inscrit « Liquide au retrait » dans le
  tableur, et ignore les paramètres `iban`, `beneficiaire` et `seuil_autre`, désormais
  marqués « Plus utilisé ».
- **Transport** : la page, la confirmation et l'e-mail rappellent de prévoir une caisse ou un
  carton pour caler la boîte.
- **Photos** : 6 nouvelles photos non recadrées (3:4). Elles sont servies en 900×1200 sur les
  cartes et en 1500×2000 dans une visionneuse (`<dialog>`) : flèches, glisser du doigt, Échap,
  retour du focus. Une loupe visible signale qu'on peut agrandir. Les originaux (`*.jfif`) ne
  sont pas publiés.
- **Format 4 → 5 personnes** : seul le libellé change. Les identifiants `*-4` restent, pour
  garder les clés `prix.*` et `stock.*` du tableur. « Initialiser le tableur » met à jour les
  en-têtes (Passion 5p…), les libellés de Totaux et les descriptions des Paramètres.
- **Format épuisé** : un format dont le stock restant est à 0 n'est plus affiché. Si les deux
  formats d'une bûche sont épuisés, la page indique « Cette bûche est épuisée cette année ».
- **Tactile** : cibles d'au moins 44 px, `touch-action: manipulation`, retour visuel au
  toucher, en-tête compact sur téléphone, défilement bloqué derrière la visionneuse.
