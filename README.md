# Osiris — Réservation client

Site client responsive pour choisir une date et une table, puis envoyer une demande à confirmer par l’équipe. L’interface reprend l’identité sombre et dorée de l’espace équipe Osiris.

## Lancer le site

Ouvrir `index.html` dans un navigateur. Aucun paquet n’est nécessaire.

## Transmission des demandes

Le parcours de sélection est interactif. Pour transmettre les demandes à l’équipe, renseigner l’attribut `data-endpoint` du formulaire `#booking-form` dans `index.html` avec l’URL d’un endpoint HTTPS. Le site envoie un `POST` JSON contenant `date`, `tableId`, `tableName`, `guests`, `name`, `email`, `phone` et `message`. L’endpoint doit répondre avec un statut HTTP de succès (2xx) seulement après avoir enregistré la demande; les erreurs sont affichées au client.

Le dépôt de l’espace équipe est séparé et son schéma actuel n’expose pas de soumission publique de demandes en attente. Il faut donc mettre en place un endpoint sécurisé et son stockage, puis intégrer la validation des demandes à l’espace équipe avant d’activer l’envoi. Sans endpoint configuré, le formulaire n’affiche pas de confirmation fictive.
