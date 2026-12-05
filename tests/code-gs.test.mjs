import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chargerCodeGs } from './charger-gs.mjs';

const gs = chargerCodeGs();

const PRIX = { 'passion-4': 25, 'passion-8': 45, 'intense-4': 25, 'intense-8': 45, 'douceur-4': 25, 'douceur-8': 45 };
const STOCK = { 'passion-4': 10, 'passion-8': 30, 'intense-4': 10, 'intense-8': 30, 'douceur-4': 10, 'douceur-8': 30 };
const PARAMS = {
  prix: PRIX,
  stock: STOCK,
  cloture: new Date('2026-12-12T23:59:00+01:00'),
  seuilAutre: 4,
  dateMin: '2026-12-19',
  dateMax: '2026-12-31',
};
const AVANT = new Date('2026-12-01T10:00:00+01:00');
const APRES = new Date('2026-12-13T00:00:30+01:00');

function commande(surcharges = {}) {
  return {
    nom: 'Marie Dupont',
    telephone: '0470 12 34 56',
    email: 'marie@example.com',
    remarque: '',
    quantites: { 'passion-4': 1, 'intense-8': 2 },
    retrait: 'standard',
    dateSouhaitee: '',
    lieuSouhaite: '',
    precisions: '',
    paiement: 'retrait',
    site: '',
    ...surcharges,
  };
}

test('neutraliser ajoute une apostrophe devant les débuts de formule', () => {
  assert.equal(gs.neutraliser('=SOMME(A1)'), "'=SOMME(A1)");
  assert.equal(gs.neutraliser('+32 470'), "'+32 470");
  assert.equal(gs.neutraliser('-x'), "'-x");
  assert.equal(gs.neutraliser('@a'), "'@a");
  assert.equal(gs.neutraliser('Jean'), 'Jean');
  assert.equal(gs.neutraliser(''), '');
});

test('formaterNumero', () => {
  assert.equal(gs.formaterNumero(7), 'B-007');
  assert.equal(gs.formaterNumero(1234), 'B-1234');
});

test('calculerRestant ignore les commandes annulées et les cases vides', () => {
  const lignes = [
    [2, 0, 0, 0, 0, 0, 'Confirmée'],
    [3, 0, 0, 0, 0, 1, 'Annulée'],
    ['', 0, 1, 0, 0, '', ''],
    [1, 5, 0, 0, 0, 0, 'À confirmer'],
  ];
  const r = gs.calculerRestant(STOCK, lignes);
  assert.equal(r['passion-4'], 7);
  assert.equal(r['passion-8'], 25);
  assert.equal(r['intense-4'], 9);
  assert.equal(r['douceur-8'], 30);
});

test('calculerRestant ne descend jamais sous zéro', () => {
  const r = gs.calculerRestant(STOCK, [[12, 0, 0, 0, 0, 0, 'Confirmée']]);
  assert.equal(r['passion-4'], 0);
});

test('validerCommande accepte une commande standard et recalcule le total', () => {
  const r = gs.validerCommande(commande({ total: 1 }), PARAMS, AVANT);
  assert.equal(r.ok, true);
  assert.equal(r.commande.totalBuches, 3);
  assert.equal(r.commande.total, 25 + 2 * 45);
  assert.equal(r.commande.statut, 'Confirmée');
  assert.equal(r.commande.retrait, 'standard');
  assert.equal(r.commande.dateSouhaitee, '');
  assert.equal(r.commande.lieuSouhaite, '');
  assert.equal(r.commande.quantites['douceur-4'], 0);
  assert.equal(r.commande.lignes.length, 2);
  assert.deepEqual(
    { ...r.commande.lignes[1] },
    { id: 'intense-8', buche: 'Intense', format: '8 personnes', quantite: 2, prix: 45, sousTotal: 90 },
  );
});

test('validerCommande refuse après la clôture', () => {
  const r = gs.validerCommande(commande(), PARAMS, APRES);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'FERME');
});

test('validerCommande refuse une commande vide', () => {
  const r = gs.validerCommande(commande({ quantites: {} }), PARAMS, AVANT);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'INVALIDE');
});

