import { CONFIG } from './config.js';
import { chargerEtat, envoyerCommande, chargerCommande, modifierCommande, annulerCommande, modeApercu } from './api.js';
import {
  totaux,
  peutChoisirAutre,
  retraitEffectif,
  bornerQuantite,
  formatEuro,
  dateFr,
  dateHeureFr,
  erreursFormulaire,
} from './panier.js';

const $ = (selecteur, racine = document) => racine.querySelector(selecteur);
const $$ = (selecteur, racine = document) => [...racine.querySelectorAll(selecteur)];

const PRODUITS = CONFIG.buches.flatMap((b) => b.formats.map((f) => ({ id: f.id, buche: b.nom, format: f.libelle })));
const PRODUIT = Object.fromEntries(PRODUITS.map((p) => [p.id, p]));
const SEUIL_PEU = 3;

const PARAMETRES_URL = new URLSearchParams(location.search);
const JETON_MODIFICATION = PARAMETRES_URL.get('modifier');

const etat = {
  serveur: null,
  quantites: Object.fromEntries(PRODUITS.map((p) => [p.id, 0])),
  envoiEnCours: false,
  cle: nouvelleCle(),
  modification: null, // { jeton, numero, paye } quand le client modifie une commande existante
};

const TEXTE_BOUTON = () => (etat.modification ? 'Enregistrer les modifications' : 'Envoyer ma commande');

/** Adresse d'une nouvelle commande (sans le lien de modification, en gardant le mode aperçu). */
function urlNouvelleCommande() {
  return location.pathname + (PARAMETRES_URL.has('apercu') ? '?apercu' : '');
}

/* ---------- utilitaires ---------- */

