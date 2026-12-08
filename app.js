/* Le Bon Compte — interface hébergée sur GitHub Pages.
   Les données vivent dans ton Google Sheet (via l'API Apps Script). Une copie est gardée dans
   l'appareil : sans réseau, tu continues à consulter et modifier, puis tout se synchronise au retour. */
'use strict';
var VERSION = 'v3.0.0';
var PALETTE = ['#FFADAD', '#FFD6A5', '#FDFFB6', '#CAFFBF', '#9BF6FF', '#A0C4FF', '#BDB2FF', '#FFC6FF', '#D4A5A5', '#A5D4D4'];
var MAX_PIN_ESSAIS = 5;
var $ = function (id) { return document.getElementById(id); };

/* ============================================================
   Utilitaires
   ============================================================ */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
}
function norm(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); }
function couleurSure(c) { return /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : '#3b82f6'; }
function euros(c) { return (c / 100).toFixed(2) + ' €'; }
function dateFr(ts) { return ts ? new Date(ts).toLocaleDateString('fr-FR') : ''; }
function dateIso(s) { var p = String(s).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : s; }
function nouvelId() { return 'PROJET_' + Date.now(); }
function genererMdp() {
  var a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', sp = '!@#$%&*?+=-_';
  var t = new Uint32Array(10);
  if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(t); else for (var i = 0; i < 10; i++) t[i] = Math.floor(Math.random() * 4e9);
  var c = Array.from(t).map(function (n) { return a[n % a.length]; });
  c[2 + (t[8] % 6)] = sp[t[9] % sp.length];
  return c.join('');
}
var cryptoOk = !!(window.crypto && crypto.subtle);
function sha256Hex(s) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(function (buf) {
    return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  });
}

/* ============================================================
   Stockage local
   ============================================================ */
var LS_TOKEN = 'lbc_token', LS_EXP = 'lbc_exp', LS_USER = 'lbc_user', LS_PIN = 'lbc_pin', LS_PINFAILS = 'lbc_pinfails',
    LS_DIRTY = 'lbc_dirty', LS_PROJETS = 'lbc_projets_v3', LS_API = 'lbc_api_url', LS_DEVICE = 'lbc_device',
    LS_ELEV = 'lbc_elev', LS_BASEIDS = 'lbc_baseids';
var stockageOk = true, memoire = {};
try { localStorage.setItem('lbc_t', '1'); localStorage.removeItem('lbc_t'); } catch (e) { stockageOk = false; }
function lsGet(k, def) {
  if (def === undefined) def = null;
  try { var v = stockageOk ? localStorage.getItem(k) : (k in memoire ? memoire[k] : null); return v === null ? def : JSON.parse(v); } catch (e) { return def; }
}
function lsSet(k, v) {
  var s = JSON.stringify(v);
  try { if (stockageOk) localStorage.setItem(k, s); else memoire[k] = s; return true; } catch (e) { memoire[k] = s; return false; }
}
function lsDel(k) { try { if (stockageOk) localStorage.removeItem(k); delete memoire[k]; } catch (e) {} }
function idAppareil() {
  var d = lsGet(LS_DEVICE);
  if (!d) { d = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'd' + Date.now() + Math.random().toString(36).slice(2); lsSet(LS_DEVICE, d); }
  return d;
}
function apiUrl() { return (lsGet(LS_API) || (window.LBC_CONFIG && window.LBC_CONFIG.API_URL) || '').trim(); }

/* ============================================================
   Projets (copie locale)
   ============================================================ */
function normaliser(p) {
  var d = p.detailsBudget || {};
  return {
    id: String(p.id || p.idBudget || nouvelId()),
    titre: String(p.titre != null ? p.titre : (d.titre || 'Projet sans titre')),
    dateDebut: String(p.dateDebut != null ? p.dateDebut : (d.dateDebut || '')),
    dateFin: String(p.dateFin != null ? p.dateFin : (d.dateFin || '')),
    notes: String(p.notes != null ? p.notes : (d.notesObs || '')),
    statut: p.statut === 'cloture' ? 'cloture' : 'ouvert',
    creePar: String(p.creePar || ''), clotureLe: Number(p.clotureLe) || 0, clotureePar: String(p.clotureePar || ''),
    modifieLe: Number(p.modifieLe) || 0,
    acces: Array.isArray(p.acces) ? p.acces.map(String) : [],
    viaAdmin: !!p.viaAdmin,   // projet chargé uniquement grâce au mode administrateur temporaire : retiré à la fin
    accesEnAttente: Array.isArray(p.accesEnAttente) ? p.accesEnAttente.map(String) : null,   // affectation choisie à la création, à envoyer une fois le projet sur le serveur
    amis: (p.amis || []).map(function (a) { return { nom: String(a.nom), couleur: couleurSure(a.couleur) }; }),
    depenses: (p.depenses || []).map(function (x) {
      return { description: String(x.description || ''), montant: Number(x.montant) || 0, payePar: String(x.payePar || ''),
               partagePar: Array.isArray(x.partagePar) ? x.partagePar.map(String) : [] };
    }),
    remboursements: (p.remboursements || []).map(function (r) {
      return { payeur: String(r.payeur || ''), receveur: String(r.receveur || ''), montant: Number(r.montant) || 0, description: String(r.description || '') };
    })
  };
}
function versPaquet(p) {
  return { idBudget: p.id, detailsBudget: { titre: p.titre, dateDebut: p.dateDebut, dateFin: p.dateFin, notesObs: p.notes },
    amis: p.amis, depenses: p.depenses, remboursements: p.remboursements, modifieLe: p.modifieLe,
    statut: p.statut, creePar: p.creePar, clotureLe: p.clotureLe, clotureePar: p.clotureePar };
}
var projets = (lsGet(LS_PROJETS, []) || []).map(normaliser);
function sauverProjets() { lsSet(LS_PROJETS, projets); }
function listeDirty() { return lsGet(LS_DIRTY, []); }
function marquerDirty(id) { var d = listeDirty(); if (d.indexOf(id) === -1) { d.push(id); lsSet(LS_DIRTY, d); } }
function retirerDirty(id) { lsSet(LS_DIRTY, listeDirty().filter(function (x) { return x !== id; })); }
function purgerDonneesLocales() { projets = []; lsDel(LS_PROJETS); lsDel(LS_DIRTY); }

var utilisateur = null, mdpSession = null, compteSetup = false;
var idActuel = null, vueActuelle = 'dashboard', indexDepEdit = -1, indexRembEdit = -1;
var adminOnglet = 'users', adminUsers = [], adminLogs = [];
function projet() { return projets.find(function (p) { return p.id === idActuel; }) || null; }
function ferme() { var p = projet(); return !!p && p.statut === 'cloture'; }
function estAdmin() { return !!utilisateur && utilisateur.role === 'admin'; }
function accesAffiches(p) { return p.accesEnAttente || p.acces || []; }
function peutRouvrir() { var p = projet(); return !!utilisateur && !!p && (estAdmin() || !p.creePar || p.creePar === utilisateur.identifiant); }
/** À appeler après toute modification du projet actif : enregistre localement puis synchronise. */
function touche() {
  var p = projet(); if (!p) return;
  p.modifieLe = Math.max(Date.now(), p.modifieLe + 1);
  sauverProjets(); marquerDirty(p.id); majStatut(); synchroniser();
}

/* ============================================================
   Fenêtres modales
   ============================================================ */
function modale(o) {
  return new Promise(function (resolve) {
    $('modaleTitre').textContent = o.titre;
    var zone = $('modaleCorps'); zone.innerHTML = '';
    if (o.message) { var p = document.createElement('p'); p.textContent = o.message; zone.appendChild(p); }
    if (o.noeud) zone.appendChild(o.noeud);
    var input = null;
    if (o.champ) {
      input = document.createElement('input'); input.type = o.champ.type || 'text'; input.value = o.champ.valeur || '';
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') $('modaleOk').click(); });
      zone.appendChild(input); setTimeout(function () { input.focus(); input.select(); }, 100);
    }
    $('modaleAnnuler').classList.toggle('cache', !o.annuler);
    $('modaleOk').textContent = o.ok || 'OK';
    $('modale').classList.remove('cache');
    function fin(r) { $('modale').classList.add('cache'); resolve(r); }
    $('modaleOk').onclick = function () { fin({ ok: true, valeur: input ? input.value : null }); };
    $('modaleAnnuler').onclick = function () { fin({ ok: false, valeur: null }); };
  });
}
function afficherModale(titre, message) { return modale({ titre: titre, message: message }); }
function confirmer(titre, message, ok) { return modale({ titre: titre, message: message, annuler: true, ok: ok || 'Confirmer' }).then(function (r) { return r.ok; }); }
function saisir(titre, message, valeur) { return modale({ titre: titre, message: message, champ: { valeur: valeur || '' }, annuler: true }).then(function (r) { return r.ok ? r.valeur : null; }); }
function saisirSecret(titre, message) { return modale({ titre: titre, message: message, champ: { type: 'password' }, annuler: true, ok: 'Valider' }).then(function (r) { return r.ok ? r.valeur : null; }); }
function gererErreur(e) {
  var m = String((e && e.message) || e).replace(/^Error:\s*/, '');
  if (m === 'HORS_LIGNE') afficherModale('Connexion requise', 'Cette action nécessite une connexion au serveur.');
  else if (m.indexOf('AUTH') !== -1) { /* déjà géré par sessionExpiree() */ }
  else if (m.indexOf('ADMIN') !== -1) afficherModale('Accès refusé', 'Action réservée aux administrateurs.');
  else afficherModale('Erreur', m);
}

