# Osiris — Réservation client

Site client responsive pour choisir une date et une table, puis envoyer une demande à confirmer par l’équipe. L’interface reprend l’identité sombre et dorée de l’espace équipe Osiris.

## Lancer le site

Ouvrir `index.html` dans un navigateur. Aucun paquet n’est nécessaire.

## Connexion à la base de données

Les disponibilités ne sont jamais simulées ni enregistrées dans le navigateur. Pour activer le site, renseigner l’URL d’un endpoint HTTPS dans `data-endpoint` sur le formulaire `#booking-form` dans `index.html`. Le navigateur demande les disponibilités pour la date sélectionnée en `GET` avec le paramètre `date` (format `AAAA-MM-JJ`). L’endpoint doit retourner les 12 tables avec leur capacité, les places occupées et restantes, et les identifiants Instagram rendus publics :

```json
{
  "tables": [
    {
      "id": "T01",
      "capacity": 8,
      "occupiedSeats": 3,
      "remainingSeats": 5,
      "instagramHandles": ["compte1", "compte2"]
    }
  ]
}
```

Le compte des places occupées et des places restantes doit correspondre à la capacité. Les données sont actualisées à l’ouverture, au changement de date et toutes les 15 secondes; les réponses GET ne sont pas mises en cache.

Lors d’une réservation ou d’une demande pour rejoindre une table, le navigateur envoie un `POST` JSON à la même URL avec `date`, `tableId`, `tableName`, `guests`, `name`, `instagram`, `email`, `phone` et `message`. L’endpoint doit enregistrer les données dans la base avant de répondre en succès (2xx), vérifier la capacité de façon atomique et renvoyer `409 Conflict` si la table est complète. L’adresse e-mail, le nom, le téléphone et le message ne doivent jamais être inclus dans la réponse GET; seuls les identifiants Instagram sont affichés publiquement. Les identifiants doivent être stockés dans la base et la réservation doit être visible par l’équipe.

L’URL n’est pas encore configurée : l’interface affiche alors explicitement que la connexion à la base reste à faire et désactive la réservation. Aucun faux succès ou stockage local n’est utilisé. La connexion à la base et l’intégration avec l’espace équipe seront activées à réception des informations de configuration et du schéma de base.
