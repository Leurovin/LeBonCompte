/* Le Bon Compte — version hors ligne (données stockées dans l'appareil) */
'use strict';
var VERSION = 'v3.0.0-hors-ligne';
var CLE_STOCK = 'lbc_offline_projets_v1';
var PALETTE = ['#FFADAD', '#FFD6A5', '#FDFFB6', '#CAFFBF', '#9BF6FF', '#A0C4FF', '#BDB2FF', '#FFC6FF', '#D4A5A5', '#A5D4D4'];

var $ = function (id) { return document.getElementById(id); };

/* ---------- Utilitaires ---------- */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function norm(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); }
function couleurSure(c) { return /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : '#3b82f6'; }
function euros(c) { return (c / 100).toFixed(2) + ' €'; }
function dateFr(ts) { return ts ? new Date(ts).toLocaleDateString('fr-FR') : ''; }
function dateIso(s) { var p = String(s).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : s; }
function nouvelId() { return 'PROJET_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6); }

/* ---------- Stockage ---------- */
var stockageOk = true, memoire = null;
try { localStorage.setItem('lbc_t', '1'); localStorage.removeItem('lbc_t'); } catch (e) { stockageOk = false; }

function charger() {
  try {
    var brut = stockageOk ? localStorage.getItem(CLE_STOCK) : null;
    var liste = brut ? JSON.parse(brut) : (memoire || []);
    return Array.isArray(liste) ? liste.map(normaliser) : [];
  } catch (e) { return []; }
}
function enregistrer() {
  memoire = projets;
  if (!stockageOk) return;
  try { localStorage.setItem(CLE_STOCK, JSON.stringify(projets)); }
  catch (e) { stockageOk = false; majEtat(); afficherModale('Stockage plein ou indisponible', 'Impossible d\'enregistrer sur cet appareil. Fais une sauvegarde (Menu > Sauvegarder) pour ne rien perdre.'); }
}

/* Accepte le format hors ligne ET le format de l'ancienne version (idBudget / detailsBudget). */
function normaliser(p) {
  var d = p.detailsBudget || {};
  return {
    id: String(p.id || p.idBudget || nouvelId()),
    titre: String(p.titre != null ? p.titre : (d.titre || 'Projet sans titre')),
    dateDebut: String(p.dateDebut != null ? p.dateDebut : (d.dateDebut || '')),
    dateFin: String(p.dateFin != null ? p.dateFin : (d.dateFin || '')),
    notes: String(p.notes != null ? p.notes : (d.notesObs || '')),
    statut: p.statut === 'cloture' ? 'cloture' : 'ouvert',
    clotureLe: Number(p.clotureLe) || 0,
    modifieLe: Number(p.modifieLe) || 0,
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

var projets = charger();
var idActuel = null, vueActuelle = 'dashboard';
var indexDepEdit = -1, indexRembEdit = -1;

function projet() { return projets.find(function (p) { return p.id === idActuel; }) || null; }
function ferme() { var p = projet(); return !!p && p.statut === 'cloture'; }
function touche() { var p = projet(); if (p) p.modifieLe = Math.max(Date.now(), p.modifieLe + 1); enregistrer(); }

/* ---------- Modale ---------- */
function modale(o) {
  return new Promise(function (resolve) {
    $('modaleTitre').textContent = o.titre;
    var zone = $('modaleCorps'); zone.innerHTML = '';
    if (o.message) { var p = document.createElement('p'); p.textContent = o.message; zone.appendChild(p); }
    if (o.noeud) zone.appendChild(o.noeud);
    var input = null;
    if (o.champ) {
      input = document.createElement('input'); input.type = 'text'; input.value = o.champ.valeur || '';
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
function saisir(titre, valeur) { return modale({ titre: titre, champ: { valeur: valeur }, annuler: true }).then(function (r) { return r.ok ? r.valeur : null; }); }

/* ---------- État réseau / stockage ---------- */
function majEtat() {
  var b = $('badgeEtat'), txt, cls;
  if (!stockageOk) { txt = '⚠️ Non enregistré'; cls = 'rouge'; }
  else if (!navigator.onLine) { txt = '✈️ Hors ligne'; cls = 'orange'; }
  else { txt = '💾 Sur cet appareil'; cls = 'vert'; }
  b.textContent = txt; b.className = 'pastille ' + cls;
}
window.addEventListener('online', majEtat);
window.addEventListener('offline', majEtat);

/* ---------- Navigation ---------- */
function afficherVue(v) {
  vueActuelle = v;
  $('vueDashboard').classList.toggle('cache', v !== 'dashboard');
  $('vueProjet').classList.toggle('cache', v !== 'projet');
  $('navDashboard').className = v === 'dashboard' ? 'actif' : '';
  $('navProjet').className = v === 'projet' ? 'actif' : '';
  if (v === 'dashboard') rendreDashboard();
  window.scrollTo({ top: 0 });
}
$('navDashboard').addEventListener('click', function () { afficherVue('dashboard'); });
$('navProjet').addEventListener('click', function () { afficherVue('projet'); });

function ouvrirProjet(id) { afficherVue('projet'); chargerProjet(id); }

function afficherSelecteur() {
  var s = $('selecteurBudget');
  s.innerHTML = '<option value="">-- Choisir un événement --</option>' + projets.map(function (p) {
    return '<option value="' + esc(p.id) + '">' + esc(p.titre || 'Sans titre') + (p.statut === 'cloture' ? ' 🔒' : '') + '</option>';
  }).join('');
  if (idActuel && projet()) s.value = idActuel;
}
$('selecteurBudget').addEventListener('change', function (e) {
  if (e.target.value) chargerProjet(e.target.value);
  else { idActuel = null; $('corpsApplication').classList.add('cache'); }
});

/* ---------- Tableau de bord ---------- */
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
    tuile('À rembourser', euros(totalReste), totalReste ? 'rouge-texte' : 'vert-texte') +
    tuile('Non remboursés', nonRemb, nonRemb ? 'rouge-texte' : 'vert-texte');
  $('compteurProjets').textContent = '(' + items.length + ')';

  $('listeProjets').innerHTML = items.length === 0
    ? '<div class="carte vide">' + (projets.length === 0 ? 'Aucun projet pour le moment. Crée ton premier projet ou restaure une sauvegarde (Menu).' : 'Aucun projet ne correspond.') + '</div>'
    : items.map(function (it) {
      var p = it.p, r = it.r;
      var dates = p.dateDebut ? (p.dateFin && p.dateFin !== p.dateDebut ? dateIso(p.dateDebut) + ' → ' + dateIso(p.dateFin) : dateIso(p.dateDebut)) : 'Sans date';
      var bs = p.statut === 'cloture' ? '<span class="pastille gris">🔒 Clôturé</span>' : '<span class="pastille bleu">Ouvert</span>';
      var br = r.nbDep === 0 ? '<span class="pastille">Sans dépense</span>'
        : r.rembourse ? '<span class="pastille vert">✓ Remboursé</span>'
        : '<span class="pastille rouge">À rembourser · ' + euros(r.reste) + '</span>';
      var noms = p.amis.map(function (a) { return a.nom; }).join(', ');
      return '<div class="carte projet-card" data-ouvrir="' + esc(p.id) + '">' +
        '<div class="ligne-entre" style="align-items:flex-start"><div class="minw0"><div class="titre">' + esc(p.titre || 'Sans titre') + '</div><div class="sous">' + esc(dates) + '</div></div>' +
        '<div class="montant"><b>' + euros(r.total) + '</b><small>' + r.nbDep + ' dépense(s)</small></div></div>' +
        '<div class="sous mt-s">👥 ' + (esc(noms) || 'Aucun participant') + '</div>' +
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

/* ---------- Projet : chargement, création, clôture, suppression ---------- */
function chargerProjet(id) {
  var p = projets.find(function (x) { return x.id === id; });
  if (!p) return;
  idActuel = id; indexDepEdit = -1; indexRembEdit = -1;
  $('btnAnnulerModifDepense').classList.add('cache'); $('btnAnnulerModifRemb').classList.add('cache');
  $('corpsApplication').classList.remove('cache');
  afficherSelecteur(); afficherTout();
}
function afficherTout() {
  var p = projet(); if (!p) return;
  $('inputTitreBudget').value = p.titre; $('inputDateDebut').value = p.dateDebut;
  $('inputDateFin').value = p.dateFin; $('inputNotesObs').value = p.notes;
  afficherAmis(); majFormulaires(); afficherDepenses(); afficherRemboursements(); calculerBilan(); appliquerCloture();
}
function appliquerCloture() {
  var p = projet(), f = ferme();
  $('texteStatut').innerHTML = f
    ? '🔒 Budget clôturé' + (p.clotureLe ? ' le ' + dateFr(p.clotureLe) : '') + ' — lecture seule'
    : '🔓 Budget en cours';
  $('btnCloturer').classList.toggle('cache', f);
  $('btnRouvrir').classList.toggle('cache', !f);
  document.querySelectorAll('.zone-ajout').forEach(function (el) { el.classList.toggle('cache', f); });
  ['inputTitreBudget', 'inputDateDebut', 'inputDateFin', 'inputNotesObs'].forEach(function (i) { $(i).disabled = f; });
}
$('btnCloturer').addEventListener('click', async function () {
  var p = projet(), r = Calc.resumeProjet(p);
  var msg = r.reste > 0 ? 'Il reste ' + euros(r.reste) + ' à rembourser. Clôturer quand même ? Le budget passera en lecture seule.' : 'Le budget passera en lecture seule. Clôturer ?';
  if (!(await confirmer('Clôturer le budget', msg, 'Clôturer'))) return;
  p.statut = 'cloture'; p.clotureLe = Date.now(); touche(); afficherTout(); afficherSelecteur();
});
$('btnRouvrir').addEventListener('click', async function () {
  if (!(await confirmer('Rouvrir le budget', 'Le budget redeviendra modifiable.', 'Rouvrir'))) return;
  var p = projet(); p.statut = 'ouvert'; p.clotureLe = 0; touche(); afficherTout(); afficherSelecteur();
});
$('btnNouveauBudget').addEventListener('click', function () {
  var p = normaliser({ id: nouvelId(), titre: 'Nouveau projet' });
  p.modifieLe = Date.now();
  projets.push(p); idActuel = p.id; enregistrer();
  afficherVue('projet'); chargerProjet(p.id);
});
$('btnNouveauDashboard').addEventListener('click', function () { $('btnNouveauBudget').click(); });
$('btnSupprimerProjet').addEventListener('click', async function () {
  var p = projet(); if (!p) return;
  if (!(await confirmer('Supprimer le projet', 'Supprimer définitivement « ' + p.titre + ' » avec ses dépenses et remboursements ? Pense à faire une sauvegarde avant. Action irréversible.', 'Supprimer'))) return;
  projets = projets.filter(function (x) { return x.id !== p.id; });
  idActuel = null; enregistrer(); $('corpsApplication').classList.add('cache'); afficherSelecteur();
});

['inputTitreBudget', 'inputDateDebut', 'inputDateFin', 'inputNotesObs'].forEach(function (id) {
  $(id).addEventListener('change', function () {
    if (ferme()) return;
    var p = projet(); if (!p) return;
    p.titre = $('inputTitreBudget').value; p.dateDebut = $('inputDateDebut').value;
    p.dateFin = $('inputDateFin').value; p.notes = $('inputNotesObs').value;
    touche(); afficherSelecteur();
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
  $('inputNomAmi').value = '';
  afficherAmis(); majFormulaires(); calculerBilan(); touche();
});
$('inputNomAmi').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('btnAjouterAmi').click(); });

function afficherAmis() {
  var p = projet();
  $('listeAmisDiv').innerHTML = p.amis.length === 0 ? '<p class="aide">Aucun participant.</p>'
    : p.amis.map(function (a, i) {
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
  var nouveau = ((await saisir('Renommer ' + ancien, ancien)) || '').trim();
  if (!nouveau || nouveau === ancien || p.amis.some(function (a) { return a.nom === nouveau; }) || !nomValide(nouveau)) return;
  p.amis.find(function (a) { return a.nom === ancien; }).nom = nouveau;
  p.depenses.forEach(function (d) {
    if (d.payePar === ancien) d.payePar = nouveau;
    d.partagePar = d.partagePar.map(function (x) { return x === ancien ? nouveau : x; });
  });
  p.remboursements.forEach(function (r) { if (r.payeur === ancien) r.payeur = nouveau; if (r.receveur === ancien) r.receveur = nouveau; });
  afficherTout(); touche();
}
function supprimerAmi(nom) {
  var p = projet();
  if (p.depenses.some(function (d) { return d.payePar === nom || d.partagePar.indexOf(nom) !== -1; }) ||
      p.remboursements.some(function (r) { return r.payeur === nom || r.receveur === nom; })) {
    afficherModale('Action impossible', nom + ' est lié(e) à des transactions.'); return;
  }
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
  $('cocherTous').addEventListener('change', function (e) {
    document.querySelectorAll('.case-ami').forEach(function (cb) { cb.checked = e.target.checked; });
  });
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
  var p = projet();
  var desc = $('inputDescDepense').value.trim();
  var montant = Math.round(parseFloat($('inputMontantDepense').value) * 100) / 100;
  var payePar = $('selectPayePar').value;
  var partage = Array.from(document.querySelectorAll('.case-ami:checked')).map(function (cb) { return cb.value; });
  if (!desc || isNaN(montant) || montant <= 0 || !payePar || !partage.length) { afficherModale('Erreur', 'Remplis tous les champs de la dépense.'); return; }
  var el = { description: desc, montant: montant, payePar: payePar, partagePar: partage };
  if (indexDepEdit === -1) p.depenses.push(el); else p.depenses[indexDepEdit] = el;
  reinitDepense(); afficherDepenses(); calculerBilan(); touche();
});
$('btnAnnulerModifDepense').addEventListener('click', reinitDepense);

function afficherDepenses() {
  var p = projet(), f = ferme(), total = 0;
  $('tableDepenses').querySelector('tbody').innerHTML = p.depenses.length === 0
    ? '<tr><td colspan="4" class="vide">Aucune dépense.</td></tr>'
    : p.depenses.map(function (d, i) {
      total += d.montant;
      return '<tr><td><b>' + esc(d.description) + '</b><br><span class="petit-texte">Payé par ' + esc(d.payePar) + '</span></td>' +
        '<td>' + d.montant.toFixed(2) + ' €</td><td class="petit-texte">' + esc(d.partagePar.join(', ')) + '</td>' +
        '<td class="act">' + (f ? '🔒' : '<button class="btn orange" data-edit="' + i + '">✏️</button> <button class="btn rouge" data-del="' + i + '">🗑️</button>') + '</td></tr>';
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
  $('tableRemboursements').querySelector('tbody').innerHTML = p.remboursements.length === 0
    ? '<tr><td colspan="3" class="vide">Aucun remboursement.</td></tr>'
    : p.remboursements.map(function (r, i) {
      total += r.montant;
      return '<tr><td><b>' + esc(r.payeur) + '</b> ➔ <b>' + esc(r.receveur) + '</b><br><span class="petit-texte">' + esc(r.description) + '</span></td>' +
        '<td>' + r.montant.toFixed(2) + ' €</td>' +
        '<td class="act">' + (f ? '🔒' : '<button class="btn orange" data-edit="' + i + '">✏️</button> <button class="btn rouge" data-del="' + i + '">🗑️</button>') + '</td></tr>';
    }).join('');
  $('affichageTotalRemboursements').textContent = total.toFixed(2) + ' €';
}
$('tableRemboursements').addEventListener('click', async function (e) {
  if (ferme()) return;
  var p = projet(), b = e.target.closest('button'); if (!b) return;
  if (b.dataset.edit !== undefined) {
    var i = Number(b.dataset.edit), r = p.remboursements[i]; indexRembEdit = i;
    $('selectPayeurRemb').value = r.payeur; $('selectReceveurRemb').value = r.receveur;
    $('inputMontantRemb').value = r.montant; $('inputDescRemb').value = r.description;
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
  var brut = p.depenses.reduce(function (a, b) { return a + b.montant; }, 0);
  var remb = p.remboursements.reduce(function (a, b) { return a + b.montant; }, 0);
  $('affichageCoutNetTotal').textContent = (brut - remb).toFixed(2) + ' €';
  var h = '<div class="bilan"><h4>Balances individuelles :</h4><ul>';
  Object.keys(soldes).forEach(function (n) {
    h += '<li class="solde"><span>' + esc(n) + '</span><span class="' + (soldes[n] >= 0 ? 'pos' : 'neg') + '">' + (soldes[n] / 100).toFixed(2) + ' €</span></li>';
  });
  h += '</ul><h4>Remboursements conseillés :</h4>';
  var t = Calc.transfertsSuggeres(soldes);
  h += t.length === 0 ? '<p class="aide"><i>Comptes équilibrés !</i></p>'
    : '<ul>' + t.map(function (x) { return '<li class="transfert"><span><b>' + esc(x.de) + '</b> ➔ <b>' + esc(x.a) + '</b></span><span class="pos">' + x.montant.toFixed(2) + ' €</span></li>'; }).join('') + '</ul>';
  $('sectionResume').innerHTML = h + '</div>';
}

/* ---------- Sauvegarde / restauration ---------- */
function exporter() {
  var data = { application: 'Le Bon Compte', version: VERSION, exporteLe: new Date().toISOString(), projets: projets };
  var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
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
      var entrants = liste.map(normaliser), ajoutes = 0, maj = 0, ignores = 0;
      entrants.forEach(function (n) {
        var ex = projets.find(function (p) { return p.id === n.id; });
        if (!ex) { projets.push(n); ajoutes++; }
        else if (n.modifieLe > ex.modifieLe) { projets[projets.indexOf(ex)] = n; maj++; }
        else ignores++;
      });
      enregistrer(); afficherSelecteur();
      if (idActuel && projet()) afficherTout(); else if (idActuel) { idActuel = null; $('corpsApplication').classList.add('cache'); }
      rendreDashboard();
      await afficherModale('Restauration terminée', ajoutes + ' projet(s) ajouté(s), ' + maj + ' mis à jour, ' + ignores + ' inchangé(s) (déjà à jour sur cet appareil).');
    } catch (err) { afficherModale('Fichier invalide', 'Ce fichier n\'est pas une sauvegarde de Le Bon Compte.'); }
  };
  lecteur.readAsText(fichier);
});

/* ---------- Menu, installation, divers ---------- */
$('btnMenu').addEventListener('click', function (e) { e.stopPropagation(); $('menu').classList.toggle('cache'); });
document.addEventListener('click', function (e) { if (!e.target.closest('#menu')) $('menu').classList.add('cache'); });

var invitationInstall = null;
window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); invitationInstall = e; $('menuInstaller').classList.remove('cache'); });
window.addEventListener('appinstalled', function () { invitationInstall = null; $('menuInstaller').classList.add('cache'); });

$('menu').addEventListener('click', async function (e) {
  var t = e.target.closest('[data-menu]'); if (!t) return;
  $('menu').classList.add('cache');
  var a = t.dataset.menu;
  if (a === 'export') exporter();
  else if (a === 'import') $('fichierImport').click();
  else if (a === 'installer' && invitationInstall) { invitationInstall.prompt(); invitationInstall = null; }
  else if (a === 'apropos') afficherModale('À propos', 'Le Bon Compte — ' + VERSION + '\n\nVersion hors ligne : tes données restent sur cet appareil (aucun serveur). Fais des sauvegardes régulières depuis le Menu.\n\nVincent LEFRANT\ncontact@vincentlefrant.fr');
});
$('btnPleinEcran').addEventListener('click', function () {
  if (!document.fullscreenElement) { if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {}); }
  else if (document.exitFullscreen) document.exitFullscreen();
});

/* ---------- Démarrage ---------- */
$('versionBadge').textContent = VERSION.replace('-hors-ligne', '');
majEtat();
afficherSelecteur();
afficherVue('dashboard');
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  });
}
