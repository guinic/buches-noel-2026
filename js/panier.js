// Logique pure du panier : aucun accès au DOM (testée dans tests/panier.test.mjs).
// Les règles reprennent celles du script (apps-script/Code.gs), qui reste l'autorité.

const FORMAT_EURO = new Intl.NumberFormat('fr-BE', { style: 'currency', currency: 'EUR' });

export function formatEuro(montant) {
  return FORMAT_EURO.format(montant);
}

export function totaux(quantites, prix) {
  let totalBuches = 0;
  let total = 0;
  for (const [id, q] of Object.entries(quantites)) {
    if (q > 0) {
      totalBuches += q;
      total += q * (prix[id] ?? 0);
    }
  }
  return { totalBuches, total };
}

export function peutChoisirAutre(totalBuches, seuil) {
  return totalBuches >= seuil;
}

export function retraitEffectif(choix, totalBuches, seuil) {
  return choix === 'autre' && peutChoisirAutre(totalBuches, seuil) ? 'autre' : 'standard';
}

export function bornerQuantite(q, restant) {
  const n = Math.floor(Number(q));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, Math.max(0, restant));
}

const FORMAT_DATE_HEURE = new Intl.DateTimeFormat('fr-BE', {
  timeZone: 'Europe/Brussels',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** '2026-12-12T22:59:00.000Z' → '12/12/2026 à 23:59' (heure de Bruxelles) */
export function dateHeureFr(iso) {
  const p = Object.fromEntries(FORMAT_DATE_HEURE.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} à ${p.hour}:${p.minute}`;
}

/** '2026-12-31' → '31/12/2026' */
export function dateFr(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso ?? '';
}

/**
 * Erreurs par champ, avant envoi. Objet vide si tout est correct.
 * @param {object} d  données du formulaire (même forme que le corps envoyé au script)
 * @param {{seuilAutre:number, datesAutre:{min:string,max:string}}} regles
 */
export function erreursFormulaire(d, regles) {
  const e = {};
  const { totalBuches } = totaux(d.quantites, {});
  if (totalBuches < 1) e.buches = 'Choisissez au moins une bûche.';

  const nom = (d.nom ?? '').trim();
  if (nom.length < 2) e.nom = 'Indiquez votre nom et prénom.';

  const tel = (d.telephone ?? '').trim();
  const chiffres = tel.replace(/\D/g, '');
  if (!/^[0-9+\s/.()-]+$/.test(tel) || chiffres.length < 9 || chiffres.length > 15) {
    e.telephone = 'Indiquez un numéro de téléphone valide, par exemple 0470 12 34 56.';
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((d.email ?? '').trim())) {
    e.email = 'Indiquez une adresse e-mail valide, par exemple nom@exemple.be.';
  }

  if ((d.remarque ?? '').length > 500) e.remarque = 'La remarque est trop longue (500 caractères maximum).';

  if (d.retrait === 'autre') {
    const { min, max } = regles.datesAutre;
    const date = d.dateSouhaitee ?? '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < min || date > max) {
      e.dateSouhaitee = `Choisissez une date entre le ${dateFr(min)} et le ${dateFr(max)}.`;
    }
    if ((d.lieuSouhaite ?? '').trim().length < 3) e.lieuSouhaite = 'Indiquez le lieu ou l’adresse souhaité.';
    if ((d.precisions ?? '').length > 500) e.precisions = 'Les précisions sont trop longues (500 caractères maximum).';
  }

  if (d.paiement !== 'retrait' && d.paiement !== 'virement') e.paiement = 'Choisissez un mode de paiement.';
  return e;
}
