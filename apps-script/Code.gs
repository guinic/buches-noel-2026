/**
 * Commande de bûches de Noël — script du tableur.
 *
 * À coller dans Extensions → Apps Script du Google Sheet des commandes.
 * Voir docs/guide-installation.md.
 *
 * - doGet  : renvoie l'état public (prix, stock restant, ouverture). Jamais de données client.
 * - doPost : vérifie et enregistre une commande, puis envoie les e-mails.
 */

/* ------------------------------------------------------------------ */
/* Constantes                                                          */
/* ------------------------------------------------------------------ */

var PRODUITS = [
  // Le petit format est passé de 4 à 5 personnes : les identifiants « -4 » restent, pour ne pas
  // casser les clés prix.passion-4, stock.passion-4… déjà présentes dans les Paramètres.
  { id: 'passion-4', buche: 'Passion', format: '5 personnes', colonne: 'F' },
  { id: 'passion-8', buche: 'Passion', format: '8 personnes', colonne: 'G' },
  { id: 'intense-4', buche: 'Intense', format: '5 personnes', colonne: 'H' },
  { id: 'intense-8', buche: 'Intense', format: '8 personnes', colonne: 'I' },
  { id: 'douceur-4', buche: 'Douceur', format: '5 personnes', colonne: 'J' },
  { id: 'douceur-8', buche: 'Douceur', format: '8 personnes', colonne: 'K' },
];

var ONGLETS = { commandes: 'Commandes', parametres: 'Paramètres', totaux: 'Totaux' };

var ENTETES_COMMANDES = [
  'Date', 'N°', 'Nom', 'Téléphone', 'E-mail',
  'Passion 5p', 'Passion 8p', 'Intense 5p', 'Intense 8p', 'Douceur 5p', 'Douceur 8p',
  'Total bûches', 'Total €', 'Retrait', 'Date souhaitée', 'Lieu souhaité', 'Précisions',
  'Paiement', 'Statut', 'Payé', 'Remarque', 'Modifiée le', 'Jeton',
];

// Index (base 0) des colonnes utiles de l'onglet Commandes.
var COL = { date: 0, numero: 1, nom: 2, telephone: 3, email: 4, quantites: 5, totalBuches: 11, total: 12, retrait: 13,
  dateSouhaitee: 14, lieuSouhaite: 15, precisions: 16, paiement: 17, statut: 18, paye: 19, remarque: 20,
  modifieeLe: 21, jeton: 22 };

var ADRESSE_SITE_DEFAUT = 'https://guinic.github.io/buches-noel-2026/';
var PRENOM = 'Manon'; // celle qui fait les bûches : cité dans les messages et les e-mails
var NOM_PAR_DEFAUT = 'Les bûches de Manon';

var STATUTS = { confirmee: 'Confirmée', aConfirmer: 'À confirmer', annulee: 'Annulée' };
var LIBELLE_RETRAIT = { standard: 'Le 24/12 à Belle-Île', autre: 'Autre date / lieu' };
var LIBELLE_PAIEMENT = { retrait: 'Liquide au retrait' };
var TEXTE_RETRAIT_STANDARD =
  'Le jeudi 24 décembre 2026, en journée, à Liège (Belle-Île). Les bûches se conservent 2 jours au réfrigérateur.';
var TEXTE_TRANSPORT = 'Prévois une caisse ou un carton pour caler la boîte de la bûche pendant le transport.';
var FUSEAU = 'Europe/Brussels';

var LIMITES = { nom: 100, email: 150, telephone: 30, lieu: 200, texte: 500 };

/* ------------------------------------------------------------------ */
/* Logique pure (testée sous Node : tests/code-gs.test.mjs)            */
/* ------------------------------------------------------------------ */