/* ============================================================
   Appels au serveur (Apps Script) + synchronisation
   ============================================================ */
/** Distingue « pas de réseau » de « Google répond mais bloque la requête » (réponse opaque en no-cors). */
async function sonderServeur(url) {
  var c = new AbortController(), t = setTimeout(function () { c.abort(); }, 10000);
  try { await fetch(url, { mode: 'no-cors', cache: 'no-store', signal: c.signal }); return 'joignable'; }
  catch (e) { return 'injoignable'; }
  finally { clearTimeout(t); }
}
/** Appel brut : renvoie data, ou lève Error('HORS_LIGNE') (réseau) / Error(message serveur). */
async function appelBrut(fn, args) {
  var url = apiUrl();
  if (!url) throw new Error("Adresse du serveur non configurée (écran de connexion > Serveur).");
  if (!navigator.onLine) throw new Error('HORS_LIGNE');
  var ctrl = new AbortController(), minuteur = setTimeout(function () { ctrl.abort(); }, 45000);
  var texte;
  try {
    // text/plain : requête « simple », sans pré-vérification CORS (obligatoire avec Apps Script)
    var r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ fn: fn, args: args || [] }), redirect: 'follow', signal: ctrl.signal });
    texte = await r.text();
  } catch (e) {
    clearTimeout(minuteur);
    var err = new Error('HORS_LIGNE');
    err.sonde = await sonderServeur(url);   // 'joignable' : le serveur répond mais refuse la requête (déploiement / accès) ; 'injoignable' : vrai problème réseau
    throw err;
  }
  finally { clearTimeout(minuteur); }
  var rep;
  try { rep = JSON.parse(texte); }
  catch (e) { throw new Error("Réponse inattendue du serveur : vérifie le déploiement (exécuter en tant que : moi ; accès : Tous les utilisateurs) et que API.gs est bien déployé."); }
  if (!rep.ok) throw new Error(rep.error || 'Erreur serveur.');
  return rep.data;
}
/** Appel avec le jeton courant : celui du mode administrateur temporaire s'il est actif, sinon celui de la session. */
async function appel(fn) {
  var args = Array.prototype.slice.call(arguments, 1), e = elevationActive();
  try { return await appelBrut(fn, [e ? e.token : lsGet(LS_TOKEN)].concat(args)); }
  catch (err) {
    if (String(err.message).indexOf('AUTH') !== -1) {
      if (e) finElevation("Le mode administrateur s'est arrêté (compte administrateur modifié ou temps écoulé).");
      else sessionExpiree();
    }
    throw err;
  }
}
/** Appel avec le jeton de la session de l'utilisateur lui-même (compte, PIN, vérification de session, mode admin). */
async function appelBase(fn) {
  var args = Array.prototype.slice.call(arguments, 1);
  try { return await appelBrut(fn, [lsGet(LS_TOKEN)].concat(args)); }
  catch (err) { if (String(err.message).indexOf('AUTH') !== -1) sessionExpiree(); throw err; }
}

/* ---------- Mode administrateur temporaire ---------- */
function elevationActive() { var e = lsGet(LS_ELEV); return (e && e.exp > Date.now()) ? e : null; }
function majUtilisateurEffectif() { var e = elevationActive(); utilisateur = e ? e.user : lsGet(LS_USER); }
function nettoyerViaAdmin() {
  var dirty = listeDirty();
  projets = projets.filter(function (p) { return !p.viaAdmin || dirty.indexOf(p.id) !== -1; });
  sauverProjets();
}
function majBoutonElevation() {
  var b = $('btnElevation'), base = lsGet(LS_USER), e = elevationActive();
  if (!base || base.role === 'admin') { b.classList.add('cache'); return; }
  b.classList.remove('cache');
  if (e) {
    var r = Math.max(0, Math.round((e.exp - Date.now()) / 1000));
    b.textContent = '🛡️ ' + Math.floor(r / 60) + ':' + String(r % 60).padStart(2, '0');
    b.className = 'btn rouge petit'; b.title = "Mode administrateur actif : cliquer pour quitter";
  } else { b.textContent = '🛡️ Admin'; b.className = 'btn orange petit'; b.title = 'Activer le mode administrateur pour une durée limitée'; }
}
function finElevation(message) {
  lsDel(LS_ELEV); lsDel(LS_BASEIDS);
  majUtilisateurEffectif(); nettoyerViaAdmin();
  if (idActuel && !projet()) { idActuel = null; $('corpsApplication').classList.add('cache'); }
  majBarreUtilisateur();
  if (vueActuelle === 'admin') afficherVue('dashboard');
  afficherSelecteur(); rendreDashboard();
  if (message) afficherModale('Mode administrateur terminé', message);
  rafraichirTout();   // recharge avec les droits de l'utilisateur
}
setInterval(function () {
  var e = lsGet(LS_ELEV);
  if (e && e.exp <= Date.now()) finElevation('Le temps du mode administrateur est écoulé : tu es redevenu simple utilisateur.');
  else majBoutonElevation();
}, 1000);
$('btnElevation').addEventListener('click', async function () {
  if (elevationActive()) {
    if (!(await confirmer('Mode administrateur', 'Quitter le mode administrateur ?', 'Quitter'))) return;
    await synchroniser();
    try { await appel('finElevationAdmin'); } catch (x) {}
    finElevation(); return;
  }
  if (!navigator.onLine) { afficherModale('Connexion requise', 'Le mode administrateur nécessite une connexion au serveur.'); return; }
  var code = await saisirSecret('Mode administrateur', "Entre le code d'accès d'un administrateur. Les droits sont accordés pour une durée limitée.");
  if (!code) return;
  try {
    var r = await appelBase('elevationAdmin', code);
    if (!r || !r.ok) { afficherModale('Accès refusé', (r && r.message) || 'Code incorrect.'); return; }
    lsSet(LS_BASEIDS, projets.map(function (p) { return p.id; }));
    lsSet(LS_ELEV, { token: r.token, exp: r.exp, user: r.user });
    majUtilisateurEffectif(); majBarreUtilisateur(); majBoutonElevation();
    await rafraichirTout();
    afficherModale('Mode administrateur activé', 'Tu as les droits d\'administration pendant ' + r.minutes + ' minute(s), puis tu redeviens simple utilisateur automatiquement.');
  } catch (err) { gererErreur(err); }
});

var syncEnCours = false, erreurSync = false;
function majStatut() {
  var n = listeDirty().length, txt, cls, b = $('badgeEtat');
  if (!navigator.onLine) { txt = n ? '✈️ Hors ligne · ' + n + ' en attente' : '✈️ Hors ligne'; cls = 'orange'; }
  else if (syncEnCours) { txt = '🔄 Synchro…'; cls = 'bleu'; }
  else if (erreurSync) { txt = '⚠️ Erreur · ' + n + ' en attente'; cls = 'rouge'; }
  else if (n) { txt = '⏳ ' + n + ' en attente'; cls = 'ambre'; }
  else { txt = '✓ Synchronisé'; cls = 'vert'; }
  if (!stockageOk) txt += ' ⚠️';
  b.textContent = txt; b.className = 'pastille ' + cls;
}
async function synchroniser() {
  if (syncEnCours || !navigator.onLine || !lsGet(LS_TOKEN)) return;
  syncEnCours = true; erreurSync = false; majStatut();
  var conflits = 0;
  try {
    var dirty = listeDirty();
    while (dirty.length) {
      var id = dirty[0], p = projets.find(function (x) { return x.id === id; });
      if (!p) { retirerDirty(id); dirty = listeDirty(); continue; }
      var paquet = versPaquet(p);
      try {
        await appel('sauvegarderBudget', paquet);
        var apres = projets.find(function (x) { return x.id === id; });
        if (!apres || apres.modifieLe === paquet.modifieLe) retirerDirty(id);
      } catch (e) {
        if (e.message.indexOf('CLOTURE') !== -1 || e.message.indexOf('DROIT') !== -1) { retirerDirty(id); conflits++; }
        else throw e;
      }
      dirty = listeDirty();
    }
    var enAttente = projets.filter(function (p) { return p.accesEnAttente && listeDirty().indexOf(p.id) === -1; });
    for (var k = 0; k < enAttente.length; k++) {
      enAttente[k].acces = await appel('definirAcces', enAttente[k].id, enAttente[k].accesEnAttente);
      enAttente[k].accesEnAttente = null; sauverProjets();
    }
  } catch (e) { if (e.message !== 'HORS_LIGNE' && e.message.indexOf('AUTH') === -1) erreurSync = true; }
  syncEnCours = false; majStatut();
  if (conflits) {
    await afficherModale('Modification refusée', "Certaines modifications n'ont pas été enregistrées : le budget a été clôturé entre-temps (ou tu n'as pas les droits). Les données du serveur sont rechargées.");
    rafraichirTout();
  }
}
window.addEventListener('online', function () { majStatut(); if (utilisateur && !estVerrouille()) rafraichirTout(); });
window.addEventListener('offline', majStatut);
window.addEventListener('beforeunload', function (e) { if (listeDirty().length) { e.preventDefault(); e.returnValue = ''; } });
setInterval(function () { if (listeDirty().length) synchroniser(); }, 30000);

