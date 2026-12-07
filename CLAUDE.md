# Consignes pour les sessions de développement

Widget Grist en HTML/CSS/JS sans framework ni build (voir `README.md`). Tests : `node tests/run-headless.js`.

## Interface : lisible d'abord (règle d'Antoine, 07/12/2026)

L'interface EST la fonctionnalité : une première version « brouillonne, illisible pour un humain » n'est pas livrée.
**Avant de coder ou de livrer toute page, fenêtre, volet ou tableau, lire `docs/ui-guidelines.md`** et passer sa checklist (§10).
L'essentiel :

- Un écran se lit en trois temps : **où est le problème** (une ligne de puces) → **lequel** (un tableau, une ligne = un fait) → **quoi faire** (une action par ligne, à droite).
- Chaque information n'est dite **qu'une fois** à l'écran ; le détail d'une ligne est une liste (sujet · constat · action), jamais un paragraphe.
- Budget par écran : ≤ 5 tailles de police, ≤ 4 couleurs de texte, ≤ 2 pastilles par ligne, pastille ou bouton ≤ 3 mots, aucun paragraphe de plus de 2 lignes (le long va dans une bulle « ? »).
- Modèle à imiter : la page Instances (`css/instances.css`). Capture à 1100 px, dépliée, jointe à chaque livraison d'interface.
- **Toute maquette proposée à Antoine est interactive** (cliquable, données fictives, 1100 px), jamais une image statique. Nouvelle page ou refonte : maquette interactive validée avant le code ; un bloc d'une page existante : mini-maquette interactive ; micro-modification : pas de maquette, une capture. Une version live déjà validée par Antoine n'est pas refaite : micro-modifications seulement.

## Conventions du dépôt

- Travailler sur `main` et pousser sans PR ; `git fetch` / `git pull` avant de pousser (d'autres fils travaillent en parallèle).
- Répondre en français. Chaque correction de bug s'accompagne d'un test de non-régression.
- Modale projet : les validations ne bloquent **qu'à la création** (règle d'Antoine, 07/12/2026 : « en modif c'est juste en orange ») ; en modification, jamais de blocage ni de rouge. Toute nouvelle validation s'ajoute dans `collectIssues()` / `blockingIssue()` de `project-modal.js`, avec une ligne dans `tests/suite-project-modal-edition-jamais-bloquante.js`.
- Classes CSS `in-*` (`css/instances.css`) : `grep` le nom avant de l'utiliser, un homonyme écrase le composant en silence.
