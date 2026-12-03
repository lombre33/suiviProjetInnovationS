# Copie de test de la CSP (temporaire)

Le widget réel (`../index.html`) n'a pas de politique de contenu (CSP) depuis l'incident du 03/12/2026 (voir `../tests/suite-demarrage-reel.js`).
Cette page est **le même widget, sous la CSP en liste blanche**, avec un panneau « Diagnostic CSP » en bas à gauche : il liste chaque blocage
avec le texte complet de la politique qui l'a causé, et les en-têtes de politique réellement reçus par la page.

**Utilisation** : ajouter un widget personnalisé (accès complet) sur une COPIE du document Grist, avec l'adresse
`https://lombre33.github.io/suiviProjetInnovationS/test-csp/`, l'ouvrir, puis « Copier le rapport » du panneau.

`index.html` est une copie figée de `../index.html` (chemins en `../`, CSP, `csp-diagnostic.js`) : la régénérer si les scripts du widget changent.
**À supprimer** (dossier entier) une fois la CSP validée en réel ou abandonnée.