async function rafraichirTout(idACharger) {
  if (!lsGet(LS_TOKEN)) return;
  if (navigator.onLine) {
    try {
      await synchroniser();
      var tout = await appel('chargerTout');
      var dirty = listeDirty();
      var garde = projets.filter(function (p) { return dirty.indexOf(p.id) !== -1 || !!p.accesEnAttente; });   // modifications locales non envoyées : prioritaires
      var gardeIds = garde.map(function (p) { return p.id; });
      var elev = elevationActive(), baseIds = lsGet(LS_BASEIDS, []) || [], base = lsGet(LS_USER);
      var nouveaux = tout.filter(function (b) { return gardeIds.indexOf(b.idBudget) === -1; }).map(function (b) {
        var n = normaliser(b);
        if (elev && baseIds.indexOf(n.id) === -1 && !(base && (n.creePar === base.identifiant || n.acces.indexOf(base.identifiant) !== -1))) n.viaAdmin = true;
        return n;
      });
      projets = nouveaux.concat(garde);
      sauverProjets();
    } catch (e) { if (e.message !== 'HORS_LIGNE' && e.message.indexOf('AUTH') === -1) erreurSync = true; }
    majStatut();
  }
  afficherSelecteur(idACharger);
  if (vueActuelle === 'dashboard') rendreDashboard();
  if (vueActuelle === 'admin' && adminOnglet === 'projets') rendreAdminProjets();
}

/* ============================================================
   Authentification : code d'accès unique
   ============================================================ */
function estVerrouille() { return !$('ecranPin').classList.contains('cache') || !$('ecranLogin').classList.contains('cache'); }
function afficherLogin(message) {
  $('ecranChargement').classList.add('cache'); $('ecranPin').classList.add('cache'); $('ecranCompte').classList.add('cache');
  $('ecranLogin').classList.remove('cache');
  var m = $('messageLogin');
  if (message) { m.textContent = message; m.classList.remove('cache'); } else m.classList.add('cache');
  $('erreurLogin').textContent = '';
  $('inputApiUrl').value = apiUrl();
  $('blocServeur').open = !apiUrl();
  setTimeout(function () { (apiUrl() ? $('inputCode') : $('inputApiUrl')).focus(); }, 100);
}
function sessionExpiree(message) {
  lsDel(LS_TOKEN); lsDel(LS_EXP); lsDel(LS_PIN); lsDel(LS_PINFAILS); lsDel(LS_ELEV); lsDel(LS_BASEIDS); nettoyerViaAdmin();
  utilisateur = null; $('ecranCompte').classList.add('cache');
  afficherLogin(message || 'Session expirée ou compte modifié : reconnecte-toi. Tes modifications locales sont conservées.');
}
function enregistrerSession(r) {
  lsSet(LS_TOKEN, r.token); lsSet(LS_EXP, r.exp); lsSet(LS_USER, r.user);
  if (r.pinDefini) lsSet(LS_PIN, { sel: r.pinSel, hash: r.pinHash }); else lsDel(LS_PIN);
  lsDel(LS_PINFAILS); majUtilisateurEffectif();
}
$('btnApiUrl').addEventListener('click', function () {
  var u = $('inputApiUrl').value.trim();
  if (u && !/^https:\/\/script\.google(usercontent)?\.com\/.+/.test(u)) { $('erreurLogin').textContent = "L'adresse doit commencer par https://script.google.com/macros/s/…/exec"; return; }
  if (u) lsSet(LS_API, u); else lsDel(LS_API);
  $('erreurLogin').textContent = u ? 'Adresse enregistrée.' : '';
});
async function seConnecter() {
  var mdp = $('inputCode').value;
  if (!mdp) return;
  if (!navigator.onLine) { $('erreurLogin').textContent = 'Connexion internet requise pour se connecter.'; return; }
  $('btnConnexion').disabled = true; $('erreurLogin').textContent = '';
  try {
    var r = await appelBrut('authentifier', [mdp, idAppareil()]);
    if (!r || !r.ok) { $('erreurLogin').textContent = (r && r.message) || 'Échec de la connexion.'; return; }
    var precedent = lsGet(LS_USER); lsDel(LS_ELEV); lsDel(LS_BASEIDS);
    if (precedent && precedent.identifiant !== r.user.identifiant) purgerDonneesLocales();
    enregistrerSession(r);
    mdpSession = mdp; $('inputCode').value = '';
    $('ecranLogin').classList.add('cache');
    if (r.mdpTemp || !r.pinDefini) ouvrirCompte({ setup: true, besoinMdp: r.mdpTemp, besoinPin: !r.pinDefini });
    else { mdpSession = null; demarrerApplication(); }
  } catch (e) {
    $('erreurLogin').textContent = e.message !== 'HORS_LIGNE' ? e.message
      : e.sonde === 'joignable'
        ? "Le serveur Google répond mais refuse la requête. Vérifie : (1) API.gs est bien ajouté et enregistré, (2) le déploiement est passé en NOUVELLE VERSION, (3) accès = « Tous les utilisateurs » (anonymes inclus), (4) l'adresse se termine par /exec."
        : "Aucune réponse du serveur : vérifie ta connexion internet et l'adresse saisie (ouvre-la dans un onglet pour tester).";
  } finally { $('btnConnexion').disabled = false; }
}
$('btnConnexion').addEventListener('click', seConnecter);
$('inputCode').addEventListener('keydown', function (e) { if (e.key === 'Enter') seConnecter(); });

/* ---------- Reconnexion par PIN ---------- */
function afficherPin() {
  if (lsGet(LS_ELEV)) { lsDel(LS_ELEV); lsDel(LS_BASEIDS); nettoyerViaAdmin(); majUtilisateurEffectif(); }   // verrouiller ou rouvrir l'appli met fin au mode administrateur
  $('ecranChargement').classList.add('cache'); $('ecranLogin').classList.add('cache'); $('ecranCompte').classList.add('cache');
  $('menu').classList.add('cache');
  $('pinNom').textContent = utilisateur ? utilisateur.nom : '';
  $('inputPin').value = ''; $('erreurPin').textContent = '';
  $('ecranPin').classList.remove('cache');
  setTimeout(function () { $('inputPin').focus(); }, 100);
}
async function pinLocal(pin) {
  var p = lsGet(LS_PIN);
  if (!p || !cryptoOk) return null;
  return (await sha256Hex(p.sel + pin)) === p.hash;
}
async function validerPin() {
  var pin = $('inputPin').value.trim();
  if (!/^\d{4,6}$/.test(pin)) { $('erreurPin').textContent = 'Le PIN comporte 4 à 6 chiffres.'; return; }
  $('btnPin').disabled = true; $('erreurPin').textContent = '';
  var ok = null, message = '';
  if (navigator.onLine) {
    try { var r = await appelBase('verifierPin', pin); ok = !!r.ok; message = r.message || ''; }
    catch (e) { if (e.message.indexOf('AUTH') !== -1) { $('btnPin').disabled = false; return; } ok = await pinLocal(pin); }
  } else ok = await pinLocal(pin);
  $('btnPin').disabled = false;
  if (ok === null) { $('erreurPin').textContent = 'Vérification impossible hors ligne sur cet appareil : reconnecte-toi au réseau.'; return; }
  if (ok) { lsDel(LS_PINFAILS); $('ecranPin').classList.add('cache'); demarrerApplication(); return; }
  var echecs = (lsGet(LS_PINFAILS, 0) || 0) + 1;
  lsSet(LS_PINFAILS, echecs);
  if (echecs >= MAX_PIN_ESSAIS) { sessionExpiree("Trop d'erreurs de PIN : reconnecte-toi avec ton code d'accès."); return; }
  $('erreurPin').textContent = (message || 'PIN incorrect.') + ' (' + (MAX_PIN_ESSAIS - echecs) + ' essai(s) restant(s))';
  $('inputPin').value = ''; $('inputPin').focus();
}
$('btnPin').addEventListener('click', validerPin);
$('inputPin').addEventListener('keydown', function (e) { if (e.key === 'Enter') validerPin(); });
$('btnPinAutreCompte').addEventListener('click', function () { deconnexion(); });