/** Empêche une valeur saisie par le client d'être interprétée comme une formule. */
function neutraliser(texte) {
  var s = texte == null ? '' : String(texte);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function formaterNumero(n) {
  var s = String(n);
  while (s.length < 3) s = '0' + s;
  return 'B-' + s;
}

function formatEuro(n) {
  var fixe = (Math.round(Number(n) * 100) / 100).toFixed(2).split('.');
  var entier = fixe[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return entier + ',' + fixe[1] + ' €';
}

/** '2026-12-31' → '31/12/2026' */
function formaterDateFr(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? m[3] + '/' + m[2] + '/' + m[1] : String(iso || '');
}

function echapper(texte) {
  return String(texte == null ? '' : texte)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Stock restant par produit.
 * @param {Object<string, number>} stock  stock total par id
 * @param {Array<Array>} lignes  une ligne par commande : 6 quantités (ordre de PRODUITS) puis le statut
 */
function calculerRestant(stock, lignes) {
  var commande = {};
  PRODUITS.forEach(function (p) { commande[p.id] = 0; });
  (lignes || []).forEach(function (l) {
    if (String(l[6] || '').trim() === STATUTS.annulee) return;
    PRODUITS.forEach(function (p, i) {
      var q = Number(l[i]);
      if (isFinite(q) && q > 0) commande[p.id] += q;
    });
  });
  var restant = {};
  PRODUITS.forEach(function (p) {
    restant[p.id] = Math.max(0, (Number(stock[p.id]) || 0) - commande[p.id]);
  });
  return restant;
}

/** Ids dont la quantité demandée dépasse le stock restant. */
function verifierStock(quantites, restant) {
  return PRODUITS.filter(function (p) {
    return (quantites[p.id] || 0) > (restant[p.id] || 0);
  }).map(function (p) { return p.id; });
}

function texte_(v) {
  return v == null ? '' : String(v).trim();
}

/**
 * Vérifie une commande envoyée par la page et la normalise.
 * Ne fait jamais confiance au total envoyé : tout est recalculé ici.
 */
function validerCommande(data, params, maintenant) {
  if (!data || typeof data !== 'object') {
    return { ok: false, code: 'INVALIDE', message: 'Requête illisible.' };
  }
  if (maintenant > params.cloture) {
    return { ok: false, code: 'FERME', message: 'Les commandes sont clôturées.' };
  }

  // Quantités
  var brut = data.quantites && typeof data.quantites === 'object' ? data.quantites : {};
  var connus = {};
  PRODUITS.forEach(function (p) { connus[p.id] = true; });
  var quantitesValides = Object.keys(brut).every(function (id) {
    var q = brut[id];
    return connus[id] && typeof q === 'number' && Number.isInteger(q) && q >= 0 && q <= (Number(params.stock[id]) || 0);
  });
  if (!quantitesValides) {
    return { ok: false, code: 'INVALIDE', message: 'La sélection de bûches est invalide. Recharge la page et réessaie.' };
  }
  var quantites = {};
  var lignes = [];
  var totalBuches = 0;
  var total = 0;
  PRODUITS.forEach(function (p) {
    var q = brut[p.id] || 0;
    quantites[p.id] = q;
    if (q > 0) {
      var prix = Number(params.prix[p.id]) || 0;
      lignes.push({ id: p.id, buche: p.buche, format: p.format, quantite: q, prix: prix, sousTotal: q * prix });
      totalBuches += q;
      total += q * prix;
    }
  });
  if (totalBuches < 1) {
    return { ok: false, code: 'INVALIDE', message: 'Choisis au moins une bûche.' };
  }

  // Coordonnées
  var champs = {};
  var nom = texte_(data.nom);
  var telephone = texte_(data.telephone);
  var email = texte_(data.email);
  var remarque = texte_(data.remarque);
  if (nom.length < 2 || nom.length > LIMITES.nom) champs.nom = 'Indique ton nom et prénom.';
  var chiffres = telephone.replace(/\D/g, '');
  if (!/^[0-9+\s/.()\-]+$/.test(telephone) || chiffres.length < 9 || chiffres.length > 15 || telephone.length > LIMITES.telephone) {
    champs.telephone = 'Indique un numéro de téléphone valide.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > LIMITES.email) {
    champs.email = 'Indique une adresse e-mail valide.';
  }
  if (remarque.length > LIMITES.texte) champs.remarque = 'La remarque est trop longue (500 caractères maximum).';

  // Retrait
  var retrait = data.retrait === 'autre' ? 'autre' : 'standard';
  var dateSouhaitee = '';
  var lieuSouhaite = '';
  var precisions = '';
  if (retrait === 'autre') {
    dateSouhaitee = texte_(data.dateSouhaitee);
    lieuSouhaite = texte_(data.lieuSouhaite);
    precisions = texte_(data.precisions);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateSouhaitee) || dateSouhaitee < params.dateMin || dateSouhaitee > params.dateMax) {
      champs.dateSouhaitee =
        'Choisis une date entre le ' + formaterDateFr(params.dateMin) + ' et le ' + formaterDateFr(params.dateMax) + '.';
    }
    if (lieuSouhaite.length < 3 || lieuSouhaite.length > LIMITES.lieu) champs.lieuSouhaite = 'Indique le lieu ou l\'adresse souhaité.';
    if (precisions.length > LIMITES.texte) champs.precisions = 'Les précisions sont trop longues (500 caractères maximum).';
  }

  // Paiement : uniquement en liquide, au retrait (ce que la page envoie est ignoré).
  var paiement = 'retrait';

  if (Object.keys(champs).length) {
    return { ok: false, code: 'INVALIDE', message: 'Merci de corriger les champs indiqués.', champs: champs };
  }

  var cle = texte_(data.cle);
  return {
    ok: true,
    commande: {
      cle: /^[A-Za-z0-9-]{8,64}$/.test(cle) ? cle : '',
      nom: nom,
      telephone: telephone,
      email: email,
      remarque: remarque,
      quantites: quantites,
      lignes: lignes,
      totalBuches: totalBuches,
      total: total,
      retrait: retrait,
      dateSouhaitee: dateSouhaitee,
      lieuSouhaite: lieuSouhaite,
      precisions: precisions,
      paiement: paiement,
      statut: retrait === 'autre' ? STATUTS.aConfirmer : STATUTS.confirmee,
    },
  };
}

/** Les 23 valeurs d'une ligne de l'onglet Commandes (colonnes A → W). */
function ligneTableur(c, numero, date, jeton) {
  return [
    date,
    numero,
    neutraliser(c.nom),
    "'" + c.telephone, // forcé en texte pour garder le 0 initial
    neutraliser(c.email),
  ]
    .concat(PRODUITS.map(function (p) { return c.quantites[p.id] || 0; }))
    .concat([
      c.totalBuches,
      c.total,
      LIBELLE_RETRAIT[c.retrait],
      c.dateSouhaitee,
      neutraliser(c.lieuSouhaite),
      neutraliser(c.precisions),
      LIBELLE_PAIEMENT[c.paiement],
      c.statut,
      false,
      neutraliser(c.remarque),
      '',
      jeton || '',
    ]);
}

/* ---------- Modification et annulation par le client ---------- */

/** 'a@b.be, c@d.com; e@f.org' → ['a@b.be', 'c@d.com', 'e@f.org'] (les adresses invalides sont ignorées). */
function listeEmails(texte) {
  return String(texte == null ? '' : texte)
    .split(/[\s,;]+/)
    .filter(function (e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); });
}

function jetonValide(jeton) {
  return typeof jeton === 'string' && /^[a-f0-9]{64}$/.test(jeton);
}

function lienModification(adresseSite, jeton) {
  return adresseSite + (adresseSite.indexOf('?') === -1 ? '?' : '&') + 'modifier=' + jeton;
}

/** Index de la ligne (dans `lignes`, valeurs A → W) qui porte ce jeton, ou -1. */
function trouverLigneParJeton(lignes, jeton) {
  if (!jetonValide(jeton)) return -1;
  for (var i = 0; i < lignes.length; i++) {
    if (String(lignes[i][COL.jeton] || '') === jeton) return i;
  }
  return -1;
}

/** Quantités et statut de chaque ligne, pour calculerRestant ; `exclure` = index ignoré (-1 : aucun). */
function lignesStockDepuis(lignes, exclure) {
  var resultat = [];
  lignes.forEach(function (l, i) {
    if (i === exclure) return;
    resultat.push(l.slice(COL.quantites, COL.quantites + PRODUITS.length).concat([l[COL.statut]]));
  });
  return resultat;
}

/**
 * Relit une ligne du tableur sous la forme d'une commande.
 * @param {function(Date): string} formaterDate  Date → 'yyyy-MM-dd'
 */
function commandeDepuisLigne(l, formaterDate) {
  var quantites = {};
  var totalBuches = 0;
  PRODUITS.forEach(function (p, i) {
    var q = Number(l[COL.quantites + i]) || 0;
    quantites[p.id] = q;
    totalBuches += q;
  });
  var date = l[COL.dateSouhaitee];
  return {
    numero: String(l[COL.numero]),
    nom: String(l[COL.nom] || ''),
    telephone: String(l[COL.telephone] || ''),
    email: String(l[COL.email] || ''),
    remarque: String(l[COL.remarque] || ''),
    quantites: quantites,
    totalBuches: totalBuches,
    total: Number(l[COL.total]) || 0,
    retrait: l[COL.retrait] === LIBELLE_RETRAIT.autre ? 'autre' : 'standard',
    dateSouhaitee: Object.prototype.toString.call(date) === '[object Date]' ? formaterDate(date) : String(date || ''),
    lieuSouhaite: String(l[COL.lieuSouhaite] || ''),
    precisions: String(l[COL.precisions] || ''),
    paiement: 'retrait',
    statut: String(l[COL.statut] || ''),
    paye: l[COL.paye] === true,
  };
}