for (const mauvais of [{ 'passion-4': -1 }, { 'passion-4': 1.5 }, { 'passion-4': 'abc' }, { 'fraise-4': 1 }, { 'passion-4': 1000 }]) {
  test(`validerCommande refuse les quantités ${JSON.stringify(mauvais)}`, () => {
    const r = gs.validerCommande(commande({ quantites: mauvais }), PARAMS, AVANT);
    assert.equal(r.ok, false);
    assert.equal(r.code, 'INVALIDE');
  });
}

test('validerCommande signale les champs invalides', () => {
  const r = gs.validerCommande(commande({ nom: ' ', email: 'x@', telephone: '12345' }), PARAMS, AVANT);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'INVALIDE');
  assert.ok(r.champs.nom);
  assert.ok(r.champs.email);
  assert.ok(r.champs.telephone);
});

test('le paiement est toujours en liquide au retrait, quoi que la page envoie', () => {
  for (const paiement of ['virement', '', undefined, 'retrait']) {
    const r = gs.validerCommande(commande({ paiement }), PARAMS, AVANT);
    assert.equal(r.ok, true, String(paiement));
    assert.equal(r.commande.paiement, 'retrait');
  }
});

test('validerCommande accepte les formats de téléphone courants', () => {
  for (const tel of ['0470 12 34 56', '+32 470 12 34 56', '04/222.33.44', '0032470123456']) {
    assert.equal(gs.validerCommande(commande({ telephone: tel }), PARAMS, AVANT).ok, true, tel);
  }
});

test('validerCommande refuse une remarque trop longue', () => {
  const r = gs.validerCommande(commande({ remarque: 'a'.repeat(501) }), PARAMS, AVANT);
  assert.equal(r.ok, false);
  assert.ok(r.champs.remarque);
});

test('retrait autre possible dès 1 bûche', () => {
  const r = gs.validerCommande(
    commande({ quantites: { 'passion-4': 1 }, retrait: 'autre', dateSouhaitee: '2026-12-26', lieuSouhaite: 'Namur' }),
    PARAMS,
    AVANT,
  );
  assert.equal(r.ok, true);
  assert.equal(r.commande.statut, 'À confirmer');
});

test('retrait autre exige date et lieu dans la plage', () => {
  const q = { 'passion-4': 2, 'douceur-8': 2 };
  const sansDate = gs.validerCommande(commande({ quantites: q, retrait: 'autre', lieuSouhaite: 'Namur' }), PARAMS, AVANT);
  assert.ok(sansDate.champs.dateSouhaitee);
  const tropTot = gs.validerCommande(
    commande({ quantites: q, retrait: 'autre', dateSouhaitee: '2026-12-18', lieuSouhaite: 'Namur' }),
    PARAMS,
    AVANT,
  );
  assert.ok(tropTot.champs.dateSouhaitee);
  const sansLieu = gs.validerCommande(commande({ quantites: q, retrait: 'autre', dateSouhaitee: '2026-12-26' }), PARAMS, AVANT);
  assert.ok(sansLieu.champs.lieuSouhaite);
});

test('retrait autre valide → statut À confirmer', () => {
  const r = gs.validerCommande(
    commande({
      quantites: { 'passion-4': 2, 'douceur-8': 2 },
      retrait: 'autre',
      dateSouhaitee: '2026-12-31',
      lieuSouhaite: 'Rue des Lilas 3, Namur',
      precisions: 'Après 14h',
    }),
    PARAMS,
    AVANT,
  );
  assert.equal(r.ok, true);
  assert.equal(r.commande.statut, 'À confirmer');
  assert.equal(r.commande.dateSouhaitee, '2026-12-31');
  assert.equal(r.commande.lieuSouhaite, 'Rue des Lilas 3, Namur');
});

test('verifierStock liste les produits en dépassement', () => {
  assert.deepEqual([...gs.verifierStock({ 'passion-4': 3, 'intense-8': 1 }, { 'passion-4': 2, 'intense-8': 5 })], ['passion-4']);
  assert.deepEqual([...gs.verifierStock({ 'passion-4': 2 }, { 'passion-4': 2 })], []);
});

