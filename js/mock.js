// Faux serveur pour l'aperçu local (utilisé quand CONFIG.scriptUrl est vide).
// Même contrat que apps-script/Code.gs. Rien n'est enregistré.
//
// Scénarios via l'adresse : ?demo=epuise | stock | reseau | ferme | indispo

const demo = new URLSearchParams(location.search).get('demo');
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

const PRODUITS = {
  'passion-4': ['Passion', '4 personnes'],
  'passion-8': ['Passion', '8 personnes'],
  'intense-4': ['Intense', '4 personnes'],
  'intense-8': ['Intense', '8 personnes'],
  'douceur-4': ['Douceur', '4 personnes'],
  'douceur-8': ['Douceur', '8 personnes'],
};
const prix = { 'passion-4': 25, 'passion-8': 45, 'intense-4': 25, 'intense-8': 45, 'douceur-4': 25, 'douceur-8': 45 };
const restant = { 'passion-4': 10, 'passion-8': 30, 'intense-4': 10, 'intense-8': 30, 'douceur-4': 10, 'douceur-8': 30 };
if (demo === 'epuise') {
  restant['passion-4'] = 0;
  restant['intense-8'] = 2;
}
let dernierNumero = 11;
const dejaRecues = new Map();

function etat() {
  return {
    ok: true,
    ouvert: demo !== 'ferme',
    cloture: '2026-12-12T22:59:00.000Z',
    seuilAutre: 4,
    datesAutre: { min: '2026-12-19', max: '2026-12-31' },
    produits: Object.fromEntries(Object.keys(prix).map((id) => [id, { prix: prix[id], restant: restant[id] }])),
  };
}

export async function chargerEtat() {
  await attendre(400);
  if (demo === 'indispo') return { ok: false, code: 'ERREUR', message: 'Le service de commande est momentanément indisponible.' };
  return etat();
}

export async function envoyerCommande(data) {
  await attendre(900);
  if (demo === 'reseau') throw new TypeError('Failed to fetch');
  if (dejaRecues.has(data.cle)) return dejaRecues.get(data.cle);
  if (demo === 'ferme') return { ok: false, code: 'FERME', message: 'Les commandes sont clôturées.' };

  if (demo === 'stock') {
    // Simule quelqu'un qui a commandé juste avant : il reste une bûche de moins que demandé.
    const id = Object.keys(data.quantites).find((k) => data.quantites[k] > 0);
    restant[id] = Math.max(0, data.quantites[id] - 1);
    return {
      ok: false,
      code: 'STOCK',
      message:
        'Désolé, une partie de votre sélection vient d’être commandée par quelqu’un d’autre. Les quantités ont été ajustées au stock disponible : vérifiez votre commande et renvoyez-la.',
      restant: { ...restant },
    };
  }

  const lignes = Object.entries(data.quantites)
    .filter(([, q]) => q > 0)
    .map(([id, q]) => ({ id, buche: PRODUITS[id][0], format: PRODUITS[id][1], quantite: q, prix: prix[id], sousTotal: q * prix[id] }));
  lignes.forEach((l) => (restant[l.id] -= l.quantite));
  const numero = `B-${String(++dernierNumero).padStart(3, '0')}`;
  const reponse = {
    ok: true,
    numero,
    lignes,
    totalBuches: lignes.reduce((s, l) => s + l.quantite, 0),
    total: lignes.reduce((s, l) => s + l.sousTotal, 0),
    statut: data.retrait === 'autre' ? 'À confirmer' : 'Confirmée',
    retrait: data.retrait,
    dateSouhaitee: data.dateSouhaitee,
    lieuSouhaite: data.lieuSouhaite,
    paiement: data.paiement,
    virement:
      data.paiement === 'virement'
        ? { iban: 'BE00 0000 0000 0000', beneficiaire: 'À compléter', communication: `Bûches ${numero}` }
        : null,
  };
  dejaRecues.set(data.cle, reponse);
  return reponse;
}

// ---------- Modification et annulation (aperçu) ----------
// ?modifier=demo | payee | annulee | ferme | inconnu   (ajouter &apercu si une URL de script est configurée)

const COMMANDE_DEMO = {
  numero: 'B-007',
  nom: 'Marie Dupont',
  telephone: '0470 12 34 56',
  email: 'marie@example.com',
  remarque: '',
  quantites: { 'passion-4': 0, 'passion-8': 2, 'intense-4': 1, 'intense-8': 0, 'douceur-4': 1, 'douceur-8': 0 },
  totalBuches: 4,
  total: 140,
  retrait: 'autre',
  dateSouhaitee: '2026-12-27',
  lieuSouhaite: 'Rue des Lilas 3, 5000 Namur',
  precisions: '',
  paiement: 'virement',
  statut: 'Confirmée',
  paye: false,
};

export async function chargerCommande(jeton) {
  await attendre(400);
  const scenarios = {
    demo: { paye: false },
    payee: { paye: true },
    annulee: { statut: 'Annulée' },
    ferme: {},
  };
  if (!(jeton in scenarios)) {
    return { ok: false, code: 'INTROUVABLE', message: 'Ce lien de modification n’est pas valide. Vérifiez qu’il est complet, ou contactez-nous.' };
  }
  const commande = { ...COMMANDE_DEMO, ...scenarios[jeton] };
  const reponse = { ...etat(), commande };
  if (jeton === 'ferme') reponse.ouvert = false;
  reponse.modifiable = reponse.ouvert && commande.statut !== 'Annulée';
  return reponse;
}

export async function modifierCommande(data) {
  await attendre(900);
  if (demo === 'reseau') throw new TypeError('Failed to fetch');
  const lignes = Object.entries(data.quantites)
    .filter(([, q]) => q > 0)
    .map(([id, q]) => ({ id, buche: PRODUITS[id][0], format: PRODUITS[id][1], quantite: q, prix: prix[id], sousTotal: q * prix[id] }));
  const numero = COMMANDE_DEMO.numero;
  return {
    ok: true,
    modification: true,
    numero,
    lignes,
    totalBuches: lignes.reduce((s, l) => s + l.quantite, 0),
    total: lignes.reduce((s, l) => s + l.sousTotal, 0),
    statut: data.retrait === 'autre' ? 'À confirmer' : 'Confirmée',
    retrait: data.retrait,
    dateSouhaitee: data.dateSouhaitee,
    lieuSouhaite: data.lieuSouhaite,
    paiement: data.paiement,
    virement:
      data.paiement === 'virement'
        ? { iban: 'BE00 0000 0000 0000', beneficiaire: 'À compléter', communication: `Bûches ${numero}` }
        : null,
  };
}

export async function annulerCommande() {
  await attendre(700);
  if (demo === 'reseau') throw new TypeError('Failed to fetch');
  return { ok: true, annulee: true, numero: COMMANDE_DEMO.numero };
}
