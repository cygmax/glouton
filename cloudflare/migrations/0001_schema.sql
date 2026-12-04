-- Glouton : schéma D1 en anglais.
--   backup : UNE LIGNE PAR UTILISATEUR — user_id = claim `sub` du JWT Keycloak
--            (une sauvegarde par compte Keycloak, isolée des autres).
--            Le bucket 'shared' reçoit l'ancienne sauvegarde unique (utilisée
--            via le code d'accès x-glouton-code, ex. synchro depuis file://).
--
-- ⚠ NE JAMAIS modifier ce fichier une fois déployé : wrangler ne rejoue pas
-- une migration déjà appliquée (table d1_migrations) — la modification serait
-- silently ignorée en prod. Toujours ajouter une nouvelle migration
-- (ex. 0002_backup_user_id.sql, qui répare les bases restées à l'ancien schéma
-- « ligne unique id = 1 » créé par la version précédente de ce fichier).
-- Les anciennes tables françaises (sauvegarde, comptes) et l'ancienne table
-- `accounts` du verrou interne (remplacé par Keycloak côté client) sont
-- copiées si nécessaire puis supprimées : la migration est sûre sur une base
-- neuve comme sur une base ayant déjà joué les anciennes migrations (les
-- fichiers supprimés restent tolérés par wrangler).
CREATE TABLE IF NOT EXISTS sauvegarde (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  json TEXT NOT NULL,
  modifie_le TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS backup (
  user_id TEXT PRIMARY KEY,
  json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO backup (user_id, json, updated_at) SELECT 'shared', json, modifie_le FROM sauvegarde;
DROP TABLE IF EXISTS sauvegarde;
DROP TABLE IF EXISTS comptes;
DROP TABLE IF EXISTS accounts;