/** Une autre date ou un autre lieu nouveaux ou changés repassent « À confirmer ». */
function statutApresModification(ancienne, nouvelle) {
  if (nouvelle.retrait !== 'autre') return STATUTS.confirmee;
  var inchange =
    ancienne.retrait === 'autre' &&
    ancienne.dateSouhaitee === nouvelle.dateSouhaitee &&
    String(ancienne.lieuSouhaite).trim() === String(nouvelle.lieuSouhaite).trim();
  if (inchange && ancienne.statut && ancienne.statut !== STATUTS.annulee) return ancienne.statut;
  return STATUTS.aConfirmer;
}

/** Ce que la page reçoit après une commande réussie : uniquement CETTE commande. */
function reponseSucces(c, numero, params) {
  return {
    ok: true,
    numero: numero,
    lignes: c.lignes,
    totalBuches: c.totalBuches,
    total: c.total,
    statut: c.statut,
    retrait: c.retrait,
    dateSouhaitee: c.dateSouhaitee,
    lieuSouhaite: c.lieuSouhaite,
    paiement: c.paiement,
  };
}

var STYLE_EMAIL = 'font-family:Georgia,serif;color:#2B1D16;max-width:560px;margin:0 auto;line-height:1.5';

function enteteEmail_(params, titre) {
  return (
    '<p style="color:#794436;letter-spacing:.08em;text-transform:uppercase;font-size:12px;margin:0">' +
    echapper(params.nomPatisserie || NOM_PAR_DEFAUT) + '</p>' +
    '<h1 style="font-weight:normal;font-size:24px;margin:4px 0 16px">' + titre + '</h1>'
  );
}

function tableauCommande_(c) {
  var lignes = c.lignes
    .map(function (l) {
      return (
        '<tr><td style="padding:6px 0">' + l.quantite + ' × Bûche ' + echapper(l.buche) + ' — ' + echapper(l.format) +
        '</td><td style="padding:6px 0;text-align:right;white-space:nowrap">' + formatEuro(l.sousTotal) + '</td></tr>'
      );
    })
    .join('');
  return (
    '<table style="width:100%;border-collapse:collapse;border-top:1px solid #e6dccf;border-bottom:1px solid #e6dccf">' +
    lignes +
    '<tr><td style="padding:8px 0;border-top:1px solid #e6dccf"><strong>' + c.totalBuches + ' bûche' + (c.totalBuches > 1 ? 's' : '') +
    '</strong></td><td style="padding:8px 0;border-top:1px solid #e6dccf;text-align:right"><strong>' + formatEuro(c.total) +
    '</strong></td></tr></table>'
  );
}

/**
 * E-mail au client après une commande ou une modification.
 * @param {{type: 'nouvelle'|'modifiee', lien: string}} [options]
 */
function emailClientHtml(c, numero, params, options) {
  options = options || {};
  var modifiee = options.type === 'modifiee';

  var retrait =
    c.retrait === 'autre'
      ? '<p><strong>Ta demande de retrait :</strong> le ' + echapper(formaterDateFr(c.dateSouhaitee)) + ', à : ' +
        echapper(c.lieuSouhaite) + (c.precisions ? '<br>Précisions : ' + echapper(c.precisions) : '') + '</p>' +
        '<p>Le retrait se fait normalement le jeudi 24 décembre à Liège (Belle-Île) : ' + PRENOM + ' doit valider ta demande. ' +
        'Tu recevras un e-mail pour te dire si cette date et ce lieu sont possibles. Tu peux aussi la contacter directement.</p>'
      : '<p><strong>Retrait :</strong> ' + echapper(TEXTE_RETRAIT_STANDARD) + '</p>';

  var transport = '<p><strong>Transport :</strong> ' + echapper(TEXTE_TRANSPORT) + '</p>';
  var paiement = '<p><strong>Paiement :</strong> en liquide, au moment du retrait (' + formatEuro(c.total) + ').</p>';

  var lien = options.lien
    ? '<p style="margin:28px 0 8px">Pour modifier ou annuler ta commande, utilise ce bouton (possible jusqu\'au ' +
      echapper(params.clotureTexte) + ') :</p>' +
      '<p style="margin:0 0 8px"><a href="' + echapper(options.lien) + '" style="display:inline-block;background:#794436;color:#ffffff;' +
      'text-decoration:none;padding:12px 22px;border-radius:6px;font-family:Arial,sans-serif;font-size:15px">' +
      'Modifier ou annuler ma commande</a></p>'
    : '';

  return (
    '<div style="' + STYLE_EMAIL + '">' +
    enteteEmail_(params, modifiee ? 'Ta commande a été modifiée' : 'Merci pour ta commande&nbsp;!') +
    '<p>Bonjour ' + echapper(c.nom) + ',</p>' +
    (modifiee
      ? '<p>Les modifications de ta commande <strong>' + echapper(numero) + '</strong> sont enregistrées. Voici le nouveau récapitulatif.</p>'
      : '<p>Ta commande <strong>' + echapper(numero) + '</strong> est bien enregistrée. Merci&nbsp;!</p>') +
    tableauCommande_(c) +
    retrait +
    transport +
    paiement +
    (c.remarque ? '<p><strong>Ta remarque :</strong> ' + echapper(c.remarque) + '</p>' : '') +
    lien +
    '<p style="color:#6b5a4e;font-size:14px">Pour toute question, réponds simplement à cet e-mail.</p>' +
    '</div>'
  );
}

function emailAnnulationHtml(c, numero, params) {
  return (
    '<div style="' + STYLE_EMAIL + '">' +
    enteteEmail_(params, 'Ta commande est annulée') +
    '<p>Bonjour ' + echapper(c.nom) + ',</p>' +
    '<p>Ta commande <strong>' + echapper(numero) + '</strong> a bien été annulée.</p>' +
    '<p style="color:#6b5a4e;font-size:14px">Pour toute question, réponds simplement à cet e-mail.</p>' +
    '</div>'
  );
}

/**
 * Notification au pâtissier.
 * @param {{type: 'nouvelle'|'modifiee'|'annulee', paye: boolean}} [options]
 */
