// ---------------------------------------------------------------
// API.gs — à AJOUTER comme nouveau fichier dans ton projet Apps Script.
// Il n'a besoin d'aucune modification de Code.gs ni de Index.html :
// l'ancienne application intégrée continue de fonctionner, et l'application
// hébergée sur GitHub Pages appelle ces mêmes fonctions via ce point d'entrée.
// La sécurité reste celle de l'application : code d'accès + jeton signé (HMAC).
// ---------------------------------------------------------------

/** Table des fonctions appelables depuis l'extérieur (construite à l'appel : l'ordre de chargement des fichiers n'a pas d'importance). */
function apiFonctions_() {
  return {
    authentifier: authentifier,
    verifierSession: verifierSession,
    verifierPin: verifierPin,
    journaliserDeconnexion: journaliserDeconnexion,
    configurerCompte: configurerCompte,
    chargerTout: chargerTout,
    sauvegarderBudget: sauvegarderBudget,
    listerUtilisateurs: listerUtilisateurs,
    creerUtilisateur: creerUtilisateur,
    modifierUtilisateur: modifierUtilisateur,
    reinitialiserCode: reinitialiserCode,
    supprimerUtilisateur: supprimerUtilisateur,
    definirAcces: definirAcces,
    supprimerBudget: supprimerBudget,
    lireLogs: lireLogs
  };
}

/** Requête : POST (corps texte) { "fn": "nomDeFonction", "args": [ ... ] }  →  { ok: true, data } ou { ok: false, error } */
function doPost(e) {
  var rep;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var f = apiFonctions_()[String(req.fn || '')];
    if (!f) throw new Error('Fonction inconnue.');
    var args = Array.isArray(req.args) ? req.args : [];
    rep = { ok: true, data: f.apply(null, args) };
  } catch (err) {
    rep = { ok: false, error: String((err && err.message) || err).replace(/^Error:\s*/, '') };
  }
  return ContentService.createTextOutput(JSON.stringify(rep)).setMimeType(ContentService.MimeType.JSON);
}
