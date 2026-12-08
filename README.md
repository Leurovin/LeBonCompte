# Le Bon Compte — version hors ligne

Partage de dépenses entre amis. Application 100 % statique : aucun serveur, aucun Google Apps Script.
Les données restent dans le navigateur de l'appareil (localStorage) et l'appli fonctionne sans réseau
après la première visite (service worker + PWA installable).

## Publier sur GitHub Pages

1. Crée un dépôt GitHub (ex. `le-bon-compte`) et envoie-y tout le contenu de ce dossier à la racine.
2. Dépôt > Settings > Pages > Source : **GitHub Actions** (le workflow `.github/workflows/pages.yml` déploie à chaque push sur `main`).
   Alternative sans workflow : Source « Deploy from a branch », branche `main`, dossier `/ (root)`.
3. L'adresse sera `https://<ton-compte>.github.io/le-bon-compte/`.
4. Ouvre-la une fois avec du réseau, puis « Installer l'application » (Menu, ou « Ajouter à l'écran d'accueil »).

## Sauvegarde et partage

- Menu > **Sauvegarder** : télécharge un fichier JSON de tous les projets.
- Menu > **Restaurer** : fusionne un fichier JSON (par projet, la modification la plus récente gagne).
- Pour partager un projet avec un autre appareil : sauvegarde ici, restaure là-bas.
- Les données sont propres à chaque navigateur/appareil : fais des sauvegardes régulières.

## Récupérer les projets de l'ancienne version (Apps Script)

Dans l'ancienne application, sur l'appareil où les projets sont synchronisés, ouvre la console du navigateur (F12) et lance :

```js
copy(JSON.stringify(Object.keys(localStorage).filter(k => k.startsWith('lbc_b_')).map(k => JSON.parse(localStorage[k]))))
```

Colle le résultat dans un fichier `ancien.json`, puis Menu > Restaurer dans la nouvelle version.

## Mise à jour

Après toute modification des fichiers, incrémente `VERSION_CACHE` dans `sw.js` pour que les appareils récupèrent la nouvelle version.

## Ce qui change par rapport à la version Apps Script

Retirés (inutiles sans serveur) : connexion par code d'accès, PIN, administration des utilisateurs, affectation des projets, journal.
Conservés : tableau de bord et filtres, projets, participants, dépenses, remboursements, soldes et remboursements conseillés, clôture/réouverture.
