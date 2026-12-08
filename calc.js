/* Calculs purs (en centimes), sans accès au DOM : testables sous Node. */
(function (root) {
  function soldesDe(amis, depenses, remboursements) {
    var s = {};
    (amis || []).forEach(function (a) { s[a.nom] = 0; });
    function add(n, v) { s[n] = (s[n] || 0) + v; }
    (depenses || []).forEach(function (d) {
      var tot = Math.round(d.montant * 100);
      add(d.payePar, tot);
      var parts = d.partagePar || [], n = parts.length;
      if (!n) return;
      var base = Math.trunc(tot / n), reste = tot - base * n;
      parts.forEach(function (p, i) { add(p, -(base + (i < reste ? 1 : 0))); });
    });
    (remboursements || []).forEach(function (r) {
      var m = Math.round(r.montant * 100);
      add(r.payeur, m); add(r.receveur, -m);
    });
    return s;
  }

  function transfertsSuggeres(soldes) {
    var deb = [], cre = [];
    Object.keys(soldes).forEach(function (nom) {
      var v = soldes[nom];
      if (v < 0) deb.push({ nom: nom, v: -v }); else if (v > 0) cre.push({ nom: nom, v: v });
    });
    deb.sort(function (a, b) { return b.v - a.v; });
    cre.sort(function (a, b) { return b.v - a.v; });
    var t = [], i = 0, j = 0;
    while (i < deb.length && j < cre.length) {
      var m = Math.min(deb[i].v, cre[j].v);
      t.push({ de: deb[i].nom, a: cre[j].nom, montant: m / 100 });
      deb[i].v -= m; cre[j].v -= m;
      if (deb[i].v === 0) i++;
      if (cre[j].v === 0) j++;
    }
    return t;
  }

  function resumeProjet(p) {
    var dep = p.depenses || [];
    var s = soldesDe(p.amis, dep, p.remboursements);
    var total = dep.reduce(function (a, x) { return a + Math.round(x.montant * 100); }, 0);
    var vals = Object.keys(s).map(function (k) { return s[k]; });
    var reste = vals.filter(function (v) { return v > 0; }).reduce(function (a, v) { return a + v; }, 0);
    return { total: total, reste: reste, nbDep: dep.length, nbAmis: (p.amis || []).length,
             rembourse: dep.length > 0 && vals.every(function (v) { return v === 0; }) };
  }

  var api = { soldesDe: soldesDe, transfertsSuggeres: transfertsSuggeres, resumeProjet: resumeProjet };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calc = api;
})(typeof self !== 'undefined' ? self : this);
