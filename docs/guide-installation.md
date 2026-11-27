# Guide d'installation

Ce guide prend environ 15 minutes. Il fait trois choses :

1. Créer le **tableur privé** qui recevra les commandes.
2. Y installer le **script** qui fait le lien avec la page.
3. Mettre la **page** en ligne sur GitHub.

---

## 1. Créer le tableur

1. Ouvrez <https://sheets.new> avec votre compte Google. Un tableur vide s'ouvre.
2. Renommez-le, par exemple **Commandes bûches 2026**, en cliquant sur « Feuille de calcul sans titre » en haut à gauche.

> Ne partagez jamais ce tableur : c'est lui qui contient les données des clients.

## 2. Installer le script

1. Dans le tableur, ouvrez le menu **Extensions → Apps Script**. Un nouvel onglet s'ouvre.
2. En haut à gauche, renommez le projet « Projet sans titre » en **Commandes bûches**.
3. Dans le fichier `Code.gs` affiché, **effacez tout**. Collez ensuite tout le contenu du fichier
   [`apps-script/Code.gs`](../apps-script/Code.gs) de ce dossier.
4. Cliquez sur l'icône **disquette** (Enregistrer).

## 3. Initialiser le tableur

1. Revenez sur l'onglet du tableur et **rechargez la page** (F5). Un menu **Bûches** apparaît à
   droite de « Aide ».
2. Cliquez sur **Bûches → Initialiser le tableur**.
3. La première fois, Google demande une autorisation :
   - cliquez sur **Continuer**, puis choisissez votre compte ;
   - Google affiche « Google n'a pas validé cette application ». C'est normal, car vous êtes
     l'auteur du script. Cliquez sur **Paramètres avancés**, puis sur **Accéder à Commandes
     bûches (non sécurisé)** ;
   - cliquez sur **Autoriser**.
4. Relancez **Bûches → Initialiser le tableur** si rien ne s'est passé. Trois onglets
   apparaissent : **Commandes**, **Paramètres** et **Totaux**.

## 4. Remplir les paramètres

Dans l'onglet **Paramètres**, modifiez **uniquement la colonne « Valeur »** :

| Clé | À mettre |
|---|---|
| `prix.…` | le prix de chaque bûche (6 lignes, valeurs provisoires 25 € et 45 €) |
| `stock.…` | le stock total (déjà réglé : 10 en 4 personnes, 30 en 8 personnes) |
| `cloture` | la date et l'heure de clôture (12/12/2026 23:59) |
| `seuil_autre` | à partir de combien de bûches on peut demander une autre date ou un autre lieu (4) |
| `date_autre_min` / `date_autre_max` | les dates possibles pour une autre date (19/12 → 31/12) |
| `nom_patisserie` | le nom affiché comme expéditeur et en tête de l'e-mail |
| `iban` / `beneficiaire` | vos coordonnées bancaires pour les virements |
| `notifier` | `oui` pour recevoir un e-mail à chaque commande |

Ces valeurs sont relues à chaque commande. Vous pouvez les changer à tout moment, **sans
redéployer**.

## 5. Déployer le script en application web

1. Dans l'onglet Apps Script, cliquez sur **Déployer → Nouveau déploiement** (bouton bleu en
   haut à droite).
2. Cliquez sur la **roue dentée** à côté de « Sélectionner le type », puis choisissez
   **Application Web**.
3. Remplissez :
   - **Description** : `v1`
   - **Exécuter en tant que** : **Moi** (votre adresse)
   - **Qui peut accéder** : **Tout le monde**
4. Cliquez sur **Déployer**. Autorisez à nouveau si Google le demande : le script a besoin
   d'envoyer des e-mails.
5. **Copiez l'URL de l'application Web.** Elle se termine par `/exec`.

> « Tout le monde » veut dire que la **page** peut envoyer des commandes au script. Personne ne
> peut lire le tableur pour autant : le script ne renvoie jamais de données client.

**Vérification :** collez l'URL dans votre navigateur. Vous devez voir un texte qui commence par
`{"ok":true,"ouvert":true,...`.

## 6. Relier la page au script

Dans [`js/config.js`](../js/config.js), collez l'URL entre les guillemets de `scriptUrl` :

```js
scriptUrl: 'https://script.google.com/macros/s/XXXXXXXX/exec',
```