function emailNotificationHtml(c, numero, options) {
  options = options || {};
  var evenement = { nouvelle: 'Nouvelle commande', modifiee: 'Commande modifiée', annulee: 'Commande annulée' }[options.type || 'nouvelle'];
  return (
    '<p><strong>' + evenement + ' ' + echapper(numero) + '</strong> — ' + echapper(c.nom) + ' — ' + echapper(c.telephone) + ' — ' + echapper(c.email) + '</p>' +
    (options.paye ? '<p style="color:#a3271f"><strong>Commande déjà payée : à régulariser (remboursement ou complément).</strong></p>' : '') +
    (options.type === 'annulee'
      ? ''
      : '<p>' + c.lignes.map(function (l) { return l.quantite + ' × ' + echapper(l.buche) + ' ' + echapper(l.format); }).join('<br>') + '</p>' +
        '<p>Total : ' + c.totalBuches + ' bûche(s), ' + formatEuro(c.total) + ' — ' + echapper(LIBELLE_PAIEMENT[c.paiement]) + '</p>' +
        (c.retrait === 'autre'
          ? '<p><strong>' + echapper(c.statut) + '</strong> : ' + echapper(formaterDateFr(c.dateSouhaitee)) + ', ' + echapper(c.lieuSouhaite) +
            (c.precisions ? ' (' + echapper(c.precisions) + ')' : '') + '</p>' +
            '<p>Pour accepter ou refuser cette date et ce lieu, réponds simplement à cet e-mail : la réponse part chez le client. ' +
            'Mets ensuite le statut sur « Confirmée » dans le tableur (ou modifie la ligne).</p>'
          : '') +
        (c.remarque ? '<p>Remarque : ' + echapper(c.remarque) + '</p>' : ''))
  );
}

/* ------------------------------------------------------------------ */
/* Point d'entrée web                                                  */
/* ------------------------------------------------------------------ */

var MESSAGE_LIEN_INVALIDE = 'Ce lien de modification n\'est pas valide. Vérifie qu\'il est complet, ou contacte ' + PRENOM + '.';
var MESSAGE_STOCK =
  'Désolé, une partie de ta sélection vient d\'être commandée par quelqu\'un d\'autre. ' +
  'Les quantités ont été ajustées au stock disponible : vérifie ta commande et renvoie-la.';
var REPONSE_OCCUPE = {
  ok: false,
  code: 'ERREUR',
  message: 'Beaucoup de demandes arrivent en même temps. Rien n\'a été enregistré : réessaie dans un instant.',
};

function doGet(e) {
  try {
    var parametres = (e && e.parameter) || {};
    if (parametres.action === 'commande') return json_(lireCommandeClient_(parametres.jeton));
    var params = lireParametres_();
    var lignes = lireCommandes_().valeurs;
    return json_(etatPublic_(params, calculerRestant(params.stock, lignesStockDepuis(lignes, -1))));
  } catch (err) {
    console.error(err);
    return json_({ ok: false, code: 'ERREUR', message: 'Le service de commande est momentanément indisponible.' });
  }
}

function doPost(e) {
  var data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, code: 'INVALIDE', message: 'Requête illisible.' });
  }
  if (!data || typeof data !== 'object') return json_({ ok: false, code: 'INVALIDE', message: 'Requête illisible.' });

  // Piège à robots : on fait semblant d'accepter, sans rien enregistrer.
  if (data.site) {
    return json_({ ok: true, numero: 'B-000', lignes: [], totalBuches: 0, total: 0 });
  }

  try {
    if (data.action === 'modifier') return json_(modifierCommande_(data));
    if (data.action === 'annuler') return json_(annulerCommande_(data));
    return json_(nouvelleCommande_(data));
  } catch (err) {
    console.error(err);
    return json_({
      ok: false,
      code: 'ERREUR',
      message: data.action
        ? 'Une erreur est survenue : rien n\'a été modifié. Réessaie dans un instant.'
        : 'Une erreur est survenue. Ta commande n\'a pas été enregistrée.',
    });
  }
}

/** Ce que tout le monde peut voir : prix, stock restant, ouverture. */
function etatPublic_(params, restant) {
  var produits = {};
  PRODUITS.forEach(function (p) {
    produits[p.id] = { prix: params.prix[p.id], restant: restant[p.id] };
  });
  return {
    ok: true,
    ouvert: new Date() <= params.cloture,
    cloture: params.cloture.toISOString(),
    datesAutre: { min: params.dateMin, max: params.dateMax },
    produits: produits,
  };
}

/** Une commande, uniquement pour qui possède son jeton (le lien reçu par e-mail). */
function lireCommandeClient_(jeton) {
  if (!jetonValide(jeton)) return { ok: false, code: 'INTROUVABLE', message: MESSAGE_LIEN_INVALIDE };
  var params = lireParametres_();
  var lignes = lireCommandes_().valeurs;
  var i = trouverLigneParJeton(lignes, jeton);
  if (i === -1) return { ok: false, code: 'INTROUVABLE', message: MESSAGE_LIEN_INVALIDE };
  var c = commandeDepuisLigne(lignes[i], formaterDateIso_);
  // Le stock affiché au client exclut sa propre commande : il peut garder ce qu'il a déjà réservé.
  var reponse = etatPublic_(params, calculerRestant(params.stock, lignesStockDepuis(lignes, i)));
  reponse.commande = c;
  reponse.modifiable = reponse.ouvert && c.statut !== STATUTS.annulee;
  return reponse;
}

function nouvelleCommande_(data) {
  var params = lireParametres_();
  var verification = validerCommande(data, params, new Date());
  if (!verification.ok) return verification;
  var c = verification.commande;

  var verrou = verrouiller_();
  if (!verrou) return REPONSE_OCCUPE;
  var numero;
  var jeton;
  var reponse;
  var cache = CacheService.getScriptCache();
  var cleCache = c.cle ? 'commande:' + c.cle : '';
  try {
    // Même commande renvoyée (connexion coupée puis « Réessayer ») : on ne l'enregistre pas deux fois.
    var deja = cleCache ? cache.get(cleCache) : null;
    if (deja) return JSON.parse(deja);

    var tableau = lireCommandes_();
    var restant = calculerRestant(params.stock, lignesStockDepuis(tableau.valeurs, -1));
    if (verifierStock(c.quantites, restant).length) {
      return { ok: false, code: 'STOCK', message: MESSAGE_STOCK, restant: restant };
    }
    numero = formaterNumero(prochainNumero_());
    jeton = nouveauJeton_();
    tableau.feuille
      .getRange(prochaineLigne_(tableau.feuille), 1, 1, ENTETES_COMMANDES.length)
      .setValues([ligneTableur(c, numero, new Date(), jeton)]);
    SpreadsheetApp.flush();
    reponse = reponseSucces(c, numero, params);
    if (cleCache) cache.put(cleCache, JSON.stringify(reponse), 21600);
  } finally {
    verrou.releaseLock();
  }

  envoyerEmails_(c, numero, params, 'nouvelle', jeton, false);
  return reponse;
}

