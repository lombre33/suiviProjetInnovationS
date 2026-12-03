# Copie de test de la CSP (temporaire)

Le widget réel (`../index.html`) n'a pas de politique de contenu (CSP) depuis l'incident du 03/12/2026 (voir `../tests/suite-demarrage-reel.js`).
Cette page est **le même widget, sous la CSP en liste blanche**, avec un panneau « Diagnostic CSP » en bas à gauche : il liste chaque blocage
avec le texte complet de la politique qui l'a causé, et les en-têtes de politique réellement reçus par la page.

**Utilisation** : ajouter un widget personnalisé (accès complet) sur une COPIE du document Grist, avec l'adresse
`https://lombre33.github.io/suiviProjetInnovationS/test-csp/`, l'ouvrir, puis « Copier le rapport » du panneau.

`index.html` est une copie figée de `../index.html` (chemins en `../`, CSP, `csp-diagnostic.js`) : la régénérer si les scripts du widget changent.
**À supprimer** (dossier entier) une fois la CSP validée en réel ou abandonnée.

## Résultat du 1er essai (03/12/2026, Firefox, Grist de numerique.gouv.fr)

Sous la CSP stricte (sans `'unsafe-eval'`), le seul blocage réel : `eval` dans `https://docs.getgrist.com/grist-plugin-api.js:251` ; `window.grist` n'est jamais défini
(l'API de Grist plante à son démarrage), les scripts du widget, eux, se chargent. Aucune 2e politique n'est reçue (en-têtes GitHub Pages sans CSP).
Essai suivant : `script-src` avec `'unsafe-eval'` (l'API de Grist en a besoin ; la CSP garde l'interdiction des scripts en ligne et la liste blanche des adresses).
