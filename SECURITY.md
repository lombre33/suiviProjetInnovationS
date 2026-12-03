# Signaler une vulnérabilité

Si vous pensez avoir trouvé une faille de sécurité dans ce widget (injection de code, fuite de données du document Grist, contournement des
droits d'accès, bibliothèque embarquée vulnérable…), **ne l'indiquez pas dans une issue publique** : le détail d'une faille ne doit pas être
divulgué avant qu'elle soit corrigée.

## Comment nous écrire

1. **Politique de divulgation de l'État** : https://vdp.numerique.gouv.fr/p/Send-a-report — le canal à privilégier.
2. **Directement auprès de l'auteur** : via son profil GitHub, https://github.com/lombre33. Si aucun moyen de contact privé n'y figure, ouvrez une issue
   qui dit seulement « je souhaite signaler une vulnérabilité, comment vous joindre en privé ? », **sans aucun détail technique** : un contact privé vous
   sera proposé.

Merci d'indiquer : la page ou le fichier concerné, la façon de reproduire le problème, et ce qu'il permettrait de faire (lire, modifier, supprimer des données).

## Ce que vous pouvez attendre

- un accusé de réception dès que le message est lu ;
- une correction dans le dépôt (branche `main`), avec un test qui empêche le retour de la faille.

## Versions concernées

Seule la dernière version de la branche `main` est maintenue : le widget est servi tel quel depuis le dépôt, il n'y a pas de version plus ancienne à corriger.

## Ce qui est volontaire

Le widget demande l'accès complet (`full`) au document Grist, crée lui-même ses tables et colonnes, et garde des préférences d'affichage dans le
navigateur : ce sont des choix de conception expliqués dans le [`README`](README.md), pas des failles.