/* ---------- Première connexion / Mon compte ---------- */
function ouvrirCompte(o) {
  o = o || {}; var setup = !!o.setup, besoinMdp = !!o.besoinMdp, besoinPin = !!o.besoinPin;
  compteSetup = setup;
  ['inputMdpActuel', 'inputNouveauMdp', 'inputConfirmMdp', 'inputNouveauPin', 'inputConfirmPin'].forEach(function (i) { $(i).value = ''; });
  $('erreurCompte').textContent = '';
  $('compteTitre').textContent = setup ? 'Première connexion' : 'Mon compte';
  $('compteIntro').textContent = setup
    ? 'Pour sécuriser ton compte : ' + [besoinMdp ? "choisis ton code d'accès personnel" : '', besoinPin ? 'définis ton PIN (demandé à chaque réouverture)' : ''].filter(Boolean).join(' et ') + '.'
    : 'Laisse vide ce que tu ne veux pas modifier.';
  $('blocMdpActuel').classList.toggle('cache', setup);
  $('blocNouveauMdp').classList.toggle('cache', setup && !besoinMdp);
  $('blocPin').classList.toggle('cache', setup && !besoinPin);
  $('btnCompteAnnuler').classList.toggle('cache', setup);
  $('ecranCompte').dataset.besoinMdp = besoinMdp ? '1' : '';
  $('ecranCompte').dataset.besoinPin = besoinPin ? '1' : '';
  $('ecranCompte').classList.remove('cache');
  $('menu').classList.add('cache');
}
async function enregistrerCompte() {
  function err(m) { $('erreurCompte').textContent = m; return true; }
  var mdpActuel = compteSetup ? mdpSession : $('inputMdpActuel').value;
  var nMdp = $('inputNouveauMdp').value, cMdp = $('inputConfirmMdp').value, nPin = $('inputNouveauPin').value, cPin = $('inputConfirmPin').value;
  var besoinMdp = $('ecranCompte').dataset.besoinMdp === '1', besoinPin = $('ecranCompte').dataset.besoinPin === '1';
  if (!mdpActuel) return err(compteSetup ? 'Session incomplète : reconnecte-toi.' : "Saisis ton code d'accès actuel.");
  if ((compteSetup && besoinMdp) || nMdp) {
    if (nMdp.length < 8) return err("Le nouveau code d'accès doit faire 8 caractères minimum.");
    if (nMdp !== cMdp) return err("Les deux codes d'accès ne correspondent pas.");
  }
  if ((compteSetup && besoinPin) || nPin) {
    if (!/^\d{4,6}$/.test(nPin)) return err('Le PIN doit contenir 4 à 6 chiffres.');
    if (nPin !== cPin) return err('Les deux PIN ne correspondent pas.');
  }
  if (!nMdp && !nPin) return err('Rien à modifier.');
  $('btnCompteEnregistrer').disabled = true; err('');
  try {
    var r = await appelBase('configurerCompte', mdpActuel, nMdp || null, nPin || null);
    enregistrerSession(r); mdpSession = null;
    $('ecranCompte').classList.add('cache');
    if (compteSetup) demarrerApplication(); else afficherModale('Compte mis à jour', 'Tes modifications sont enregistrées.');
  } catch (e) { err(e.message === 'HORS_LIGNE' ? 'Connexion au serveur requise.' : e.message); }
  $('btnCompteEnregistrer').disabled = false;
}
$('btnCompteEnregistrer').addEventListener('click', enregistrerCompte);
$('btnCompteAnnuler').addEventListener('click', function () { $('ecranCompte').classList.add('cache'); });

/* ---------- Déconnexion ---------- */
async function deconnexion() {
  if (listeDirty().length) {
    if (!navigator.onLine) { afficherModale('Déconnexion impossible', 'Des modifications ne sont pas encore synchronisées et tu es hors ligne. Reconnecte-toi au réseau d\'abord.'); return; }
    await synchroniser();
    if (listeDirty().length) { afficherModale('Déconnexion impossible', 'La synchronisation a échoué. Réessaie dans un instant.'); return; }
  }
  try { if (navigator.onLine && lsGet(LS_TOKEN)) await appelBase('journaliserDeconnexion'); } catch (e) {}
  purgerDonneesLocales();
  lsDel(LS_TOKEN); lsDel(LS_EXP); lsDel(LS_PIN); lsDel(LS_PINFAILS); lsDel(LS_USER); lsDel(LS_ELEV); lsDel(LS_BASEIDS);
  utilisateur = null; idActuel = null;
  $('inputCode').value = ''; $('corpsApplication').classList.add('cache'); $('menu').classList.add('cache');
  afficherLogin();
}

/* ============================================================
   Démarrage
   ============================================================ */
function demarrer() {
  majStatut();
  var token = lsGet(LS_TOKEN), exp = lsGet(LS_EXP, 0), u = lsGet(LS_USER);
  if (token && u && exp > Date.now() && lsGet(LS_PIN)) { utilisateur = u; afficherPin(); }
  else afficherLogin(token && exp && exp <= Date.now() ? "Ta session a expiré : reconnecte-toi avec ton code d'accès." : '');
}
function majBarreUtilisateur() {
  if (!utilisateur) return;
  $('nomUser').textContent = utilisateur.nom;
  $('menuUserInfo').innerHTML = '<b>' + esc(utilisateur.nom) + '</b><br>@' + esc(utilisateur.identifiant) + ' · ' + (estAdmin() ? 'Administrateur' : 'Utilisateur') +
    (elevationActive() ? ' <i>(mode temporaire, jusqu\'à ' + new Date(elevationActive().exp).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + ')</i>' : '') +
    (lsGet(LS_EXP) ? '<br>Session jusqu\'au ' + new Date(lsGet(LS_EXP)).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '');
  $('menuAdmin').classList.toggle('cache', !estAdmin());
  majBoutonElevation();
}
async function demarrerApplication() {
  $('ecranLogin').classList.add('cache'); $('ecranPin').classList.add('cache');
  majBarreUtilisateur();
  $('ecranChargement').classList.remove('cache');
  try {
    if (navigator.onLine) {
      try {
        var r = await appelBase('verifierSession');
        utilisateur = r.user; lsSet(LS_USER, r.user);
        if (r.pinDefini) lsSet(LS_PIN, { sel: r.pinSel, hash: r.pinHash });
        majBarreUtilisateur();
        if (r.mdpTemp) { $('ecranChargement').classList.add('cache'); sessionExpiree("Ton code d'accès a été réinitialisé : reconnecte-toi."); return; }
      } catch (e) { if (e.message.indexOf('AUTH') !== -1) return; }
    }
    await rafraichirTout();
    afficherVue('dashboard');
  } finally { $('ecranChargement').classList.add('cache'); }
}

/* ============================================================
   Navigation
   ============================================================ */
function afficherVue(v) {
  if (v === 'admin' && !estAdmin()) v = 'dashboard';
  vueActuelle = v;
  $('vueDashboard').classList.toggle('cache', v !== 'dashboard');
  $('vueProjet').classList.toggle('cache', v !== 'projet');
  $('vueAdmin').classList.toggle('cache', v !== 'admin');
  $('navDashboard').className = v === 'dashboard' ? 'actif' : '';
  $('navProjet').className = v === 'projet' ? 'actif' : '';
  if (v === 'dashboard') rendreDashboard();
  if (v === 'admin') afficherOngletAdmin(adminOnglet);
  window.scrollTo({ top: 0 });
}
$('navDashboard').addEventListener('click', function () { afficherVue('dashboard'); });
$('navProjet').addEventListener('click', function () { afficherVue('projet'); });
function ouvrirProjet(id) { afficherVue('projet'); chargerProjet(id); }

function afficherSelecteur(idACharger) {
  var s = $('selecteurBudget');
  s.innerHTML = '<option value="">-- Choisir un événement --</option>' + projets.map(function (p) {
    return '<option value="' + esc(p.id) + '">' + esc(p.titre || 'Sans titre') + (p.statut === 'cloture' ? ' 🔒' : '') + '</option>';
  }).join('');
  var cible = idACharger || idActuel;
  if (cible && projets.some(function (p) { return p.id === cible; })) { s.value = cible; chargerProjet(cible); }
  else { idActuel = null; $('corpsApplication').classList.add('cache'); }
}
$('selecteurBudget').addEventListener('change', function (e) {
  if (e.target.value) chargerProjet(e.target.value);
  else { idActuel = null; $('corpsApplication').classList.add('cache'); }
});
$('btnSync').addEventListener('click', async function () {
  $('ecranChargement').classList.remove('cache');
  try { await rafraichirTout(); } finally { $('ecranChargement').classList.add('cache'); }
  if (!navigator.onLine) afficherModale('Hors ligne', 'Pas de réseau : la synchronisation reprendra automatiquement au retour de la connexion.');
});

/* ============================================================
   Tableau de bord
   ============================================================ */