function modifierCommande_(data) {
  if (!jetonValide(data.jeton)) return { ok: false, code: 'INTROUVABLE', message: MESSAGE_LIEN_INVALIDE };
  var params = lireParametres_();
  var verification = validerCommande(data, params, new Date());
  if (!verification.ok) return verification;
  var c = verification.commande;

  var verrou = verrouiller_();
  if (!verrou) return REPONSE_OCCUPE;
  var numero;
  var ancienne;
  try {
    var tableau = lireCommandes_();
    var i = trouverLigneParJeton(tableau.valeurs, data.jeton);
    if (i === -1) return { ok: false, code: 'INTROUVABLE', message: MESSAGE_LIEN_INVALIDE };
    ancienne = commandeDepuisLigne(tableau.valeurs[i], formaterDateIso_);
    if (ancienne.statut === STATUTS.annulee) {
      return { ok: false, code: 'ANNULEE', message: 'Cette commande a été annulée : elle ne peut plus être modifiée.' };
    }
    var restant = calculerRestant(params.stock, lignesStockDepuis(tableau.valeurs, i));
    if (verifierStock(c.quantites, restant).length) {
      return { ok: false, code: 'STOCK', message: MESSAGE_STOCK, restant: restant };
    }
    c.statut = statutApresModification(ancienne, c);
    numero = ancienne.numero;
    var ligne = ligneTableur(c, numero, tableau.valeurs[i][COL.date], data.jeton);
    ligne[COL.paye] = ancienne.paye;
    ligne[COL.modifieeLe] = new Date();
    tableau.feuille.getRange(i + 2, 1, 1, ENTETES_COMMANDES.length).setValues([ligne]);
    SpreadsheetApp.flush();
  } finally {
    verrou.releaseLock();
  }

  envoyerEmails_(c, numero, params, 'modifiee', data.jeton, ancienne.paye);
  var reponse = reponseSucces(c, numero, params);
  reponse.modification = true;
  return reponse;
}

function annulerCommande_(data) {
  if (!jetonValide(data.jeton)) return { ok: false, code: 'INTROUVABLE', message: MESSAGE_LIEN_INVALIDE };
  var params = lireParametres_();
  if (new Date() > params.cloture) {
    return { ok: false, code: 'FERME', message: 'Les modifications sont closes depuis le ' + params.clotureTexte + '.' };
  }

  var verrou = verrouiller_();
  if (!verrou) return REPONSE_OCCUPE;
  var ancienne;
  try {
    var tableau = lireCommandes_();
    var i = trouverLigneParJeton(tableau.valeurs, data.jeton);
    if (i === -1) return { ok: false, code: 'INTROUVABLE', message: MESSAGE_LIEN_INVALIDE };
    ancienne = commandeDepuisLigne(tableau.valeurs[i], formaterDateIso_);
    if (ancienne.statut === STATUTS.annulee) return { ok: true, annulee: true, numero: ancienne.numero };
    tableau.feuille.getRange(i + 2, COL.statut + 1).setValue(STATUTS.annulee);
    tableau.feuille.getRange(i + 2, COL.modifieeLe + 1).setValue(new Date());
    SpreadsheetApp.flush();
  } finally {
    verrou.releaseLock();
  }

  envoyerEmailsAnnulation_(ancienne, ancienne.numero, params);
  return { ok: true, annulee: true, numero: ancienne.numero };
}

/* ------------------------------------------------------------------ */
/* Accès au tableur                                                    */
/* ------------------------------------------------------------------ */

function json_(objet) {
  return ContentService.createTextOutput(JSON.stringify(objet)).setMimeType(ContentService.MimeType.JSON);
}

function verrouiller_() {
  var verrou = LockService.getScriptLock();
  return verrou.tryLock(20000) ? verrou : null;
}

function nouveauJeton_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').toLowerCase();
}

function formaterDateIso_(d) {
  return Utilities.formatDate(d, FUSEAU, 'yyyy-MM-dd');
}

function feuille_(nom) {
  var f = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nom);
  if (!f) throw new Error('Onglet « ' + nom + ' » introuvable : lancez Bûches → Initialiser le tableur.');
  return f;
}

/** Ajoute les colonnes « Modifiée le » et « Jeton » (cachée) à un tableur créé avant cette évolution. */
function assurerColonnes_(feuille) {
  if (feuille.getRange(1, COL.modifieeLe + 1).getValue() === ENTETES_COMMANDES[COL.modifieeLe]) return;
  var manque = ENTETES_COMMANDES.length - feuille.getMaxColumns();
  if (manque > 0) feuille.insertColumnsAfter(feuille.getMaxColumns(), manque);
  feuille
    .getRange(1, COL.modifieeLe + 1, 1, 2)
    .setValues([[ENTETES_COMMANDES[COL.modifieeLe], ENTETES_COMMANDES[COL.jeton]]])
    .setFontWeight('bold')
    .setBackground('#794436')
    .setFontColor('#ffffff')
    .setVerticalAlignment('middle')
    .setWrap(true);
  feuille.getRange(2, COL.modifieeLe + 1, feuille.getMaxRows() - 1, 1).setNumberFormat('dd/mm/yyyy hh:mm');
  feuille.setColumnWidth(COL.modifieeLe + 1, 130);
  feuille.hideColumns(COL.jeton + 1);
}

/** Toutes les lignes de commande (colonnes A → W). */
function lireCommandes_() {
  var feuille = feuille_(ONGLETS.commandes);
  assurerColonnes_(feuille);
  var derniere = feuille.getLastRow();
  var valeurs = derniere < 2 ? [] : feuille.getRange(2, 1, derniere - 1, ENTETES_COMMANDES.length).getValues();
  return { feuille: feuille, valeurs: valeurs };
}

/** Première ligne libre, d'après la colonne N° (ignore les cases à cocher et listes vides). */
function prochaineLigne_(feuille) {
  var n = feuille.getMaxRows();
  var valeurs = feuille.getRange(1, 2, n, 1).getValues();
  for (var i = valeurs.length - 1; i >= 0; i--) {
    if (String(valeurs[i][0]).trim() !== '') {
      if (i + 2 > n) feuille.insertRowsAfter(n, 50);
      return i + 2;
    }
  }
  return 2;
}

/** Plus grand numéro (B-xxx) encore présent dans l'onglet Commandes, ou 0. */
function plusGrandNumero_() {
  var feuille = feuille_(ONGLETS.commandes);
  var derniereLigne = feuille.getLastRow();
  var max = 0;
  if (derniereLigne >= 2) {
    feuille.getRange(2, 2, derniereLigne - 1, 1).getValues().forEach(function (l) {
      var m = /B-(\d+)/.exec(String(l[0]));
      if (m) max = Math.max(max, Number(m[1]));
    });
  }
  return max;
}

function prochainNumero_() {
  var props = PropertiesService.getScriptProperties();
  var dernier = Number(props.getProperty('dernierNumero')) || plusGrandNumero_();
  dernier += 1;
  props.setProperty('dernierNumero', String(dernier));
  return dernier;
}

