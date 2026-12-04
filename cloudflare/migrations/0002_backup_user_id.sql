-- 0002 : `backup` passe à UNE LIGNE PAR UTILISATEUR — user_id = claim `sub` du
-- JWT Keycloak (une sauvegarde isolée par compte Keycloak).
--
-- Le 0001 original créait `backup` à ligne unique (id = 1) et a été modifié
-- après coup ; wrangler ne rejoue pas une migration déjà appliquée (table
-- d1_migrations), donc les bases existantes gardent l'ancien schéma sans
-- `user_id`. Cette migration reconstruit la table proprement, quel que soit
-- l'état de la base :
--   - ancien schéma (id/json/updated_at)  : la sauvegarde unique part dans le
--     bucket 'shared' (synchro via le code d'accès x-glouton-code, ex. file://) ;
--   - nouveau schéma déjà en place        : les lignes par utilisateur sont
--     conservées telles quelles ;
--   - base neuve                          : 0001 a déjà créé `backup` (vide),
--     rien à copier.
-- On ne référence que des colonnes présentes dans les deux schémas (json,
-- updated_at, rowid) + pragma_table_info, pour que le parse passe dans tous
-- les cas.
CREATE TABLE backup_new (
  user_id TEXT PRIMARY KEY,
  json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Ancien schéma (pas de colonne user_id) : la ligne unique (rowid = 1) → 'shared'.
INSERT OR IGNORE INTO backup_new (user_id, json, updated_at)
SELECT 'shared', json, updated_at FROM backup
WHERE rowid = 1
  AND NOT EXISTS (SELECT 1 FROM pragma_table_info('backup') WHERE name = 'user_id');

-- Nouveau schéma déjà en place : on conserve chaque ligne utilisateur.
-- (SELECT * = 3 colonnes dans les deux schémas, le WHERE filtre selon le schéma.)
INSERT OR IGNORE INTO backup_new SELECT * FROM backup
WHERE EXISTS (SELECT 1 FROM pragma_table_info('backup') WHERE name = 'user_id');

DROP TABLE backup;
ALTER TABLE backup_new RENAME TO backup;
