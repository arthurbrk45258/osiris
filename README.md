# Osiris — Réservations client

Interface client dans le thème de l’espace équipe Osiris : tables, places restantes et profils Instagram sont chargés depuis Supabase. Les réservations sont créées par une fonction PostgreSQL qui verrouille la table pendant la vérification des places; aucune réservation ou donnée client n’est enregistrée dans le navigateur.

## Configuration Supabase

1. Dans Supabase → **SQL Editor**, exécuter [`supabase/schema.sql`](supabase/schema.sql).
2. Le script crée 30 lignes d’inventaire désactivées (`T01` à `T30`) : les catégories, capacités et tarifs réels doivent être renseignés avant de publier des disponibilités. Activez chaque table uniquement après avoir configuré ces valeurs. Les capacités sont les valeurs exactes de chaque table, pas les fourchettes indicatives.
3. Configurez les tables en remplaçant les exemples par la répartition réellement souhaitée. Exemple pour une table :

   ```sql
   update public.customer_tables
   set display_name = 'Ultra 1',
       category = 'Ultra',
       capacity = 17,
       price_min = 150,
       price_max = 150,
       map_x = 25,
       map_y = 25,
       is_active = true
   where table_id = 'T01';
   ```

   Catégories permises : `Ultra`, `Royal`, `Mini Royal`, `Piste / Estrade`, `VIP`, `Rotonde`, `Carré`. Tarifs et capacités sont propres à chaque table; ajustez aussi `map_x`/`map_y` (0–100) pour leur position sur le plan. Les 30 lignes initiales sont des emplacements neutres : aucune catégorie ou capacité n’a été inventée.
4. Les fonctions publiques `get_customer_table_availability` et `create_customer_reservation` sont les seules opérations ouvertes aux visiteurs. Le script n’accorde aucune lecture publique directe des coordonnées personnelles. Par défaut, aucun utilisateur Auth ne peut consulter les réservations. Pour autoriser un employé, ajoutez explicitement son UUID à la liste blanche depuis le SQL Editor :

   ```sql
   insert into public.customer_reservation_staff (user_id)
   values ('UUID_DU_COMPTE_AUTH');
   ```

   Les employés inscrits dans `customer_reservation_staff` peuvent consulter les réservations et en changer le statut. L’écran de l’application équipe devra lire cette table pour afficher ces nouvelles demandes; son code n’est pas présent dans ce dépôt.

Le navigateur utilise le lien Supabase et la clé publishable configurés dans [`supabase-config.js`](supabase-config.js). Cette clé est destinée à être publique; les protections des données reposent sur les permissions SQL et les fonctions RPC, jamais sur le secret `service_role`. Le script utilise sa propre liste blanche `customer_reservation_staff` et ne dépend d’aucune table `workspace_members`. Le projet doit avoir l’API Data activée pour les fonctions RPC.

## Fonctionnement

- Le site demande les disponibilités pour la date sélectionnée et actualise l’affichage toutes les 15 secondes, sans cache HTTP.
- Les visiteurs voient les catégories, prix, places restantes et identifiants Instagram des demandes en attente ou confirmées; nom, e-mail, téléphone et message ne sont pas inclus dans les données publiques.
- Une réservation n’est acceptée que si la capacité est encore disponible au moment de l’écriture en base. Les tables complètes et les réservations qui dépasseraient leur capacité sont refusées.
- Seuls les vendredis et samedis futurs peuvent être réservés.
- Les demandes sont créées au statut `pending`. Les membres de l’équipe doivent les confirmer dans leur interface de gestion.

## Développement et déploiement

Le site est statique et n’utilise aucun stockage local. Ouvrir `index.html` via un serveur HTTP local ou le déployer sur GitHub Pages. Après modification de `supabase-config.js`, publier les changements du site. L’exécution de la migration SQL et la configuration de l’inventaire sont nécessaires avant que des tables apparaissent.