function lireFiltres() {
  return { remb: $('fltRembourse').value, statut: $('fltStatut').value, du: $('fltDu').value, au: $('fltAu').value,
    texte: norm($('fltTexte').value), participant: norm($('fltParticipant').value),
    depense: norm($('fltDepense').value), rembTexte: norm($('fltRembTexte').value) };
}
function correspond(p, r, f) {
  if (f.statut === 'ouverts' && p.statut === 'cloture') return false;
  if (f.statut === 'clotures' && p.statut !== 'cloture') return false;
  if (f.remb === 'rembourses' && !r.rembourse) return false;
  if (f.remb === 'non' && (r.rembourse || r.nbDep === 0)) return false;
  if (f.du || f.au) {
    var debut = p.dateDebut || p.dateFin, fin = p.dateFin || p.dateDebut;
    if (!debut) return false;
    if (f.du && fin < f.du) return false;
    if (f.au && debut > f.au) return false;
  }
  if (f.texte && !(norm(p.titre).includes(f.texte) || norm(p.notes).includes(f.texte))) return false;
  if (f.participant && !p.amis.some(function (a) { return norm(a.nom).includes(f.participant); })) return false;
  if (f.depense && !p.depenses.some(function (x) { return norm(x.description).includes(f.depense); })) return false;
  if (f.rembTexte && !p.remboursements.some(function (x) {
    return norm(x.description).includes(f.rembTexte) || norm(x.payeur).includes(f.rembTexte) || norm(x.receveur).includes(f.rembTexte); })) return false;
  return true;
}
function rendreDashboard() {
  var f = lireFiltres(), items = [];
  projets.forEach(function (p) { var r = Calc.resumeProjet(p); if (correspond(p, r, f)) items.push({ p: p, r: r }); });
  items.sort(function (x, y) { return (y.p.dateDebut || '').localeCompare(x.p.dateDebut || '') || (y.p.modifieLe - x.p.modifieLe); });
  var totalDep = items.reduce(function (a, i) { return a + i.r.total; }, 0);
  var totalReste = items.reduce(function (a, i) { return a + i.r.reste; }, 0);
  var nonRemb = items.filter(function (i) { return i.r.nbDep > 0 && !i.r.rembourse; }).length;
  function tuile(lib, val, cls) { return '<div class="tuile"><div class="lib">' + lib + '</div><div class="val ' + cls + '">' + val + '</div></div>'; }
  $('statsDashboard').innerHTML = tuile('Projets', items.length, 'bleu-fonce') + tuile('Dépenses', euros(totalDep), '') +
    tuile('À rembourser', euros(totalReste), totalReste ? 'rouge-texte' : 'vert-texte') + tuile('Non remboursés', nonRemb, nonRemb ? 'rouge-texte' : 'vert-texte');
  $('compteurProjets').textContent = '(' + items.length + ')';
  var vide = projets.length === 0
    ? (estAdmin() ? 'Aucun projet pour le moment.' : "Aucun projet ne t'est affecté pour le moment. Crée un projet ou demande à l'administrateur de t'en affecter un.")
    : 'Aucun projet ne correspond.';
  $('listeProjets').innerHTML = items.length === 0 ? '<div class="carte vide">' + vide + '</div>' : items.map(function (it) {
    var p = it.p, r = it.r;
    var dates = p.dateDebut ? (p.dateFin && p.dateFin !== p.dateDebut ? dateIso(p.dateDebut) + ' → ' + dateIso(p.dateFin) : dateIso(p.dateDebut)) : 'Sans date';
    var bs = p.statut === 'cloture' ? '<span class="pastille gris">🔒 Clôturé</span>' : '<span class="pastille bleu">Ouvert</span>';
    var br = r.nbDep === 0 ? '<span class="pastille">Sans dépense</span>' : r.rembourse ? '<span class="pastille vert">✓ Remboursé</span>'
      : '<span class="pastille rouge">À rembourser · ' + euros(r.reste) + '</span>';
    var noms = p.amis.map(function (a) { return a.nom; }).join(', ');
    return '<div class="carte projet-card" data-ouvrir="' + esc(p.id) + '">' +
      '<div class="ligne-entre" style="align-items:flex-start"><div class="minw0"><div class="titre">' + esc(p.titre || 'Sans titre') + '</div><div class="sous">' + esc(dates) + '</div></div>' +
      '<div class="montant"><b>' + euros(r.total) + '</b><small>' + r.nbDep + ' dépense(s)</small></div></div>' +
      '<div class="sous mt-s">👥 ' + (esc(noms) || 'Aucun participant') + '</div>' +
      (estAdmin() ? '<div class="sous">🔐 Accès : ' + (accesAffiches(p).length ? esc(accesAffiches(p).join(', ')) : 'aucun utilisateur affecté') + '</div>' : '') +
      '<div class="etiquettes">' + bs + br + '</div></div>';
  }).join('');
}
$('listeProjets').addEventListener('click', function (e) { var c = e.target.closest('[data-ouvrir]'); if (c) ouvrirProjet(c.dataset.ouvrir); });
$('filtresDashboard').addEventListener('input', rendreDashboard);
$('filtresDashboard').addEventListener('change', rendreDashboard);
$('btnResetFiltres').addEventListener('click', function () {
  ['fltRembourse', 'fltStatut', 'fltDu', 'fltAu', 'fltTexte', 'fltParticipant', 'fltDepense', 'fltRembTexte'].forEach(function (i) { $(i).value = ''; });
  rendreDashboard();
});
$('btnNouveauDashboard').addEventListener('click', function () { $('btnNouveauBudget').click(); });

/* ============================================================
   Projet : chargement, création, clôture
   ============================================================ */
function chargerProjet(id) {
  var p = projets.find(function (x) { return x.id === id; });
  if (!p) return;
  idActuel = id; indexDepEdit = -1; indexRembEdit = -1;
  $('btnAnnulerModifDepense').classList.add('cache'); $('btnAnnulerModifRemb').classList.add('cache');
  $('selecteurBudget').value = id;
  $('corpsApplication').classList.remove('cache');
  afficherTout();
}
function afficherTout() {
  var p = projet(); if (!p) return;
  $('inputTitreBudget').value = p.titre; $('inputDateDebut').value = p.dateDebut; $('inputDateFin').value = p.dateFin; $('inputNotesObs').value = p.notes;
  afficherAmis(); majFormulaires(); afficherDepenses(); afficherRemboursements(); calculerBilan(); appliquerCloture();
}
function appliquerCloture() {
  var p = projet(), f = ferme();
  $('texteStatut').innerHTML = f
    ? '🔒 Budget clôturé' + (p.clotureLe ? ' le ' + dateFr(p.clotureLe) : '') + (p.clotureePar ? ' par ' + esc(p.clotureePar) : '') + ' — lecture seule'
    : '🔓 Budget en cours';
  $('btnCloturer').classList.toggle('cache', f);
  $('btnRouvrir').classList.toggle('cache', !(f && peutRouvrir()));
  document.querySelectorAll('.zone-ajout').forEach(function (el) { el.classList.toggle('cache', f); });
  ['inputTitreBudget', 'inputDateDebut', 'inputDateFin', 'inputNotesObs'].forEach(function (i) { $(i).disabled = f; });
}
$('btnCloturer').addEventListener('click', async function () {
  var p = projet(), r = Calc.resumeProjet(p);
  var msg = r.reste > 0 ? 'Il reste ' + euros(r.reste) + ' à rembourser. Clôturer quand même ? Le budget passera en lecture seule.' : 'Le budget passera en lecture seule. Clôturer ?';
  if (!(await confirmer('Clôturer le budget', msg, 'Clôturer'))) return;
  p.statut = 'cloture'; p.clotureLe = Date.now(); p.clotureePar = utilisateur.identifiant;
  touche(); afficherTout(); afficherSelecteur(p.id);
});
$('btnRouvrir').addEventListener('click', async function () {
  if (!(await confirmer('Rouvrir le budget', 'Le budget redeviendra modifiable.', 'Rouvrir'))) return;
  var p = projet(); p.statut = 'ouvert'; p.clotureLe = 0; p.clotureePar = '';
  touche(); afficherTout(); afficherSelecteur(p.id);
});
/** Fenêtre de création : nom du projet + (pour l'administrateur) personnes à qui l'affecter. Renvoie { titre, acces } ou null. */
async function demanderNouveauProjet() {
  if (!estAdmin()) return { titre: 'Nouveau projet', acces: [] };
  var users = [], note = '';
  if (navigator.onLine) {
    try { users = (await appel('listerUtilisateurs')).filter(function (u) { return u.actif && u.role !== 'admin'; }); }
    catch (e) { if (String(e.message).indexOf('AUTH') !== -1) return null; note = "Liste des utilisateurs indisponible : tu pourras affecter le projet plus tard (Administration > Projets)."; }
  } else note = "Hors ligne : tu pourras affecter le projet plus tard (Administration > Projets).";
  var noeud = document.createElement('div');
  noeud.innerHTML = '<label>Nom du projet</label><input type="text" id="npTitre" value="Nouveau projet">' +
    '<label class="mt-s">Affecter à</label>' +
    (users.length ? '<div class="liste-cases">' + users.map(function (u) {
      return '<label><input type="checkbox" data-uid="' + esc(u.identifiant) + '"' + (elevationActive() && lsGet(LS_USER) && u.identifiant === lsGet(LS_USER).identifiant ? ' checked' : '') + '> <b>' + esc(u.nom) + '</b> <span class="petit-texte">@' + esc(u.identifiant) + '</span></label>';
    }).join('') + '</div>' : '<p class="petit-texte">' + esc(note || "Aucun utilisateur actif à affecter pour l'instant.") + '</p>') +
    '<p class="petit-texte mt-s">Les administrateurs et toi, en tant que créateur, y avez toujours accès.</p>';
  var r = await modale({ titre: 'Nouveau projet', noeud: noeud, annuler: true, ok: 'Créer' });
  if (!r.ok) return null;
  return { titre: noeud.querySelector('#npTitre').value.trim() || 'Nouveau projet',
           acces: Array.from(noeud.querySelectorAll('input[data-uid]:checked')).map(function (c) { return c.dataset.uid; }) };
}
$('btnNouveauBudget').addEventListener('click', async function () {
  var choix = await demanderNouveauProjet();
  if (!choix) return;
  var p = normaliser({ id: nouvelId(), titre: choix.titre, creePar: utilisateur ? utilisateur.identifiant : '' });
  if (choix.acces.length) p.accesEnAttente = choix.acces;
  projets.push(p); idActuel = p.id;
  afficherVue('projet'); afficherSelecteur(p.id); touche();
});
['inputTitreBudget', 'inputDateDebut', 'inputDateFin', 'inputNotesObs'].forEach(function (id) {
  $(id).addEventListener('change', function () {
    if (ferme()) return;
    var p = projet(); if (!p) return;
    p.titre = $('inputTitreBudget').value; p.dateDebut = $('inputDateDebut').value; p.dateFin = $('inputDateFin').value; p.notes = $('inputNotesObs').value;
    touche(); afficherSelecteur(p.id);
  });
});