test('ligneTableur produit 23 colonnes dans le bon ordre', () => {
  const { commande: c } = gs.validerCommande(commande({ nom: '=HACK()', paiement: 'virement' }), PARAMS, AVANT);
  const date = new Date('2026-12-01T10:00:00+01:00');
  const ligne = gs.ligneTableur(c, 'B-012', date, 'a'.repeat(64));
  assert.equal(ligne.length, 23);
  assert.equal(ligne[21], '');
  assert.equal(ligne[22], 'a'.repeat(64));
  assert.equal(ligne[0], date);
  assert.equal(ligne[1], 'B-012');
  assert.equal(ligne[2], "'=HACK()");
  assert.equal(ligne[3], "'0470 12 34 56"); // forcé en texte : garde le 0 initial
  assert.deepEqual([...ligne.slice(5, 11)], [1, 0, 0, 2, 0, 0]);
  assert.equal(ligne[11], 3);
  assert.equal(ligne[12], 115);
  assert.equal(ligne[13], 'Le 24/12 à Belle-Île');
  assert.equal(ligne[17], 'Liquide au retrait');
  assert.equal(ligne[18], 'Confirmée');
  assert.equal(ligne[19], false);
});

test('reponseSucces renvoie le récapitulatif de cette commande, sans virement', () => {
  const c = gs.validerCommande(commande({ paiement: 'virement' }), PARAMS, AVANT).commande;
  const r = gs.reponseSucces(c, 'B-003', PARAMS);
  assert.equal(r.ok, true);
  assert.equal(r.numero, 'B-003');
  assert.equal(r.total, 115);
  assert.equal(r.paiement, 'retrait');
  assert.equal('virement' in r, false);
});

test("emailClientHtml échappe le HTML, explique la validation par Manon, le paiement et le transport", () => {
  const p = { ...PARAMS, nomPatisserie: 'Les bûches de Manon' };
  const c = gs.validerCommande(
    commande({
      nom: '<b>Marie</b>',
      quantites: { 'passion-4': 4 },
      retrait: 'autre',
      dateSouhaitee: '2026-12-26',
      lieuSouhaite: 'Namur',
      paiement: 'virement',
    }),
    PARAMS,
    AVANT,
  ).commande;
  const html = gs.emailClientHtml(c, 'B-005', p);
  assert.ok(!html.includes('<b>Marie</b>'));
  assert.ok(html.includes('&lt;b&gt;Marie&lt;/b&gt;'));
  assert.ok(html.includes('B-005'));
  assert.ok(html.includes('26/12/2026'));
  assert.ok(html.includes('100,00'));
  assert.match(html, /Manon doit valider/);
  assert.match(html, /en liquide/);
  assert.match(html, /caisse ou un carton/);
  assert.ok(!/IBAN|virement/i.test(html));
});

test('validerCommande garde une clé anti-doublon valide et ignore les autres', () => {
  assert.equal(gs.validerCommande(commande({ cle: 'a1b2c3d4-e5f6' }), PARAMS, AVANT).commande.cle, 'a1b2c3d4-e5f6');
  assert.equal(gs.validerCommande(commande({ cle: '<script>' }), PARAMS, AVANT).commande.cle, '');
  assert.equal(gs.validerCommande(commande(), PARAMS, AVANT).commande.cle, '');
});

/* ---------- Modification et annulation ---------- */

const JETON = 'f'.repeat(64);
const PARAMS_EMAIL = {
  ...PARAMS,
  iban: 'BE00 1234',
  beneficiaire: 'Pâtisserie X',
  nomPatisserie: 'Pâtisserie X',
  clotureTexte: '12/12/2026 à 23:59',
  adresseSite: 'https://exemple.github.io/buches/',
};

