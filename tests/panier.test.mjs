import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  totaux,
  bornerQuantite,
  formatEuro,
  erreursFormulaire,
} from '../js/panier.js';

const PRIX = { 'passion-4': 25, 'intense-8': 45 };
const REGLES = { datesAutre: { min: '2026-12-19', max: '2026-12-31' } };

function donnees(surcharges = {}) {
  return {
    nom: 'Marie Dupont',
    telephone: '0470 12 34 56',
    email: 'marie@example.com',
    remarque: '',
    quantites: { 'passion-4': 1 },
    retrait: 'standard',
    dateSouhaitee: '',
    lieuSouhaite: '',
    precisions: '',
    paiement: 'retrait',
    ...surcharges,
  };
}

test('totaux additionne bûches et montants', () => {
  assert.deepEqual(totaux({ 'passion-4': 2, 'intense-8': 1 }, PRIX), { totalBuches: 3, total: 95 });
  assert.deepEqual(totaux({}, PRIX), { totalBuches: 0, total: 0 });
});


test('bornerQuantite reste entre 0 et le stock restant', () => {
  assert.equal(bornerQuantite(5, 3), 3);
  assert.equal(bornerQuantite(-1, 3), 0);
  assert.equal(bornerQuantite('2', 3), 2);
  assert.equal(bornerQuantite('abc', 3), 0);
  assert.equal(bornerQuantite(2.7, 3), 2);
  assert.equal(bornerQuantite(1, 0), 0);
});

test('formatEuro au format belge', () => {
  assert.match(formatEuro(95), /^95,00\s€$/);
  assert.match(formatEuro(1250), /^1\s?250,00\s€$/);
});

test('erreursFormulaire : commande correcte → aucune erreur', () => {
  assert.deepEqual(erreursFormulaire(donnees(), REGLES), {});
});

test('erreursFormulaire : champs manquants', () => {
  const e = erreursFormulaire(donnees({ nom: '', telephone: '123', email: 'x@', quantites: {} }), REGLES);
  assert.ok(e.nom && e.telephone && e.email && e.buches);
  assert.equal('paiement' in e, false);
});

test('erreursFormulaire : autre date hors plage et lieu vide', () => {
  const e = erreursFormulaire(
    donnees({ quantites: { 'passion-4': 4 }, retrait: 'autre', dateSouhaitee: '2026-12-18', lieuSouhaite: '' }),
    REGLES,
  );
  assert.ok(e.dateSouhaitee);
  assert.ok(e.lieuSouhaite);
});

test('dateHeureFr affiche la date de clôture à l’heure de Bruxelles', async () => {
  const { dateHeureFr } = await import('../js/panier.js');
  assert.equal(dateHeureFr('2026-12-12T22:59:00.000Z'), '12/12/2026 à 23:59');
});

test('erreursFormulaire : autre date possible dès 1 bûche', () => {
  const e = erreursFormulaire(
    donnees({ quantites: { 'passion-4': 1 }, retrait: 'autre', dateSouhaitee: '2026-12-27', lieuSouhaite: 'Namur' }),
    REGLES,
  );
  assert.deepEqual(e, {});
});

test('jourFr donne le jour de clôture en toutes lettres, heure de Bruxelles', async () => {
  const { jourFr } = await import('../js/panier.js');
  assert.equal(jourFr('2026-12-12T22:59:00.000Z'), 'samedi 12 décembre');
  assert.equal(jourFr('2026-12-12T23:30:00.000Z'), 'dimanche 13 décembre');
});