/* ---------- Participants ---------- */
function couleurLibre() {
  var p = projet(), prises = p.amis.map(function (a) { return a.couleur.toUpperCase(); });
  return PALETTE.find(function (c) { return prises.indexOf(c.toUpperCase()) === -1; }) || PALETTE[p.amis.length % PALETTE.length];
}
function nomValide(nom) {
  if (nom.indexOf(',') !== -1) { afficherModale('Nom invalide', 'Le nom ne peut pas contenir de virgule.'); return false; }
  return true;
}
$('btnAjouterAmi').addEventListener('click', function () {
  if (ferme()) return;
  var p = projet(), nom = $('inputNomAmi').value.trim();
  if (!p || !nom || p.amis.some(function (a) { return a.nom === nom; }) || !nomValide(nom)) return;
  p.amis.push({ nom: nom, couleur: couleurLibre() });
  $('inputNomAmi').value = ''; afficherAmis(); majFormulaires(); calculerBilan(); touche();
});
$('inputNomAmi').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('btnAjouterAmi').click(); });
function afficherAmis() {
  var p = projet();
  $('listeAmisDiv').innerHTML = p.amis.length === 0 ? '<p class="aide">Aucun participant.</p>' : p.amis.map(function (a, i) {
    return '<span class="tag"><span class="pt" style="background:' + esc(a.couleur) + '"></span><span class="nom" data-act="renommer" data-i="' + i + '">' + esc(a.nom) + '</span>' +
      '<button class="x" data-act="supprimer" data-i="' + i + '" title="Supprimer">✕</button></span>';
  }).join('');
}
$('listeAmisDiv').addEventListener('click', function (e) {
  if (ferme()) return;
  var t = e.target.closest('[data-act]'); if (!t) return;
  var a = projet().amis[Number(t.dataset.i)]; if (!a) return;
  if (t.dataset.act === 'renommer') renommerAmi(a.nom); else supprimerAmi(a.nom);
});
async function renommerAmi(ancien) {
  var p = projet();
  var nouveau = ((await saisir('Renommer ' + ancien, '', ancien)) || '').trim();
  if (!nouveau || nouveau === ancien || p.amis.some(function (a) { return a.nom === nouveau; }) || !nomValide(nouveau)) return;
  p.amis.find(function (a) { return a.nom === ancien; }).nom = nouveau;
  p.depenses.forEach(function (d) { if (d.payePar === ancien) d.payePar = nouveau; d.partagePar = d.partagePar.map(function (x) { return x === ancien ? nouveau : x; }); });
  p.remboursements.forEach(function (r) { if (r.payeur === ancien) r.payeur = nouveau; if (r.receveur === ancien) r.receveur = nouveau; });
  afficherTout(); touche();
}
function supprimerAmi(nom) {
  var p = projet();
  if (p.depenses.some(function (d) { return d.payePar === nom || d.partagePar.indexOf(nom) !== -1; }) ||
      p.remboursements.some(function (r) { return r.payeur === nom || r.receveur === nom; })) { afficherModale('Action impossible', nom + ' est lié(e) à des transactions.'); return; }
  p.amis = p.amis.filter(function (a) { return a.nom !== nom; });
  afficherAmis(); majFormulaires(); calculerBilan(); touche();
}

/* ---------- Formulaires ---------- */
function majFormulaires() {
  var p = projet();
  var opts = '<option value="">Sélectionner</option>' + p.amis.map(function (a) { return '<option value="' + esc(a.nom) + '">' + esc(a.nom) + '</option>'; }).join('');
  $('selectPayePar').innerHTML = opts; $('selectPayeurRemb').innerHTML = opts; $('selectReceveurRemb').innerHTML = opts;
  var z = $('casesPartagePar'); z.innerHTML = '';
  if (!p.amis.length) return;
  z.innerHTML = '<div class="tous"><label><input type="checkbox" id="cocherTous"> <b>Sélectionner tous</b></label></div>' +
    p.amis.map(function (a) { return '<label><input type="checkbox" class="case-ami" value="' + esc(a.nom) + '"> ' + esc(a.nom) + '</label>'; }).join('');
  $('cocherTous').addEventListener('change', function (e) { document.querySelectorAll('.case-ami').forEach(function (cb) { cb.checked = e.target.checked; }); });
}
function verifierSommeDue() {
  var p = projet(), a = $('selectPayeurRemb').value, b = $('selectReceveurRemb').value, box = $('infoSommeDueContainer');
  if (p && a && b && a !== b) {
    var t = Calc.transfertsSuggeres(Calc.soldesDe(p.amis, p.depenses, p.remboursements)).find(function (x) { return x.de === a && x.a === b; });
    if (t) { $('texteSommeDue').textContent = a + ' doit ' + t.montant.toFixed(2) + ' € à ' + b + '.'; box.classList.remove('cache'); return; }
  }
  box.classList.add('cache');
}
$('selectPayeurRemb').addEventListener('change', verifierSommeDue);
$('selectReceveurRemb').addEventListener('change', verifierSommeDue);

/* ---------- Dépenses ---------- */
function reinitDepense() {
  indexDepEdit = -1; $('btnAnnulerModifDepense').classList.add('cache');
  $('inputDescDepense').value = ''; $('inputMontantDepense').value = ''; $('selectPayePar').value = '';
  document.querySelectorAll('.case-ami, #cocherTous').forEach(function (cb) { cb.checked = false; });
}
$('btnAjouterDepense').addEventListener('click', function () {
  if (ferme()) return;
  var p = projet(), desc = $('inputDescDepense').value.trim();
  var montant = Math.round(parseFloat($('inputMontantDepense').value) * 100) / 100, payePar = $('selectPayePar').value;
  var partage = Array.from(document.querySelectorAll('.case-ami:checked')).map(function (cb) { return cb.value; });
  if (!desc || isNaN(montant) || montant <= 0 || !payePar || !partage.length) { afficherModale('Erreur', 'Remplis tous les champs de la dépense.'); return; }
  var el = { description: desc, montant: montant, payePar: payePar, partagePar: partage };
  if (indexDepEdit === -1) p.depenses.push(el); else p.depenses[indexDepEdit] = el;
  reinitDepense(); afficherDepenses(); calculerBilan(); touche();
});
$('btnAnnulerModifDepense').addEventListener('click', reinitDepense);
function afficherDepenses() {
  var p = projet(), f = ferme(), total = 0;
  $('tableDepenses').querySelector('tbody').innerHTML = p.depenses.length === 0 ? '<tr><td colspan="4" class="vide">Aucune dépense.</td></tr>' : p.depenses.map(function (d, i) {
    total += d.montant;
    return '<tr><td><b>' + esc(d.description) + '</b><br><span class="petit-texte">Payé par ' + esc(d.payePar) + '</span></td><td>' + d.montant.toFixed(2) + ' €</td>' +
      '<td class="petit-texte">' + esc(d.partagePar.join(', ')) + '</td><td class="act">' +
      (f ? '🔒' : '<button class="btn orange" data-edit="' + i + '">✏️</button> <button class="btn rouge" data-del="' + i + '">🗑️</button>') + '</td></tr>';
  }).join('');
  $('affichageTotalDepenses').textContent = total.toFixed(2) + ' €';
}
$('tableDepenses').addEventListener('click', async function (e) {
  if (ferme()) return;
  var p = projet(), b = e.target.closest('button'); if (!b) return;
  if (b.dataset.edit !== undefined) {
    var i = Number(b.dataset.edit), d = p.depenses[i]; indexDepEdit = i;
    $('inputDescDepense').value = d.description; $('inputMontantDepense').value = d.montant; $('selectPayePar').value = d.payePar;
    document.querySelectorAll('.case-ami').forEach(function (cb) { cb.checked = d.partagePar.indexOf(cb.value) !== -1; });
    $('btnAnnulerModifDepense').classList.remove('cache');
    $('inputDescDepense').scrollIntoView({ behavior: 'smooth', block: 'center' });
  } else if (b.dataset.del !== undefined) {
    var j = Number(b.dataset.del);
    if (!(await confirmer('Supprimer la dépense', '« ' + p.depenses[j].description + ' » sera supprimée.', 'Supprimer'))) return;
    if (indexDepEdit === j) reinitDepense(); else if (indexDepEdit > j) indexDepEdit--;
    p.depenses.splice(j, 1); afficherDepenses(); calculerBilan(); touche();
  }
});

