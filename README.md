# Le Bon Compte — interface GitHub Pages + serveur Apps Script

L'interface est hébergée sur GitHub Pages. Les **données, les comptes, les rôles, les PIN et le journal restent dans ton Google Sheet**
(via ton Apps Script actuel). Une copie des projets est gardée dans l'appareil : sans réseau tu consultes et tu modifies,
et tout est renvoyé au serveur au retour de la connexion (badge « En attente » puis « Synchronisé »).

## 1. Ajouter l'API à ton Apps Script (une seule fois)

1. Ouvre ton projet Apps Script (Extensions > Apps Script depuis le Sheet).
2. Fichiers > **+ > Script** : nomme-le `API` et colle le contenu du fichier `API.gs` (fourni à part, il ne va **pas** sur GitHub). Dans `Code.gs`, une seule ligne à changer dans `authentifier()` : `var exp = Date.now() + dureeSessionMs_(u.role);`. `Index.html` ne change pas.
3. **Déployer > Gérer les déploiements** > ton déploiement Application Web > crayon > Version : **Nouvelle version** > Déployer.
   Réglages : *Exécuter en tant que* **Moi** ; *Qui a accès* **Tous les utilisateurs** (la sécurité est assurée par le code d'accès et le jeton signé de l'application).
4. Copie l'URL de l'application web (elle se termine par `/exec`).

## 2. Publier sur GitHub Pages

1. Crée un dépôt et envoie-y tout le contenu de ce dossier à la racine.
2. Settings > Pages > Source : **GitHub Actions** (workflow fourni). Adresse : `https://<compte>.github.io/<dépôt>/`.
3. Colle l'URL `/exec` dans `config.js` (`API_URL`) **ou** saisis-la une fois dans l'écran de connexion (⚙️ Serveur) : elle est mémorisée sur l'appareil.
4. Connecte-toi avec ton code d'accès administrateur habituel : tes projets et tes utilisateurs sont ceux du Sheet.

## Utilisation hors ligne

- Après une première connexion avec réseau, l'appli s'ouvre et fonctionne sans réseau (PWA : « Installer l'application »).
- À la réouverture : PIN (vérifié aussi hors ligne), puis tes projets locaux.
- Hors ligne, les actions d'administration (utilisateurs, accès, journal, suppression) et la connexion initiale nécessitent le réseau.
- Menu > Sauvegarder / Restaurer : copie de secours au format JSON.

## Mise à jour

Incrémente `VERSION_CACHE` dans `sw.js` après toute modification des fichiers, pour que les appareils récupèrent la nouvelle version.