Vous pouvez aussi remplir `contact.telephone` et/ou `contact.email`. Ils s'affichent en bas de
page et en cas de problème.

Le bandeau « Aperçu » disparaît dès que l'URL est renseignée.

## 7. Mettre en ligne sur GitHub Pages

Claude peut s'en charger avec votre accord. Voici les étapes manuelles :

```powershell
git init
git add .
git commit -m "Page de commande des bûches 2026"
gh repo create buches-noel-2026 --public --source . --push
gh api -X POST repos/guinic/buches-noel-2026/pages -f "source[branch]=main" -f "source[path]=/"
```

Après une à deux minutes, la page est en ligne à l'adresse
`https://guinic.github.io/buches-noel-2026/`.

Le dépôt est **public** : on y voit le code et les photos, mais aucune commande. Les commandes
ne vont que dans votre tableur.

## 8. Faire une commande test

1. Passez une commande sur la page en ligne, avec votre propre e-mail.
2. Vérifiez trois choses :
   - la ligne apparaît dans l'onglet **Commandes** ;
   - l'onglet **Totaux** s'est mis à jour ;
   - vous avez reçu l'e-mail de confirmation, ainsi que la notification si `notifier` vaut
     `oui`.
3. Supprimez ensuite la ligne de test (clic droit sur le numéro de ligne → Supprimer la ligne).
   Le stock se libère tout seul.
4. Pour que la première vraie commande porte le numéro **B-001**, remettez le compteur à zéro :
   - dans Apps Script, ouvrez **Paramètres du projet** (roue dentée à gauche) ;
   - descendez jusqu'à **Propriétés du script** ;
   - supprimez `dernierNumero`.

---

## Au quotidien

- **Statut** : `Confirmée`, `À confirmer` (autre date ou autre lieu demandé) ou `Annulée`.
  Une commande **Annulée** libère son stock et apparaît barrée.
- **Payé** : cochez la case quand vous avez reçu le paiement. L'onglet **Totaux** affiche le
  montant déjà encaissé.
- **Modifier une commande** : changez les quantités dans la ligne. Le stock suit tout seul,
  mais pensez à corriger aussi la colonne **Total €**.
- **Clôture** : après la date `cloture`, la page affiche « Les commandes sont closes » et le
  script refuse tout nouvel envoi.

## Modification et annulation par le client

Chaque e-mail de confirmation contient un bouton **« Modifier ou annuler ma commande »**.
Il reste utilisable jusqu'à la date `cloture` des Paramètres : si vous changez cette date,
la limite change aussi.

- **Une modification** met à jour la ligne sur place, avec le même numéro. La colonne
  **Modifiée le** est remplie. Si la date ou le lieu demandés changent, la commande repasse
  en « À confirmer ».
- **Une annulation** passe la ligne en « Annulée ». Le stock est libéré.
- Dans les deux cas, le client reçoit un nouvel e-mail et vous recevez une notification.
  Elle porte la mention « déjà payée » si la case Payé était cochée.
- Le lien pointe vers l'adresse du paramètre `adresse_site`. Si l'adresse du site change,
  mettez-la à jour à cet endroit.
- La colonne cachée **Jeton** contient la clé secrète de chaque lien. Ne la modifiez pas :
  le lien du client cesserait de fonctionner.

## Modifier le script plus tard

Après avoir modifié `Code.gs` dans Apps Script, il faut publier une nouvelle version :

1. **Déployer → Gérer les déploiements**.
2. Cliquez sur le **crayon**.
3. Dans **Version**, choisissez **Nouvelle version**.
4. Cliquez sur **Déployer**.

L'URL reste la même, il n'y a rien à changer sur la page.

## Limites à connaître

- **E-mails :** un compte Gmail gratuit peut envoyer environ **100 e-mails par jour**. Chaque
  commande en envoie 2 (le client et vous). Si vous attendez plus de 50 commandes en une
  journée, mettez `notifier` à `non`.
- **Fausses commandes :** l'adresse du script se trouve dans le code de la page. Quelqu'un de
  malveillant pourrait donc envoyer de fausses commandes. Elles sont toutes vérifiées (stock,
  champs, quantités), et il suffit de les passer en `Annulée` ou de supprimer la ligne pour
  libérer le stock.