function lireParametres_() {
  var valeurs = feuille_(ONGLETS.parametres).getDataRange().getValues();
  var brut = {};
  valeurs.slice(1).forEach(function (l) {
    var cle = String(l[0] || '').trim();
    if (cle) brut[cle] = l[1];
  });

  function nombre(cle) {
    var n = Number(brut[cle]);
    if (brut[cle] === '' || brut[cle] == null || !isFinite(n) || n < 0) {
      throw new Error('Paramètre « ' + cle + ' » manquant ou invalide.');
    }
    return n;
  }
  function date(cle) {
    var d = brut[cle];
    if (!(d instanceof Date) || isNaN(d.getTime())) throw new Error('Paramètre « ' + cle + ' » : date invalide.');
    return d;
  }

  var prix = {};
  var stock = {};
  PRODUITS.forEach(function (p) {
    prix[p.id] = nombre('prix.' + p.id);
    stock[p.id] = Math.floor(nombre('stock.' + p.id));
  });

  var cloture = date('cloture');
  var adresseSite = String(brut.adresse_site || '').trim();
  return {
    prix: prix,
    stock: stock,
    cloture: cloture,
    clotureTexte: Utilities.formatDate(cloture, FUSEAU, "dd/MM/yyyy 'à' HH:mm"),
    dateMin: formaterDateIso_(date('date_autre_min')),
    dateMax: formaterDateIso_(date('date_autre_max')),
    nomPatisserie: String(brut.nom_patisserie || NOM_PAR_DEFAUT),
    notifier: /^(oui|yes|vrai|true|1)$/i.test(String(brut.notifier).trim()),
    adresseSite: /^https:\/\//.test(adresseSite) ? adresseSite : ADRESSE_SITE_DEFAUT,
    emailsNotification: listeEmails(brut.emails_notification),
    emailReponse: listeEmails(brut.email_reponse)[0] || '',
  };
}

/** Options communes des e-mails envoyés au client (nom d'expéditeur, adresse de réponse). */
function optionsEmailClient_(params, options) {
  options.name = params.nomPatisserie;
  if (params.emailReponse) options.replyTo = params.emailReponse;
  return options;
}

/** E-mail au client (nouvelle commande ou modification) puis notification au pâtissier. */
function envoyerEmails_(c, numero, params, type, jeton, paye) {
  var lien = jeton ? lienModification(params.adresseSite, jeton) : '';
  try {
    MailApp.sendEmail(
      optionsEmailClient_(params, {
        to: c.email,
        subject: (type === 'modifiee' ? 'Ta commande de bûches modifiée ' : 'Ta commande de bûches ') + numero,
        htmlBody: emailClientHtml(c, numero, params, { type: type, lien: lien }),
      }),
    );
  } catch (err) {
    console.error('E-mail client non envoyé', err);
  }
  notifier_(c, numero, params, type, paye);
}

function envoyerEmailsAnnulation_(c, numero, params) {
  try {
    MailApp.sendEmail(
      optionsEmailClient_(params, {
        to: c.email,
        subject: 'Ta commande de bûches ' + numero + ' est annulée',
        htmlBody: emailAnnulationHtml(c, numero, params),
      }),
    );
  } catch (err) {
    console.error('E-mail d\'annulation non envoyé', err);
  }
  notifier_(c, numero, params, 'annulee', c.paye);
}

function notifier_(c, numero, params, type, paye) {
  if (!params.notifier) return;
  var titres = { nouvelle: 'Nouvelle commande ', modifiee: 'Commande modifiée ', annulee: 'Commande annulée ' };
  try {
    MailApp.sendEmail({
      to: params.emailsNotification.length ? params.emailsNotification.join(',') : Session.getEffectiveUser().getEmail(),
      subject:
        titres[type] + numero + ' — ' + c.nom +
        (type !== 'annulee' && c.statut === STATUTS.aConfirmer ? ' (à confirmer)' : '') +
        (paye ? ' — déjà payée' : ''),
      htmlBody: emailNotificationHtml(c, numero, { type: type, paye: paye }),
      name: 'Commandes bûches',
      replyTo: c.email,
    });
  } catch (err) {
    console.error('Notification non envoyée', err);
  }
}

/* ------------------------------------------------------------------ */
/* Menu et initialisation du tableur                                   */
/* ------------------------------------------------------------------ */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Bûches')
    .addItem('Initialiser le tableur', 'initialiser')
    .addItem('Remettre la numérotation à zéro', 'remettreNumerotation')
    .addItem('Réparer l\'onglet Totaux', 'reparerTotaux')
    .addToUi();
}

/**
 * Recale le compteur des numéros de commande sur le plus grand numéro encore présent
 * dans l'onglet Commandes (B-001 si l'onglet est vide), par exemple après avoir supprimé
 * des commandes de test.
 */
function remettreNumerotation() {
  var ui = SpreadsheetApp.getUi();
  var max = plusGrandNumero_();
  var prochain = formaterNumero(max + 1);
  var reponse = ui.alert(
    'Numérotation des commandes',
    'La prochaine commande portera le numéro ' + prochain + '.' +
      (max ? '\n(' + formaterNumero(max) + ' est le plus grand numéro encore présent dans l\'onglet Commandes.)' : '') +
      '\n\nContinuer ?',
    ui.ButtonSet.YES_NO,
  );
  if (reponse !== ui.Button.YES) return;
  var props = PropertiesService.getScriptProperties();
  if (max) props.setProperty('dernierNumero', String(max));
  else props.deleteProperty('dernierNumero');
  ui.alert('C\'est fait : la prochaine commande portera le numéro ' + prochain + '.');
}

function initialiser() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(FUSEAU);
  creerCommandes_(ss);
  creerParametres_(ss);
  creerTotaux_(ss);
  completerParametres_(ss);
  assurerColonnes_(ss.getSheetByName(ONGLETS.commandes));
  majLibelles_(ss);
  ecrireFormulesTotaux_(ss.getSheetByName(ONGLETS.totaux));
  var inutile = ss.getSheetByName('Feuille 1') || ss.getSheetByName('Sheet1') || ss.getSheetByName('Feuille1');
  if (inutile && inutile.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(inutile);
  SpreadsheetApp.getUi().alert(
    'Tableur prêt.\n\nRemplissez les prix et le nom dans l\'onglet « Paramètres » (colonne Valeur uniquement).',
  );
}

/**
 * Remet à jour les libellés d'un tableur existant : formats (passage de 4 à 5 personnes)
 * et réglages devenus inutiles. Ne touche ni aux commandes ni aux valeurs des paramètres.
 */