function ligneExemple(surcharges = {}) {
  const { commande: c } = gs.validerCommande(
    commande({
      quantites: { 'passion-8': 2, 'douceur-4': 2 },
      retrait: 'autre',
      dateSouhaitee: '2026-12-27',
      lieuSouhaite: 'Namur',
      paiement: 'virement',
      ...surcharges,
    }),
    PARAMS,
    AVANT,
  );
  const ligne = [...gs.ligneTableur(c, 'B-007', new Date('2026-12-01T10:00:00+01:00'), JETON)];
  // Ce que le tableur renvoie à la relecture : texte sans apostrophe, date convertie.
  ligne[3] = '0470 12 34 56';
  ligne[14] = new Date('2026-12-27T00:00:00+01:00');
  return ligne;
}

test('lienModification ajoute la clé à l’adresse du site', () => {
  assert.equal(gs.lienModification('https://a.io/b/', JETON), `https://a.io/b/?modifier=${JETON}`);
  assert.equal(gs.lienModification('https://a.io/b/?x=1', JETON), `https://a.io/b/?x=1&modifier=${JETON}`);
});

test('jetonValide n’accepte que 64 caractères hexadécimaux', () => {
  assert.equal(gs.jetonValide(JETON), true);
  assert.equal(gs.jetonValide('abc'), false);
  assert.equal(gs.jetonValide(''), false);
  assert.equal(gs.jetonValide('g'.repeat(64)), false);
  assert.equal(gs.jetonValide(undefined), false);
});

test('trouverLigneParJeton retrouve la bonne ligne et ignore les vides', () => {
  const lignes = [ligneExemple(), ligneExemple()];
  lignes[0][22] = '';
  assert.equal(gs.trouverLigneParJeton(lignes, JETON), 1);
  assert.equal(gs.trouverLigneParJeton(lignes, 'e'.repeat(64)), -1);
  assert.equal(gs.trouverLigneParJeton(lignes, ''), -1);
});

test('commandeDepuisLigne relit une ligne du tableur', () => {
  const ligne = ligneExemple();
  ligne[19] = true;
  const c = gs.commandeDepuisLigne(ligne, (d) => d.toISOString().slice(0, 10));
  assert.equal(c.numero, 'B-007');
  assert.equal(c.nom, 'Marie Dupont');
  assert.equal(c.telephone, '0470 12 34 56');
  assert.equal(c.quantites['passion-8'], 2);
  assert.equal(c.quantites['douceur-4'], 2);
  assert.equal(c.quantites['intense-4'], 0);
  assert.equal(c.totalBuches, 4);
  assert.equal(c.retrait, 'autre');
  assert.equal(c.lieuSouhaite, 'Namur');
  assert.equal(c.paiement, 'retrait');
  assert.equal(c.statut, 'À confirmer');
  assert.equal(c.paye, true);
  assert.match(c.dateSouhaitee, /^2026-12-2[67]$/);
});

test('lignesStockDepuis exclut la commande en cours de modification', () => {
  const lignes = [ligneExemple(), ligneExemple()];
  const tout = gs.calculerRestant(STOCK, gs.lignesStockDepuis(lignes, -1));
  const horsPremiere = gs.calculerRestant(STOCK, gs.lignesStockDepuis(lignes, 0));
  assert.equal(tout['passion-8'], 26);
  assert.equal(horsPremiere['passion-8'], 28);
});

test('statutApresModification', () => {
  const ancienne = { retrait: 'autre', dateSouhaitee: '2026-12-27', lieuSouhaite: 'Namur', statut: 'Confirmée' };
  const pareil = { retrait: 'autre', dateSouhaitee: '2026-12-27', lieuSouhaite: 'Namur' };
  assert.equal(gs.statutApresModification(ancienne, pareil), 'Confirmée');
  assert.equal(gs.statutApresModification(ancienne, { ...pareil, dateSouhaitee: '2026-12-28' }), 'À confirmer');
  assert.equal(gs.statutApresModification(ancienne, { ...pareil, lieuSouhaite: 'Liège' }), 'À confirmer');
  assert.equal(gs.statutApresModification(ancienne, { retrait: 'standard', dateSouhaitee: '', lieuSouhaite: '' }), 'Confirmée');
  const standard = { retrait: 'standard', dateSouhaitee: '', lieuSouhaite: '', statut: 'Confirmée' };
  assert.equal(gs.statutApresModification(standard, pareil), 'À confirmer');
});