/* ---------- Remboursements ---------- */
function reinitRemb() {
  indexRembEdit = -1; $('btnAnnulerModifRemb').classList.add('cache');
  $('selectPayeurRemb').value = ''; $('selectReceveurRemb').value = ''; $('inputMontantRemb').value = ''; $('inputDescRemb').value = '';
  $('infoSommeDueContainer').classList.add('cache');
}
$('btnAjouterRemb').addEventListener('click', function () {
  if (ferme()) return;
  var p = projet(), payeur = $('selectPayeurRemb').value, receveur = $('selectReceveurRemb').value;
  var montant = Math.round(parseFloat($('inputMontantRemb').value) * 100) / 100, desc = $('inputDescRemb').value.trim();
  if (!payeur || !receveur || payeur === receveur || isNaN(montant) || montant <= 0) { afficherModale('Erreur', 'Vérifie les informations du remboursement.'); return; }
  var el = { payeur: payeur, receveur: receveur, montant: montant, description: desc };
  if (indexRembEdit === -1) p.remboursements.push(el); else p.remboursements[indexRembEdit] = el;
  reinitRemb(); afficherRemboursements(); calculerBilan(); touche();
});
$('btnAnnulerModifRemb').addEventListener('click', reinitRemb);
function afficherRemboursements() {
  var p = projet(), f = ferme(), total = 0;
  $('tableRemboursements').querySelector('tbody').innerHTML = p.remboursements.length === 0 ? '<tr><td colspan="3" class="vide">Aucun remboursement.</td></tr>' : p.remboursements.map(function (r, i) {
    total += r.montant;
    return '<tr><td><b>' + esc(r.payeur) + '</b> ➔ <b>' + esc(r.receveur) + '</b><br><span class="petit-texte">' + esc(r.description) + '</span></td><td>' + r.montant.toFixed(2) + ' €</td>' +
      '<td class="act">' + (f ? '🔒' : '<button class="btn orange" data-edit="' + i + '">✏️</button> <button class="btn rouge" data-del="' + i + '">🗑️</button>') + '</td></tr>';
  }).join('');
  $('affichageTotalRemboursements').textContent = total.toFixed(2) + ' €';
}
$('tableRemboursements').addEventListener('click', async function (e) {
  if (ferme()) return;
  var p = projet(), b = e.target.closest('button'); if (!b) return;
  if (b.dataset.edit !== undefined) {
    var i = Number(b.dataset.edit), r = p.remboursements[i]; indexRembEdit = i;
    $('selectPayeurRemb').value = r.payeur; $('selectReceveurRemb').value = r.receveur; $('inputMontantRemb').value = r.montant; $('inputDescRemb').value = r.description;
    $('btnAnnulerModifRemb').classList.remove('cache'); verifierSommeDue();
    $('selectPayeurRemb').scrollIntoView({ behavior: 'smooth', block: 'center' });
  } else if (b.dataset.del !== undefined) {
    var j = Number(b.dataset.del);
    if (!(await confirmer('Supprimer le remboursement', 'Ce remboursement sera supprimé.', 'Supprimer'))) return;
    if (indexRembEdit === j) reinitRemb(); else if (indexRembEdit > j) indexRembEdit--;
    p.remboursements.splice(j, 1); afficherRemboursements(); calculerBilan(); touche();
  }
});

/* ---------- Bilan ---------- */
function calculerBilan() {
  var p = projet();
  if (!p.amis.length) { $('sectionResume').innerHTML = '<p class="aide centre">Ajoute des participants.</p>'; $('affichageCoutNetTotal').textContent = '0.00 €'; return; }
  var soldes = Calc.soldesDe(p.amis, p.depenses, p.remboursements);
  var brut = p.depenses.reduce(function (a, b) { return a + b.montant; }, 0), remb = p.remboursements.reduce(function (a, b) { return a + b.montant; }, 0);
  $('affichageCoutNetTotal').textContent = (brut - remb).toFixed(2) + ' €';
  var h = '<div class="bilan"><h4>Balances individuelles :</h4><ul>';
  Object.keys(soldes).forEach(function (n) { h += '<li class="solde"><span>' + esc(n) + '</span><span class="' + (soldes[n] >= 0 ? 'pos' : 'neg') + '">' + (soldes[n] / 100).toFixed(2) + ' €</span></li>'; });
  h += '</ul><h4>Remboursements conseillés :</h4>';
  var t = Calc.transfertsSuggeres(soldes);
  h += t.length === 0 ? '<p class="aide"><i>Comptes équilibrés !</i></p>'
    : '<ul>' + t.map(function (x) { return '<li class="transfert"><span><b>' + esc(x.de) + '</b> ➔ <b>' + esc(x.a) + '</b></span><span class="pos">' + x.montant.toFixed(2) + ' €</span></li>'; }).join('') + '</ul>';
  $('sectionResume').innerHTML = h + '</div>';
}

/* ============================================================
   Administration
   ============================================================ */
function afficherOngletAdmin(o) {
  adminOnglet = o;
  ['users', 'projets', 'logs', 'params'].forEach(function (n) {
    $('admin_' + n).classList.toggle('cache', n !== o);
    $('tab_' + n).className = n === o ? 'actif' : '';
  });
  if (o === 'users') chargerUtilisateursAdmin();
  if (o === 'projets') rendreAdminProjets();
  if (o === 'logs') chargerLogs();
  if (o === 'params') chargerParametres();
}
['users', 'projets', 'logs', 'params'].forEach(function (n) { $('tab_' + n).addEventListener('click', function () { afficherOngletAdmin(n); }); });

async function chargerUtilisateursAdmin() {
  try { adminUsers = await appel('listerUtilisateurs'); rendreUtilisateursAdmin(); } catch (e) { gererErreur(e); }
}
function rendreUtilisateursAdmin() {
  $('tableUsers').querySelector('tbody').innerHTML = adminUsers.map(function (u) {
    var moi = utilisateur && u.identifiant === utilisateur.identifiant;
    var etat = (u.actif ? '<span class="pos">Actif</span>' : '<span class="neg">Désactivé</span>') +
      (u.mdpTemp ? '<br><span class="petit-texte">code provisoire</span>' : '') + (!u.pinDefini ? '<br><span class="petit-texte">PIN non défini</span>' : '');
    var actions = moi ? '<span class="petit-texte">vous</span>' :
      '<button class="btn clair" data-act="reset" data-id="' + esc(u.identifiant) + '" title="Réinitialiser le code d\'accès">🔑</button> ' +
      '<button class="btn clair" data-act="actif" data-id="' + esc(u.identifiant) + '" title="' + (u.actif ? 'Désactiver' : 'Activer') + '">' + (u.actif ? '🚫' : '✅') + '</button> ' +
      '<button class="btn clair" data-act="role" data-id="' + esc(u.identifiant) + '" title="Changer le rôle">🛡️</button> ' +
      '<button class="btn rouge" data-act="suppr" data-id="' + esc(u.identifiant) + '" title="Supprimer">🗑️</button>';
    return '<tr><td><b>' + esc(u.nom) + '</b><br><span class="petit-texte">@' + esc(u.identifiant) + '</span></td>' +
      '<td><span class="role ' + (u.role === 'admin' ? 'admin' : 'user') + '">' + (u.role === 'admin' ? 'Admin' : 'Utilisateur') + '</span></td>' +
      '<td class="petit-texte">' + etat + '</td><td class="petit-texte">' + esc(u.derniere || '—') + '</td><td class="act">' + actions + '</td></tr>';
  }).join('') || '<tr><td colspan="5" class="vide">Aucun utilisateur.</td></tr>';
}
$('tableUsers').addEventListener('click', async function (e) {
  var t = e.target.closest('[data-act]'); if (!t) return;
  var id = t.dataset.id, u = adminUsers.find(function (x) { return x.identifiant === id; });
  if (!u) return;
  try {
    if (t.dataset.act === 'reset') {
      var mdp = await saisir("Réinitialiser le code d'accès", 'Nouveau code d\'accès provisoire pour « ' + u.nom + ' » (8 caractères min.). Son PIN sera aussi à redéfinir.', genererMdp());
      if (!mdp) return;
      await appel('reinitialiserCode', id, mdp);
      await afficherModale("Code d'accès réinitialisé", 'Utilisateur : ' + u.nom + "\nCode d'accès provisoire : " + mdp + "\n\nCommunique-le à l'utilisateur : il devra le remplacer par le sien à sa prochaine connexion.");
    } else if (t.dataset.act === 'actif') {
      await appel('modifierUtilisateur', id, { actif: !u.actif });
    } else if (t.dataset.act === 'role') {
      var nouveau = u.role === 'admin' ? 'user' : 'admin';
      if (!(await confirmer('Changer le rôle', '« ' + id + ' » deviendra ' + (nouveau === 'admin' ? 'administrateur' : 'simple utilisateur') + ' et devra se reconnecter.'))) return;
      await appel('modifierUtilisateur', id, { role: nouveau });
    } else if (t.dataset.act === 'suppr') {
      if (!(await confirmer("Supprimer l'utilisateur", 'Supprimer définitivement le compte « ' + id + ' » ?', 'Supprimer'))) return;
      await appel('supprimerUtilisateur', id);
    }
    chargerUtilisateursAdmin();
  } catch (err) { gererErreur(err); }
});
$('btnGenMdp').addEventListener('click', function () { $('admNouvMdp').value = genererMdp(); });
$('btnRafraichirUsers').addEventListener('click', chargerUtilisateursAdmin);
$('btnCreerUser').addEventListener('click', async function () {
  var d = { nom: $('admNouvNom').value.trim(), role: $('admNouvRole').value, code: $('admNouvMdp').value };
  if (!d.nom || !d.code) { afficherModale('Champs manquants', "Le nom et le code d'accès provisoire sont obligatoires."); return; }
  try {
    await appel('creerUtilisateur', d);
    await afficherModale('Utilisateur créé', 'Nom : ' + d.nom + "\nCode d'accès provisoire : " + d.code + "\n\nCommunique-lui ce code : il devra le remplacer par le sien et choisir son PIN à sa première connexion.");
    $('admNouvNom').value = ''; $('admNouvMdp').value = ''; chargerUtilisateursAdmin();
  } catch (e) { gererErreur(e); }
});

