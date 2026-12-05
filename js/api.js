// Communication avec le script Google (ou le faux serveur en aperçu).
import { CONFIG } from './config.js?v=20261205-2';
import * as mock from './mock.js?v=20261205-2';

const DELAI_MS = 45000; // le script peut mettre quelques secondes au premier appel

async function appeler(url, options = {}) {
  const controleur = new AbortController();
  const minuterie = setTimeout(() => controleur.abort(), DELAI_MS);
  try {
    const reponse = await fetch(url, { ...options, redirect: 'follow', signal: controleur.signal });
    if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
    return await reponse.json();
  } finally {
    clearTimeout(minuterie);
  }
}

function poster(corps) {
  // text/plain évite la requête préalable CORS, que Apps Script ne gère pas.
  return appeler(CONFIG.scriptUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(corps),
  });
}

// Aperçu : pas d'URL configurée, ou « ?apercu » dans l'adresse (pour tester sans rien enregistrer).
export const modeApercu = !CONFIG.scriptUrl || new URLSearchParams(location.search).has('apercu');

export function chargerEtat() {
  if (modeApercu) return mock.chargerEtat();
  return appeler(`${CONFIG.scriptUrl}?action=etat`);
}

export function envoyerCommande(data) {
  if (modeApercu) return mock.envoyerCommande(data);
  return poster(data);
}

export function chargerCommande(jeton) {
  if (modeApercu) return mock.chargerCommande(jeton);
  return appeler(`${CONFIG.scriptUrl}?action=commande&jeton=${encodeURIComponent(jeton)}`);
}

export function modifierCommande(data) {
  if (modeApercu) return mock.modifierCommande(data);
  return poster({ ...data, action: 'modifier' });
}

export function annulerCommande(jeton) {
  if (modeApercu) return mock.annulerCommande(jeton);
  return poster({ action: 'annuler', jeton });
}