test('emailClientHtml contient le lien de modification et la date limite', () => {
  const c = gs.validerCommande(commande(), PARAMS, AVANT).commande;
  const lien = gs.lienModification(PARAMS_EMAIL.adresseSite, JETON);
  const html = gs.emailClientHtml(c, 'B-007', PARAMS_EMAIL, { type: 'nouvelle', lien });
  assert.ok(html.includes(lien));
  assert.ok(html.includes('12/12/2026 à 23:59'));
  assert.match(html, /Modifier ou annuler ma commande/);
  const modifiee = gs.emailClientHtml(c, 'B-007', PARAMS_EMAIL, { type: 'modifiee', lien });
  assert.match(modifiee, /modifiée/);
});

test('emailAnnulationHtml et notification d’annulation d’une commande payée', () => {
  const c = gs.validerCommande(commande({ nom: '<i>Marie</i>' }), PARAMS, AVANT).commande;
  const html = gs.emailAnnulationHtml(c, 'B-007', PARAMS_EMAIL);
  assert.match(html, /annulée/);
  assert.ok(html.includes('B-007'));
  assert.ok(!html.includes('<i>Marie</i>'));
  const notif = gs.emailNotificationHtml(c, 'B-007', { type: 'annulee', paye: true });
  assert.match(notif, /annulée/i);
  assert.match(notif, /déjà payée/);
});

test('listeEmails garde les adresses valides, séparées par virgule, point-virgule ou espace', () => {
  assert.deepEqual([...gs.listeEmails('a@b.be, c@d.com;e@f.org  x@')], ['a@b.be', 'c@d.com', 'e@f.org']);
  assert.deepEqual([...gs.listeEmails('')], []);
  assert.deepEqual([...gs.listeEmails(undefined)], []);
});

test('le petit format est affiché « 5 personnes » (identifiants inchangés)', () => {
  const c = gs.validerCommande(commande({ quantites: { 'passion-4': 1 } }), PARAMS, AVANT).commande;
  assert.equal(c.lignes[0].id, 'passion-4');
  assert.equal(c.lignes[0].format, '5 personnes');
  assert.ok(gs.ENTETES_COMMANDES.includes('Passion 5p'));
  assert.ok(!gs.ENTETES_COMMANDES.includes('Passion 4p'));
});

/* ---------- Formules de l'onglet Totaux ---------- */

function formulesDe(lignes) {
  return lignes.flat().filter((v) => String(v).startsWith('='));
}

test('lignesTotaux avec « ; » (tableur en français) : aucune virgule hors texte entre guillemets', () => {
  const lignes = gs.lignesTotaux(';');
  const formules = formulesDe(lignes);
  assert.ok(formules.length >= 30);
  for (const f of formules) {
    const sansTexte = f.replace(/"[^"]*"/g, '""');
    assert.ok(!sansTexte.includes(','), f);
  }
  assert.equal(lignes[1][2], '=VLOOKUP("prix.passion-4";\'Paramètres\'!$A:$B;2;FALSE)');
  assert.equal(lignes[1][5], '=MAX(0;D2-E2)');
});

test('lignesTotaux avec « , » (tableur en anglais)', () => {
  const lignes = gs.lignesTotaux(',');
  assert.equal(lignes[1][2], '=VLOOKUP("prix.passion-4",\'Paramètres\'!$A:$B,2,FALSE)');
  assert.equal(lignes[1][4], '=SUMIFS(Commandes!$F$2:$F,Commandes!$S$2:$S,"<>Annulée")');
  assert.equal(lignes.length, 16);
  assert.equal(lignes[0].length, 7);
});

test('separateurPourLocale : point-virgule pour les langues à virgule décimale', () => {
  assert.equal(gs.separateurPourLocale('fr_BE'), ';');
  assert.equal(gs.separateurPourLocale('fr'), ';');
  assert.equal(gs.separateurPourLocale('nl_BE'), ';');
  assert.equal(gs.separateurPourLocale('en_US'), ',');
  assert.equal(gs.separateurPourLocale('en_GB'), ',');
  assert.equal(gs.separateurPourLocale(''), ',');
});