function rendreAdminProjets() {
  $('tableAdminProjets').querySelector('tbody').innerHTML = projets.map(function (b) {
    return '<tr><td><b>' + esc(b.titre || 'Sans titre') + '</b><br><span class="petit-texte">' + b.depenses.length + ' dépense(s)</span></td>' +
      '<td class="petit-texte">' + (b.statut === 'cloture' ? '🔒 Clôturé' : 'Ouvert') + '</td><td class="petit-texte">' + esc(b.creePar || '—') + '</td>' +
      '<td class="petit-texte">' + (accesAffiches(b).length ? esc(accesAffiches(b).join(', ')) + (b.accesEnAttente ? ' <i>(en attente)</i>' : '') : '<span style="color:#b45309">Aucun</span>') + '</td>' +
      '<td class="act"><button class="btn primaire" data-acces="' + esc(b.id) + '" title="Affecter à des utilisateurs">🔐 Accès</button> ' +
      '<button class="btn rouge" data-suppr="' + esc(b.id) + '" title="Supprimer">🗑️</button></td></tr>';
  }).join('') || '<tr><td colspan="5" class="vide">Aucun projet.</td></tr>';
}
async function gererAcces(id) {
  var b = projets.find(function (x) { return x.id === id; }); if (!b) return;
  try {
    var users = (await appel('listerUtilisateurs')).filter(function (u) { return u.actif && u.role !== 'admin'; });
    var actuels = b.acces;
    var noeud = document.createElement('div');
    noeud.innerHTML = '<p class="petit-texte">Les administrateurs et le créateur du projet y ont toujours accès.</p>' +
      (users.length === 0 ? '<p class="petit-texte">Aucun utilisateur actif à affecter. Crée-en dans l\'onglet Utilisateurs.</p>'
        : '<div class="liste-cases">' + users.map(function (u) {
          return '<label><input type="checkbox" data-uid="' + esc(u.identifiant) + '"' + (actuels.indexOf(u.identifiant) !== -1 ? ' checked' : '') + '> <b>' + esc(u.nom) + '</b> <span class="petit-texte">@' + esc(u.identifiant) + '</span></label>';
        }).join('') + '</div>');
    var r = await modale({ titre: 'Accès : ' + (b.titre || 'Sans titre'), noeud: noeud, annuler: true, ok: 'Enregistrer' });
    if (!r.ok) return;
    var choisis = Array.from(noeud.querySelectorAll('input[data-uid]:checked')).map(function (c) { return c.dataset.uid; });
    var gardes = actuels.filter(function (i) { return !users.some(function (u) { return u.identifiant === i; }); }); // comptes désactivés / admins déjà présents
    b.acces = await appel('definirAcces', id, choisis.concat(gardes));
    sauverProjets(); rendreAdminProjets();
  } catch (e) { gererErreur(e); }
}
$('tableAdminProjets').addEventListener('click', async function (e) {
  var a = e.target.closest('[data-acces]');
  if (a) { gererAcces(a.dataset.acces); return; }
  var t = e.target.closest('[data-suppr]'); if (!t) return;
  var id = t.dataset.suppr, b = projets.find(function (x) { return x.id === id; });
  if (!(await confirmer('Supprimer le projet', 'Supprimer définitivement « ' + (b ? b.titre : id) + ' » avec toutes ses dépenses et ses remboursements ? Cette action est irréversible.', 'Supprimer'))) return;
  try {
    await appel('supprimerBudget', id);
    projets = projets.filter(function (x) { return x.id !== id; }); sauverProjets(); retirerDirty(id);
    if (idActuel === id) { idActuel = null; $('corpsApplication').classList.add('cache'); }
    majStatut(); afficherSelecteur(); rendreAdminProjets();
  } catch (err) { gererErreur(err); }
});

async function chargerLogs() { try { adminLogs = await appel('lireLogs', 300); rendreLogs(); } catch (e) { gererErreur(e); } }
function rendreLogs() {
  var q = norm($('inputFiltreLogs').value);
  var lignes = adminLogs.filter(function (l) { return !q || norm(l.utilisateur + ' ' + l.action + ' ' + l.details).includes(q); });
  $('tableLogs').querySelector('tbody').innerHTML = lignes.map(function (l) {
    return '<tr><td class="petit-texte" style="white-space:nowrap">' + esc(l.date) + '</td><td class="petit-texte">' + esc(l.utilisateur) + '</td><td class="petit-texte gras">' + esc(l.action) + '</td><td class="petit-texte">' + esc(l.details) + '</td></tr>';
  }).join('') || '<tr><td colspan="4" class="vide">Aucune entrée.</td></tr>';
}
$('inputFiltreLogs').addEventListener('input', rendreLogs);
$('btnRafraichirLogs').addEventListener('click', chargerLogs);

async function chargerParametres() {
  try { var p = await appel('lireParametres'); $('prmAdmin').value = p.dureeAdminJours; $('prmUser').value = p.dureeUserJours; $('prmElev').value = p.dureeElevationMin; } catch (e) { gererErreur(e); }
}
$('btnEnregParams').addEventListener('click', async function () {
  try {
    var p = await appel('definirParametres', { dureeAdminJours: $('prmAdmin').value, dureeUserJours: $('prmUser').value, dureeElevationMin: $('prmElev').value });
    $('prmAdmin').value = p.dureeAdminJours; $('prmUser').value = p.dureeUserJours; $('prmElev').value = p.dureeElevationMin;
    afficherModale('Paramètres enregistrés', 'Session administrateurs : ' + p.dureeAdminJours + ' jour(s)\nSession utilisateurs : ' + p.dureeUserJours + ' jour(s)\nMode administrateur temporaire : ' + p.dureeElevationMin + ' minute(s)\n\nS\'applique aux prochaines connexions et activations.');
  } catch (e) { gererErreur(e); }
});

/* ============================================================
   Sauvegarde / restauration (copie de secours sur ton appareil)
   ============================================================ */
function exporter() {
  var data = { application: 'Le Bon Compte', version: VERSION, exporteLe: new Date().toISOString(), projets: projets };
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = 'le-bon-compte-sauvegarde-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
}
$('fichierImport').addEventListener('change', function (e) {
  var fichier = e.target.files[0]; e.target.value = '';
  if (!fichier) return;
  var lecteur = new FileReader();
  lecteur.onload = async function () {
    try {
      var data = JSON.parse(lecteur.result);
      var liste = Array.isArray(data) ? data : (data.projets || (data.idBudget || data.id ? [data] : null));
      if (!liste) throw new Error('format');
      var ajoutes = 0, maj = 0, ignores = 0;
      liste.map(normaliser).forEach(function (n) {
        var ex = projets.find(function (p) { return p.id === n.id; });
        if (!ex) { n.creePar = n.creePar || (utilisateur ? utilisateur.identifiant : ''); projets.push(n); marquerDirty(n.id); ajoutes++; }
        else if (n.modifieLe > ex.modifieLe) { n.acces = ex.acces; projets[projets.indexOf(ex)] = n; marquerDirty(n.id); maj++; }
        else ignores++;
      });
      sauverProjets(); majStatut(); afficherSelecteur(); rendreDashboard(); synchroniser();
      await afficherModale('Restauration terminée', ajoutes + ' projet(s) ajouté(s), ' + maj + ' mis à jour, ' + ignores + ' inchangé(s). Ils seront envoyés au serveur dès que possible.');
    } catch (err) { afficherModale('Fichier invalide', "Ce fichier n'est pas une sauvegarde de Le Bon Compte."); }
  };
  lecteur.readAsText(fichier);
});

/* ============================================================
   Menu, installation, divers
   ============================================================ */
$('btnMenu').addEventListener('click', function (e) { e.stopPropagation(); $('menu').classList.toggle('cache'); });
document.addEventListener('click', function (e) { if (!e.target.closest('#menu')) $('menu').classList.add('cache'); });
var invitationInstall = null;
window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); invitationInstall = e; $('menuInstaller').classList.remove('cache'); });
window.addEventListener('appinstalled', function () { invitationInstall = null; $('menuInstaller').classList.add('cache'); });
$('menu').addEventListener('click', function (e) {
  var t = e.target.closest('[data-menu]'); if (!t) return;
  $('menu').classList.add('cache');
  var a = t.dataset.menu;
  if (a === 'compte') ouvrirCompte();
  else if (a === 'admin') afficherVue('admin');
  else if (a === 'verrouiller') afficherPin();
  else if (a === 'export') exporter();
  else if (a === 'import') $('fichierImport').click();
  else if (a === 'installer' && invitationInstall) { invitationInstall.prompt(); invitationInstall = null; }
  else if (a === 'apropos') afficherModale('À propos', 'Le Bon Compte — ' + VERSION + '\n\nVersion hébergée sur GitHub : tes données restent dans ton Google Sheet, avec une copie sur cet appareil pour travailler hors ligne.\n\nVincent LEFRANT\ncontact@vincentlefrant.fr');
  else if (a === 'deconnexion') deconnexion();
});
$('btnPleinEcran').addEventListener('click', function () {
  if (!document.fullscreenElement) { if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {}); }
  else if (document.exitFullscreen) document.exitFullscreen();
});

$('versionBadge').textContent = VERSION;
majUtilisateurEffectif(); majBoutonElevation();
window.onload = demarrer;
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
}