function majLibelles_(ss) {
  var commandes = ss.getSheetByName(ONGLETS.commandes);
  commandes
    .getRange(1, COL.quantites + 1, 1, PRODUITS.length)
    .setValues([ENTETES_COMMANDES.slice(COL.quantites, COL.quantites + PRODUITS.length)]);

  var totaux = ss.getSheetByName(ONGLETS.totaux);
  PRODUITS.forEach(function (p, i) {
    var cellule = totaux.getRange(2 + i, 2);
    if (/personnes/.test(String(cellule.getValue()))) cellule.setValue(p.format);
  });
  for (var r = 9; r <= 11; r++) {
    var total = totaux.getRange(r, 2);
    if (/\+ 8 pers\./.test(String(total.getValue()))) total.setValue('5 + 8 pers.');
  }

  var parametres = ss.getSheetByName(ONGLETS.parametres);
  var inutilises = ['seuil_autre', 'iban', 'beneficiaire'];
  parametres.getRange(1, 1, parametres.getLastRow(), 1).getValues().forEach(function (l, i) {
    var cle = String(l[0]).trim();
    var m = /^(prix|stock)\.(.+)$/.exec(cle);
    var p = m && PRODUITS.filter(function (x) { return x.id === m[2]; })[0];
    if (p) {
      parametres
        .getRange(i + 1, 3)
        .setValue(m[1] === 'prix' ? 'Prix — ' + p.buche + ' ' + p.format + ' (€)' : 'Stock total — ' + p.buche + ' ' + p.format);
    } else if (inutilises.indexOf(cle) !== -1) {
      parametres.getRange(i + 1, 3).setValue('Plus utilisé : cette ligne peut être supprimée.');
    }
  });
}

function creerCommandes_(ss) {
  if (ss.getSheetByName(ONGLETS.commandes)) return;
  var f = ss.insertSheet(ONGLETS.commandes, 0);
  var n = ENTETES_COMMANDES.length;
  f.getRange(1, 1, 1, n)
    .setValues([ENTETES_COMMANDES])
    .setFontWeight('bold')
    .setBackground('#794436')
    .setFontColor('#ffffff')
    .setVerticalAlignment('middle')
    .setWrap(true);
  f.setFrozenRows(1);
  f.setFrozenColumns(3);
  f.setRowHeight(1, 36);

  var lignes = f.getMaxRows() - 1;
  f.getRange(2, 1, lignes, 1).setNumberFormat('dd/mm/yyyy hh:mm');
  f.getRange(2, 13, lignes, 1).setNumberFormat('#,##0.00 €');
  f.getRange(2, 15, lignes, 1).setNumberFormat('dd/mm/yyyy');
  f.getRange(2, 6, lignes, 7).setHorizontalAlignment('center');
  f.getRange(2, 19, lignes, 1).setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInList([STATUTS.confirmee, STATUTS.aConfirmer, STATUTS.annulee], true)
      .build(),
  );
  f.getRange(2, 20, lignes, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());

  var largeurs = [120, 60, 170, 120, 200, 70, 70, 70, 70, 70, 70, 70, 80, 140, 100, 200, 200, 90, 100, 50, 240, 130, 60];
  largeurs.forEach(function (l, i) { f.setColumnWidth(i + 1, l); });
  f.getRange(2, COL.modifieeLe + 1, lignes, 1).setNumberFormat('dd/mm/yyyy hh:mm');
  f.hideColumns(COL.jeton + 1);

  var plage = f.getRange(2, 1, lignes, n);
  f.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=$S2="' + STATUTS.annulee + '"')
      .setFontColor('#9e9e9e')
      .setStrikethrough(true)
      .setRanges([plage])
      .build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=$S2="' + STATUTS.aConfirmer + '"')
      .setBackground('#fdf1dc')
      .setRanges([plage])
      .build(),
  ]);
}

// Réglages apparus après la première version : ajoutés aux Paramètres existants par « Initialiser ».
var PARAMETRES_AJOUTES = [
  ['adresse_site', ADRESSE_SITE_DEFAUT, 'Adresse de la page de commande (lien « Modifier ou annuler » des e-mails)'],
  ['emails_notification', '', 'Qui reçoit les notifications de commande (plusieurs adresses séparées par des virgules ; vide = le compte du script)'],
  ['email_reponse', '', 'Adresse qui reçoit les réponses des clients à leurs e-mails (vide = le compte du script)'],
];

/** Ajoute aux Paramètres existants les réglages apparus depuis leur création. */
function completerParametres_(ss) {
  var f = ss.getSheetByName(ONGLETS.parametres);
  var cles = f.getRange(1, 1, f.getLastRow(), 1).getValues().map(function (l) { return String(l[0]).trim(); });
  PARAMETRES_AJOUTES.forEach(function (ligne) {
    if (cles.indexOf(ligne[0]) === -1) f.getRange(f.getLastRow() + 1, 1, 1, 3).setValues([ligne]);
  });
}

function creerParametres_(ss) {
  if (ss.getSheetByName(ONGLETS.parametres)) return;
  var f = ss.insertSheet(ONGLETS.parametres);
  var lignes = [['Clé (ne pas modifier)', 'Valeur', 'Description']];
  PRODUITS.forEach(function (p) {
    var petit = /-4$/.test(p.id);
    lignes.push(['prix.' + p.id, petit ? 25 : 45, 'Prix — ' + p.buche + ' ' + p.format + ' (€)']);
  });
  PRODUITS.forEach(function (p) {
    var petit = /-4$/.test(p.id);
    lignes.push(['stock.' + p.id, petit ? 10 : 30, 'Stock total — ' + p.buche + ' ' + p.format]);
  });
  lignes.push(
    ['cloture', new Date('2026-12-12T23:59:00+01:00'), 'Clôture des commandes, modifications et annulations (date et heure)'],
    ['date_autre_min', new Date('2026-12-19T12:00:00+01:00'), 'Autre date : première date possible'],
    ['date_autre_max', new Date('2026-12-31T12:00:00+01:00'), 'Autre date : dernière date possible'],
    ['nom_patisserie', NOM_PAR_DEFAUT, 'Nom affiché comme expéditeur et en tête des e-mails'],
    ['notifier', 'oui', 'Envoyer une notification à chaque commande, modification ou annulation (oui / non)'],
  );
  PARAMETRES_AJOUTES.forEach(function (ligne) { lignes.push(ligne); });
  f.getRange(1, 1, lignes.length, 3).setValues(lignes);
  f.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#794436').setFontColor('#ffffff');
  f.getRange(2, 1, lignes.length - 1, 1).setFontColor('#8a7a6e');
  f.getRange(2, 2, lignes.length - 1, 1).setBackground('#fffaf0').setFontWeight('bold');
  f.getRange(2, 2, 6, 1).setNumberFormat('#,##0.00 €');
  var ligneCloture = 2 + PRODUITS.length * 2;
  f.getRange(ligneCloture, 2).setNumberFormat('dd/mm/yyyy hh:mm');
  f.getRange(ligneCloture + 1, 2, 2, 1).setNumberFormat('dd/mm/yyyy');
  f.getRange(ligneCloture + 4, 2).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['oui', 'non'], true).build(),
  );
  f.setFrozenRows(1);
  f.setColumnWidth(1, 170);
  f.setColumnWidth(2, 200);
  f.setColumnWidth(3, 460);
}