function nouvelleCle() {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function esc(texte) {
  return String(texte ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function pluriel(n, mot) {
  return `${n} ${mot}${n > 1 ? 's' : ''}`;
}

const seuil = () => etat.serveur?.seuilAutre ?? 4;
const restant = (id) => etat.serveur?.produits?.[id]?.restant ?? 0;
const prixParId = () => Object.fromEntries(PRODUITS.map((p) => [p.id, etat.serveur?.produits?.[p.id]?.prix ?? 0]));
const commandesOuvertes = () => Boolean(etat.serveur?.ok && etat.serveur.ouvert);

function texteContact() {
  const { telephone, email } = CONFIG.contact;
  if (!telephone && !email) return '';
  const morceaux = [];
  if (telephone) morceaux.push(`au <a href="tel:${esc(telephone.replace(/[^\d+]/g, ''))}">${esc(telephone)}</a>`);
  if (email) morceaux.push(`à <a href="mailto:${esc(email)}">${esc(email)}</a>`);
  return `Une question&nbsp;? Contactez-nous ${morceaux.join(' ou ')}.`;
}

/* ---------- rendu des bûches ---------- */

function htmlBuche(b, index) {
  const chargement = index === 0 ? '' : ' loading="lazy"';
  const formats = b.formats
    .map(
      (f) => `
      <li class="format" data-id="${f.id}">
        <div class="format__info">
          <span class="format__libelle">${esc(f.libelle)}</span>
          <span class="format__prix" data-prix>&nbsp;</span>
          <span class="format__stock" data-stock></span>
        </div>
        <div class="quantite">
          <button type="button" class="quantite__btn" data-action="moins" aria-label="Retirer une bûche ${esc(b.nom)}, ${esc(f.libelle)}" disabled>−</button>
          <input class="quantite__champ" type="number" inputmode="numeric" min="0" max="0" step="1" value="0"
                 id="q-${f.id}" aria-label="Nombre de bûches ${esc(b.nom)}, ${esc(f.libelle)}" disabled>
          <button type="button" class="quantite__btn" data-action="plus" aria-label="Ajouter une bûche ${esc(b.nom)}, ${esc(f.libelle)}" disabled>+</button>
        </div>
      </li>`,
    )
    .join('');

  return `
    <article class="buche" id="buche-${b.cle}" aria-labelledby="nom-${b.cle}">
      <div class="buche__entete">
        <h3 class="buche__nom" id="nom-${b.cle}">${esc(b.nom)}</h3>
        <p class="buche__accroche">${esc(b.accroche)}</p>
      </div>
      <div class="cadre">
        <figure class="cadre__vue">
          <div class="cadre__passe">
            <img src="${b.photo}" alt="${esc(b.altPhoto)}" width="535" height="580" decoding="async"${chargement}>
          </div>
          <figcaption>La bûche</figcaption>
        </figure>
        <figure class="cadre__vue">
          <div class="cadre__passe">
            <img src="${b.coupe}" alt="${esc(b.altCoupe)}" width="535" height="580" decoding="async"${chargement}>
          </div>
          <figcaption>La coupe</figcaption>
        </figure>
      </div>
      <div class="buche__details">
        <div class="buche__texte">
          <p class="buche__description">${esc(b.description)}</p>
          <p class="buche__allergenes">Allergènes&nbsp;: ${esc(b.allergenes)}</p>
        </div>
        <ul class="formats" aria-label="Formats de la bûche ${esc(b.nom)}">${formats}</ul>
      </div>
    </article>`;
}

function rendreBuches() {
  $('#liste-buches').innerHTML = CONFIG.buches.map((b, i) => htmlBuche(b, i)).join('');
}

function majFormat(id) {
  const ligne = $(`.format[data-id="${id}"]`);
  const r = restant(id);
  const q = etat.quantites[id];
  const actif = commandesOuvertes() && !etat.envoiEnCours;
  const epuise = etat.serveur?.ok && r === 0;
  const champ = $('input', ligne);

  if (etat.serveur?.ok) $('[data-prix]', ligne).textContent = formatEuro(etat.serveur.produits[id].prix);
  champ.max = String(r);
  if (document.activeElement !== champ || Number(champ.value) !== q) champ.value = String(q);
  champ.disabled = !actif || epuise;
  $('[data-action="moins"]', ligne).disabled = !actif || q <= 0;
  $('[data-action="plus"]', ligne).disabled = !actif || q >= r;

  let note = '';
  if (epuise) note = 'Épuisé';
  else if (etat.serveur?.ok && r <= SEUIL_PEU) note = `Plus que ${r}`;
  $('[data-stock]', ligne).textContent = note;
  ligne.classList.toggle('est-epuise', Boolean(epuise));
  ligne.classList.toggle('est-choisi', q > 0);
}

function majTousFormats() {
  PRODUITS.forEach((p) => majFormat(p.id));
}

function changerQuantite(id, valeur) {
  etat.quantites[id] = bornerQuantite(valeur, restant(id));
  majFormat(id);
  majRecap();
  majRetrait();
  effacerErreur('buches');
}

/* ---------- récapitulatif ---------- */

function htmlRecap() {
  const prix = prixParId();
  const { totalBuches, total } = totaux(etat.quantites, prix);
  if (!etat.serveur) {
    return document.body.classList.contains('est-indisponible')
      ? '<p class="recap__vide">Disponibilités momentanément indisponibles.</p>'
      : '<p class="recap__vide">Chargement des disponibilités…</p>';
  }
  if (totalBuches === 0) return '<p class="recap__vide">Aucune bûche pour l’instant.</p>';

  const lignes = PRODUITS.filter((p) => etat.quantites[p.id] > 0)
    .map((p) => {
      const q = etat.quantites[p.id];
      return `<li><span>${q} × ${esc(p.buche)}, ${esc(p.format)}</span><span>${formatEuro(q * prix[p.id])}</span></li>`;
    })
    .join('');

  const manque = seuil() - totalBuches;
  const indice =
    manque > 0
      ? `<p class="recap__indice">Encore ${pluriel(manque, 'bûche')} pour pouvoir demander une autre date ou un autre lieu.</p>`
      : '';

  return `
    <ul class="recap__lignes">${lignes}</ul>
    <p class="recap__total"><span>${pluriel(totalBuches, 'bûche')}</span><strong>${formatEuro(total)}</strong></p>
    ${indice}`;
}

function majRecap() {
  const html = htmlRecap();
  $$('[data-recap]').forEach((el) => (el.innerHTML = html));
  const { totalBuches, total } = totaux(etat.quantites, prixParId());
  $('#barre-nb').textContent = pluriel(totalBuches, 'bûche');
  $('#barre-montant').textContent = formatEuro(total);
  majBarreMobile();
}

let formulaireVisible = false;
function majBarreMobile() {
  const { totalBuches } = totaux(etat.quantites, {});
  const confirme = !$('#confirmation').hidden;
  $('#barre-mobile').hidden = totalBuches === 0 || formulaireVisible || confirme || !commandesOuvertes();
}

/* ---------- retrait ---------- */

function majRetrait() {
  const { totalBuches } = totaux(etat.quantites, {});
  const possible = peutChoisirAutre(totalBuches, seuil());
  $('#retrait-choix').hidden = !possible;
  $('#retrait-simple').hidden = possible;
  if (!possible) {
    $('input[name="retrait"][value="standard"]').checked = true;
  }
  const autre = $('input[name="retrait"][value="autre"]').checked;
  $('#retrait-autre').hidden = !(possible && autre);
}

function preparerRetrait() {
  $('#retrait-resume').textContent = `${CONFIG.retrait.resume}. ${CONFIG.retrait.conservation}`;
  $('#retrait-indice').textContent = `À partir de ${seuil()} bûches, vous pourrez demander une autre date ou un autre lieu.`;
  const dates = etat.serveur?.datesAutre;
  if (dates) {
    const champ = $('#champ-date');
    champ.min = dates.min;
    champ.max = dates.max;
    $('#aide-date').textContent = `Entre le ${dateFr(dates.min)} et le ${dateFr(dates.max)}.`;
  }
}

/* ---------- erreurs ---------- */

const CHAMP_ERREUR = {
  nom: '#champ-nom',
  telephone: '#champ-telephone',
  email: '#champ-email',
  remarque: '#champ-remarque',
  dateSouhaitee: '#champ-date',
  lieuSouhaite: '#champ-lieu',
  precisions: '#champ-precisions',
  retrait: 'input[name="retrait"]',
  paiement: 'input[name="paiement"]',
};

function effacerErreur(champ) {
  if (champ === 'buches') return;
  const zone = $(`#erreur-${champ}`);
  if (zone) zone.hidden = true;
  const el = CHAMP_ERREUR[champ] && $(CHAMP_ERREUR[champ]);
  if (el && el.type !== 'radio') el.removeAttribute('aria-invalid');
}

function afficherErreurs(erreurs) {
  Object.keys(CHAMP_ERREUR).forEach(effacerErreur);
  let premier = null;
  for (const [champ, message] of Object.entries(erreurs)) {
    if (champ === 'buches') continue;
    const zone = $(`#erreur-${champ}`);
    if (zone) {
      zone.textContent = message;
      zone.hidden = false;
    }
    const el = CHAMP_ERREUR[champ] && $(CHAMP_ERREUR[champ]);
    if (el) {
      if (el.type !== 'radio') el.setAttribute('aria-invalid', 'true');
      premier ??= el;
    }
  }
  return premier;
}

function messageEnvoi(texte) {
  const zone = $('#erreur-envoi');
  zone.innerHTML = texte;
  zone.hidden = !texte;
}

function messageGlobal(html, { bouton } = {}) {
  const zone = $('#message-global');
  zone.innerHTML = html + (bouton ? ` <button type="button" class="lien-bouton" data-reessayer>${bouton}</button>` : '');
  zone.hidden = !html;
}

/* ---------- lecture du formulaire ---------- */

function lireFormulaire() {
  const fd = new FormData($('#formulaire'));
  const val = (nom) => String(fd.get(nom) ?? '').trim();
  const { totalBuches } = totaux(etat.quantites, {});
  const retrait = retraitEffectif(val('retrait') || 'standard', totalBuches, seuil());
  return {
    nom: val('nom'),
    telephone: val('telephone'),
    email: val('email'),
    remarque: val('remarque'),
    quantites: { ...etat.quantites },
    retrait,
    dateSouhaitee: retrait === 'autre' ? val('dateSouhaitee') : '',
    lieuSouhaite: retrait === 'autre' ? val('lieuSouhaite') : '',
    precisions: retrait === 'autre' ? val('precisions') : '',
    paiement: val('paiement'),
    site: String(fd.get('site') ?? ''),
    cle: etat.cle,
  };
}

/* ---------- envoi ---------- */

function definirEnvoi(enCours) {
  etat.envoiEnCours = enCours;
  const bouton = $('#bouton-envoyer');
  bouton.disabled = enCours;
  bouton.setAttribute('aria-busy', String(enCours));
  bouton.textContent = enCours ? 'Envoi en cours…' : TEXTE_BOUTON();
  majTousFormats();
}

async function envoyer(evenement) {
  evenement.preventDefault();
  if (etat.envoiEnCours || !commandesOuvertes()) return;
  messageEnvoi('');

  const donnees = lireFormulaire();
  const erreurs = erreursFormulaire(donnees, {
    seuilAutre: seuil(),
    datesAutre: etat.serveur.datesAutre,
  });
  const premier = afficherErreurs(erreurs);
  if (Object.keys(erreurs).length) {
    if (erreurs.buches) {
      messageEnvoi('Choisissez au moins une bûche avant d’envoyer votre commande.');
      $('#buches').scrollIntoView({ block: 'start' });
      return;
    }
    messageEnvoi('Certains champs sont à compléter ou à corriger.');
    premier?.focus();
    return;
  }

  definirEnvoi(true);
  try {
    const reponse = etat.modification
      ? await modifierCommande({ ...donnees, jeton: etat.modification.jeton })
      : await envoyerCommande(donnees);
    if (reponse.ok) {
      afficherConfirmation(reponse, donnees);
      return;
    }
    traiterRefus(reponse);
  } catch {
    $('#bouton-envoyer').textContent = 'Réessayer l’envoi';
    messageEnvoi(
      etat.modification
        ? 'Les modifications n’ont pas pu être envoyées. Vérifiez votre connexion et cliquez sur « Réessayer l’envoi ».'
        : 'La commande n’a pas pu être envoyée. Vérifiez votre connexion et cliquez sur « Réessayer l’envoi ». ' +
            'Si elle était déjà partie, elle ne sera pas enregistrée deux fois.',
    );
    etat.envoiEnCours = false;
    $('#bouton-envoyer').disabled = false;
    majTousFormats();
    return;
  }
  definirEnvoi(false);
}

function traiterRefus(reponse) {
  if (reponse.code === 'STOCK' && reponse.restant) {
    for (const id of Object.keys(etat.serveur.produits)) {
      if (id in reponse.restant) etat.serveur.produits[id].restant = reponse.restant[id];
      etat.quantites[id] = bornerQuantite(etat.quantites[id], restant(id));
    }
    majTousFormats();
    majRecap();
    majRetrait();
    messageGlobal(esc(reponse.message));
    $('#message-global').scrollIntoView({ block: 'center' });
    return;
  }
  if (reponse.code === 'FERME') {
    etat.serveur.ouvert = false;
    if (etat.modification) bloquer(texteModificationsCloses());
    else appliquerFermeture();
    return;
  }
  if (reponse.code === 'INTROUVABLE' || reponse.code === 'ANNULEE') {
    bloquer(esc(reponse.message));
    return;
  }
  if (reponse.champs) {
    const premier = afficherErreurs(reponse.champs);
    premier?.focus();
  }
  messageEnvoi(esc(reponse.message || 'La commande n’a pas pu être enregistrée. Réessayez dans un instant.'));
}

/* ---------- confirmation ---------- */

function afficherConfirmation(r, donnees) {
  const lignes = r.lignes
    .map((l) => `<tr><td>${l.quantite} × ${esc(l.buche)}, ${esc(l.format)}</td><td>${formatEuro(l.sousTotal)}</td></tr>`)
    .join('');

  const retrait =
    r.retrait === 'autre'
      ? `<p>Vous avez demandé le <strong>${esc(dateFr(r.dateSouhaitee))}</strong>, à&nbsp;: ${esc(r.lieuSouhaite)}.</p>
         <p>Nous vous recontacterons pour confirmer la date et le lieu.</p>`
      : `<p>${esc(CONFIG.retrait.resume)}.</p><p>${esc(CONFIG.retrait.conservation)}</p>`;

  const paiement = r.virement
    ? `<dl class="virement">
         <div><dt>IBAN</dt><dd>${esc(r.virement.iban)}</dd></div>
         <div><dt>Bénéficiaire</dt><dd>${esc(r.virement.beneficiaire)}</dd></div>
         <div><dt>Montant</dt><dd>${formatEuro(r.total)}</dd></div>
         <div><dt>Communication</dt><dd>${esc(r.virement.communication)}</dd></div>
       </dl>
       ${
         r.statut === 'À confirmer'
           ? '<p>Merci d’attendre notre confirmation de date et de lieu avant d’effectuer le virement.</p>'
           : ''
       }`
    : '<p>À régler au retrait.</p>';

  const section = $('#confirmation');
  section.innerHTML = `
    <div class="confirmation__contenu">
      <h2 class="confirmation__titre" id="titre-confirmation">${
        r.modification ? 'Vos modifications sont enregistrées' : 'Merci, votre commande est enregistrée'
      }</h2>
      <p class="confirmation__numero">Commande <strong>${esc(r.numero)}</strong></p>
      <p>Un récapitulatif a été envoyé à <strong>${esc(donnees.email)}</strong>. Pensez à vérifier vos courriers indésirables.</p>
      <p>Vous pourrez encore la modifier ou l’annuler jusqu’au ${esc(dateHeureFr(etat.serveur.cloture))}, grâce au lien reçu par e-mail.</p>

      <table class="confirmation__table">
        <caption class="visuellement-cache">Détail de la commande</caption>
        <tbody>${lignes}</tbody>
        <tfoot><tr><th scope="row">${pluriel(r.totalBuches, 'bûche')}</th><td>${formatEuro(r.total)}</td></tr></tfoot>
      </table>

      <h3>${r.retrait === 'autre' ? 'Retrait ou livraison demandé' : 'Retrait'}</h3>
      ${retrait}

      <h3>${r.virement ? 'Paiement par virement' : 'Paiement'}</h3>
      ${paiement}

      <p class="confirmation__suite"><button type="button" class="bouton bouton--contour" data-nouvelle>Passer une autre commande</button></p>
    </div>`;

  montrerEcranFinal(section);
}

function montrerEcranFinal(section) {
  $('#page').hidden = true;
  section.hidden = false;
  majBarreMobile();
  section.focus();
  section.scrollIntoView({ block: 'start' });
}

function afficherAnnulation(numero) {
  const section = $('#confirmation');
  const email = $('#champ-email').value;
  section.innerHTML = `
    <div class="confirmation__contenu">
      <h2 class="confirmation__titre" id="titre-confirmation">Votre commande <span class="numero">${esc(numero)}</span> est annulée</h2>
      <p>Un e-mail de confirmation a été envoyé à <strong>${esc(email)}</strong>.</p>
      ${
        etat.modification?.paye
          ? '<p>Comme elle était déjà réglée, nous reviendrons vers vous pour le remboursement.</p>'
          : ''
      }
      <p class="confirmation__suite"><button type="button" class="bouton bouton--contour" data-nouvelle>Passer une nouvelle commande</button></p>
    </div>`;
  montrerEcranFinal(section);
}

/* ---------- modification d'une commande existante ---------- */

function texteModificationsCloses() {
  const numero = etat.modification?.numero ?? etat.serveur?.commande?.numero ?? '';
  const quand = etat.serveur?.cloture ? ` depuis le ${esc(dateHeureFr(etat.serveur.cloture))}` : '';
  const contact = texteContact();
  return `Les modifications de la commande ${esc(numero)} sont closes${quand}.${contact ? ` ${contact}` : ''}`;
}

/** Remplace le formulaire par un message (lien invalide, commande annulée, modifications closes). */
function bloquer(html) {
  document.body.classList.add('est-bloque');
  $('#bandeau-modification').hidden = true;
  messageGlobal(`${html} <a href="${esc(urlNouvelleCommande())}">Passer une nouvelle commande</a>.`);
  majTousFormats();
  majBarreMobile();
}

function preremplir(c) {
  for (const p of PRODUITS) etat.quantites[p.id] = bornerQuantite(c.quantites[p.id] ?? 0, restant(p.id));
  const champs = {
    '#champ-nom': c.nom,
    '#champ-telephone': c.telephone,
    '#champ-email': c.email,
    '#champ-remarque': c.remarque,
    '#champ-date': c.dateSouhaitee,
    '#champ-lieu': c.lieuSouhaite,
    '#champ-precisions': c.precisions,
  };
  for (const [selecteur, valeur] of Object.entries(champs)) $(selecteur).value = valeur ?? '';
  const paiement = $(`input[name="paiement"][value="${c.paiement}"]`);
  if (paiement) paiement.checked = true;
  $(`input[name="retrait"][value="${c.retrait === 'autre' ? 'autre' : 'standard'}"]`).checked = true;
}

function entrerEnModification(reponse) {
  const c = reponse.commande;
  etat.modification = { jeton: JETON_MODIFICATION, numero: c.numero, paye: c.paye };
  document.title = `Modifier la commande ${c.numero} : Bûches de Noël 2026`;
  preremplir(c);

  const bandeau = $('#bandeau-modification');
  bandeau.innerHTML = `
    <p class="bandeau-modif__titre">Vous modifiez la commande ${esc(c.numero)}</p>
    <p>Changez ce que vous souhaitez puis cliquez sur « Enregistrer les modifications » en bas de page.
       Vous pouvez aussi annuler la commande. C’est possible jusqu’au ${esc(dateHeureFr(reponse.cloture))}.</p>
    ${
      c.paye
        ? '<p><strong>Cette commande est déjà réglée.</strong> Si le montant change ou si vous l’annulez, nous reviendrons vers vous pour le complément ou le remboursement.</p>'
        : ''
    }`;
  bandeau.hidden = false;

  $('#bouton-envoyer').textContent = TEXTE_BOUTON();
  $('#envoi-note').textContent = 'Vous recevrez un e-mail avec le nouveau récapitulatif.';
  $('[data-numero]').textContent = c.numero;
  $('#zone-annuler').hidden = false;
}

function ouvrirAnnulation(ouvrir) {
  $('#annulation').hidden = !ouvrir;
  $('#bouton-annuler').hidden = ouvrir;
  $('#erreur-annulation').hidden = true;
  (ouvrir ? $('#titre-annulation') : $('#bouton-annuler')).focus();
}

async function confirmerAnnulation() {
  const oui = $('#annulation-oui');
  const non = $('#annulation-non');
  const erreur = $('#erreur-annulation');
  oui.disabled = non.disabled = true;
  oui.textContent = 'Annulation en cours…';
  erreur.hidden = true;
  try {
    const r = await annulerCommande(etat.modification.jeton);
    if (r.ok) {
      afficherAnnulation(r.numero);
      return;
    }
    if (r.code === 'FERME') {
      bloquer(texteModificationsCloses());
      return;
    }
    if (r.code === 'INTROUVABLE') {
      bloquer(esc(r.message));
      return;
    }
    erreur.textContent = r.message || 'L’annulation n’a pas pu être enregistrée. Réessayez dans un instant.';
  } catch {
    erreur.textContent = 'L’annulation n’a pas pu être envoyée. Vérifiez votre connexion et réessayez.';
  }
  erreur.hidden = false;
  oui.disabled = non.disabled = false;
  oui.textContent = 'Oui, annuler la commande';
}

/* ---------- états de la page ---------- */

function appliquerFermeture() {
  document.body.classList.add('est-ferme');
  $('.entete__intro').textContent = 'Trois bûches de pâtissier, en format 4 ou 8 personnes. Les commandes sont closes pour cette année.';
  messageGlobal('Les commandes de bûches sont closes pour cette année. Merci pour votre intérêt&nbsp;!');
  majTousFormats();
  majBarreMobile();
}

async function demarrer() {
  document.body.classList.add('est-chargement');
  messageGlobal('');
  try {
    etat.serveur = JETON_MODIFICATION ? await chargerCommande(JETON_MODIFICATION) : await chargerEtat();
  } catch {
    etat.serveur = { ok: false };
  }
  document.body.classList.remove('est-chargement');

  if (!etat.serveur.ok && etat.serveur.code === 'INTROUVABLE') {
    etat.serveur = null;
    bloquer(esc('Ce lien de modification n’est pas valide. Vérifiez qu’il est complet, ou contactez-nous.'));
    majRecap();
    return;
  }

  if (!etat.serveur.ok) {
    document.body.classList.add('est-indisponible');
    const contact = texteContact();
    messageGlobal(
      `Les disponibilités n’ont pas pu être chargées. Vérifiez votre connexion puis réessayez.${contact ? ` ${contact}` : ''}`,
      { bouton: 'Réessayer' },
    );
    etat.serveur = null;
    majTousFormats();
    majRecap();
    return;
  }

  document.body.classList.remove('est-indisponible');
  preparerRetrait();

  const commande = etat.serveur.commande;
  if (commande && !etat.serveur.modifiable) {
    if (commande.statut === 'Annulée') bloquer(`La commande ${esc(commande.numero)} a été annulée.`);
    else bloquer(texteModificationsCloses());
    majRecap();
    return;
  }
  if (commande) entrerEnModification(etat.serveur);

  majTousFormats();
  majRecap();
  majRetrait();
  if (!etat.serveur.ouvert) appliquerFermeture();
}

/* ---------- événements ---------- */

function brancherEvenements() {
  const liste = $('#liste-buches');

  liste.addEventListener('click', (e) => {
    const bouton = e.target.closest('[data-action]');
    if (bouton) {
      const id = bouton.closest('.format').dataset.id;
      changerQuantite(id, etat.quantites[id] + (bouton.dataset.action === 'plus' ? 1 : -1));
    }
  });

  liste.addEventListener('change', (e) => {
    if (e.target.matches('.quantite__champ')) changerQuantite(e.target.closest('.format').dataset.id, e.target.value);
  });
  liste.addEventListener('input', (e) => {
    if (e.target.matches('.quantite__champ') && e.target.value !== '') {
      changerQuantite(e.target.closest('.format').dataset.id, e.target.value);
    }
  });

  const formulaire = $('#formulaire');
  formulaire.addEventListener('submit', envoyer);
  formulaire.addEventListener('input', (e) => {
    if (e.target.name) effacerErreur(e.target.name);
  });
  formulaire.addEventListener('change', (e) => {
    if (e.target.name === 'retrait') majRetrait();
    if (e.target.name) effacerErreur(e.target.name);
  });

  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-reessayer]')) demarrer();
    if (e.target.closest('[data-nouvelle]')) location.href = urlNouvelleCommande();
  });

  $('#bouton-annuler').addEventListener('click', () => ouvrirAnnulation(true));
  $('#annulation-non').addEventListener('click', () => ouvrirAnnulation(false));
  $('#annulation-oui').addEventListener('click', confirmerAnnulation);

  // La barre mobile se cache quand le formulaire est à l'écran, pour ne pas masquer le bouton d'envoi.
  new IntersectionObserver(
    (entrees) => {
      formulaireVisible = entrees.some((x) => x.isIntersecting);
      majBarreMobile();
    },
    { rootMargin: '0px 0px -20% 0px' },
  ).observe(formulaire);
}

/* ---------- lancement ---------- */

if (modeApercu) $('#bandeau-apercu').hidden = false;
const contact = texteContact();
if (contact) {
  $('#pied-contact').innerHTML = contact;
  $('#pied-contact').hidden = false;
}
rendreBuches();
preparerRetrait();
majRecap();
majRetrait();
brancherEvenements();
demarrer();
