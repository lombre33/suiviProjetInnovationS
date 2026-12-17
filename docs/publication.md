# Mise en ligne du widget : `prod` n'avance que sur CI verte

Le widget en service est ce que **GitHub Pages** sert (`https://lombre33.github.io/suiviProjetInnovationS/`). Depuis le 17/12/2026 (constat E3 de l'audit du 15/12/2026, « `main` est la production, sans barrière »), Pages sert la branche **`prod`**, et non plus `main`.

| Branche | Rôle |
| --- | --- |
| `main` | Le travail. On y pousse comme avant, sans pull request. |
| `prod` | Ce que les utilisateurs voient. Elle n'avance que par le job `publier` de `.github/workflows/tests.yml`. |

## Comment `prod` avance

1. Un push sur `main` lance la CI (`tests.yml`) : le job `headless-suite` (suite complète, filet du lanceur de tests, lien UB Invest) et le job `parcours` (le vrai widget, 3 passes).
2. **Quand les deux sont verts**, le job `publier` avance `prod` au commit EXACT qui vient d'être testé, puis demande la construction du site.
3. Si un job est rouge ou annulé, `publier` ne tourne pas : `prod` reste où elle était, les utilisateurs gardent la version d'avant. Rien à défaire.

Délai : la mise en ligne arrive quand la CI a fini (≈ 15 à 20 minutes après le push), plus la construction de Pages (≈ 1 minute) et le cache du navigateur (jusqu'à 10 minutes).

Garde-fous du job `publier` (relus par `tests/suite-publication-prod.js`) : il attend tous les autres jobs, ne tourne que pour un push sur `main`, ne pousse jamais de force, ne recule jamais (une CI lente qui finit après une plus récente ne ramène pas `prod` en arrière), échoue bruyamment si l'historique a divergé, et seul il a le droit d'écrire.

## Réglage à faire une seule fois (propriétaire du dépôt)

Settings → Pages → *Build and deployment* → Source : *Deploy from a branch* → Branch : **`prod`**, dossier **`/ (root)`** → Save.
Lien direct : https://github.com/lombre33/suiviProjetInnovationS/settings/pages

La branche `prod` est créée par le premier passage vert du job `publier` : ne fais le réglage qu'une fois qu'elle existe (https://github.com/lombre33/suiviProjetInnovationS/tree/prod). Tant que le réglage n'est pas fait, Pages sert toujours `main` et rien ne change pour personne.

## Revenir en arrière

- **Un commit livré est mauvais** : `git revert <commit>` sur `main` et push ; la CI passe au vert, `prod` avance sur le revert. Rien à toucher sur `prod`.
- **Urgence, sans attendre la CI** : Settings → Pages → Branch → `main` remet l'ancien fonctionnement (le site sert `main` directement) ; à refaire repasser sur `prod` ensuite.
- **La CI est rouge pour une raison étrangère au code** (installation de Chromium, réseau) : dans l'onglet Actions, ouvrir l'exécution puis *Re-run failed jobs* ; `publier` part tout seul quand les jobs sont verts.

## Vérifier ce qui est en ligne

`git log -1 origin/prod` donne le commit en ligne ; l'onglet Actions montre, pour chaque push sur `prod`, l'exécution « pages build and deployment ». Un commit de `main` qui n'est pas encore sur `prod` : `git log origin/prod..origin/main` (sa CI n'a pas fini, ou elle est rouge).