/**
 * Contenu de l'onglet Totaux (libellés et formules), 16 lignes × 7 colonnes.
 * @param {string} sep  séparateur d'arguments des formules : ',' (tableur en anglais)
 *                      ou ';' (tableur en français, néerlandais…). Google ne convertit pas.
 */
function lignesTotaux(sep) {
  var s = sep || ',';
  var P = "'" + ONGLETS.parametres + "'!$A:$B";
  var C = ONGLETS.commandes;
  var horsAnnulees = s + C + '!$S$2:$S' + s + '"<>' + STATUTS.annulee + '"';

  var lignes = [['Bûche', 'Format', 'Prix', 'Stock total', 'Commandé', 'Restant', 'Montant']];
  PRODUITS.forEach(function (p, i) {
    var r = i + 2;
    lignes.push([
      p.buche,
      p.format,
      '=VLOOKUP("prix.' + p.id + '"' + s + P + s + '2' + s + 'FALSE)',
      '=VLOOKUP("stock.' + p.id + '"' + s + P + s + '2' + s + 'FALSE)',
      '=SUMIFS(' + C + '!$' + p.colonne + '$2:$' + p.colonne + horsAnnulees + ')',
      '=MAX(0' + s + 'D' + r + '-E' + r + ')',
      '=C' + r + '*E' + r,
    ]);
  });
  lignes.push(['', '', '', '', '', '', '']);
  lignes.push(['Passion', '5 + 8 pers.', '', '=D2+D3', '=E2+E3', '=F2+F3', '=G2+G3']);
  lignes.push(['Intense', '5 + 8 pers.', '', '=D4+D5', '=E4+E5', '=F4+F5', '=G4+G5']);
  lignes.push(['Douceur', '5 + 8 pers.', '', '=D6+D7', '=E6+E7', '=F6+F7', '=G6+G7']);
  lignes.push(['TOTAL', '', '', '=SUM(D2:D7)', '=SUM(E2:E7)', '=SUM(F2:F7)', '=SUM(G2:G7)']);
  lignes.push(['', '', '', '', '', '', '']);
  lignes.push(['Commandes (hors annulées)', '', '', '', '=COUNTIFS(' + C + '!$B$2:$B' + s + '"<>"' + horsAnnulees + ')', '', '']);
  lignes.push(['Dont à confirmer', '', '', '', '=COUNTIFS(' + C + '!$S$2:$S' + s + '"' + STATUTS.aConfirmer + '")', '', '']);
  lignes.push(['Montant déjà payé', '', '', '', '', '',
    '=SUMIFS(' + C + '!$M$2:$M' + s + C + '!$T$2:$T' + s + 'TRUE' + horsAnnulees + ')']);
  return lignes;
}

/** Séparateur d'arguments probable selon la langue du tableur (ex. 'fr_BE' → ';'). */
function separateurPourLocale(locale) {
  var langue = String(locale || '').slice(0, 2).toLowerCase();
  var virguleDecimale = ['fr', 'de', 'nl', 'es', 'it', 'pt', 'ru', 'pl', 'sv', 'da', 'nb', 'no', 'fi', 'cs', 'sk', 'sl',
    'hr', 'hu', 'ro', 'bg', 'el', 'tr', 'uk', 'id', 'vi', 'lt', 'lv', 'et'];
  return virguleDecimale.indexOf(langue) !== -1 ? ';' : ',';
}

/**
 * Écrit (ou réécrit) les formules de l'onglet Totaux, et uniquement elles.
 * Essaie le séparateur probable, vérifie que Google lit bien la formule, sinon prend l'autre.
 * @return {string|null} le séparateur retenu, ou null si aucun ne fonctionne
 */
function ecrireFormulesTotaux_(f) {
  var probable = separateurPourLocale(f.getParent().getSpreadsheetLocale());
  var essais = probable === ';' ? [';', ','] : [',', ';'];
  for (var k = 0; k < essais.length; k++) {
    lignesTotaux(essais[k]).forEach(function (l, i) {
      l.forEach(function (v, j) {
        if (String(v).charAt(0) === '=') f.getRange(i + 1, j + 1).setFormula(v);
      });
    });
    SpreadsheetApp.flush();
    if (String(f.getRange(2, 3).getDisplayValue()).indexOf('#ERROR') !== 0) return essais[k];
  }
  return null;
}

/** Menu « Réparer l'onglet Totaux » : ne touche ni aux commandes ni aux paramètres. */
function reparerTotaux() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var f = ss.getSheetByName(ONGLETS.totaux);
  var ui = SpreadsheetApp.getUi();
  if (!f) {
    ui.alert('L\'onglet « Totaux » est introuvable : lancez Bûches → Initialiser le tableur.');
    return;
  }
  var sep = ecrireFormulesTotaux_(f);
  ui.alert(
    sep
      ? 'Les formules de l\'onglet Totaux sont réparées. Les commandes et les paramètres n\'ont pas été modifiés.'
      : 'Les formules n\'ont pas pu être réparées automatiquement. Les commandes et les paramètres n\'ont pas été modifiés.',
  );
}

function creerTotaux_(ss) {
  if (ss.getSheetByName(ONGLETS.totaux)) return;
  var f = ss.insertSheet(ONGLETS.totaux);
  var lignes = lignesTotaux(',');
  f.getRange(1, 1, lignes.length, 7).setValues(
    lignes.map(function (l) { return l.map(function (v) { return String(v).charAt(0) === '=' ? '' : v; }); }),
  );
  ecrireFormulesTotaux_(f);

  f.getRange(1, 1, 1, 7).setFontWeight('bold').setBackground('#794436').setFontColor('#ffffff');
  f.getRange(2, 3, lignes.length - 1, 1).setNumberFormat('#,##0.00 €');
  f.getRange(2, 7, lignes.length - 1, 1).setNumberFormat('#,##0.00 €');
  f.getRange(9, 1, 4, 7).setBackground('#f6efe6');
  f.getRange(12, 1, 1, 7).setFontWeight('bold');
  f.getRange(14, 1, 3, 1).setFontWeight('bold');
  f.setFrozenRows(1);
  f.setColumnWidth(1, 190);
  f.setColumnWidth(2, 110);
  for (var j = 3; j <= 7; j++) f.setColumnWidth(j, 100);
}
