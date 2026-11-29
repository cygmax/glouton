-- Glouton : schéma D1 en anglais.
--   backup : une seule ligne, la sauvegarde JSON complète du carnet (enveloppe v3).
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
  id INTEGER PRIMARY KEY CHECK (id = 1),
  json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO backup (id, json, updated_at) SELECT id, json, modifie_le FROM sauvegarde;
DROP TABLE IF EXISTS sauvegarde;
DROP TABLE IF EXISTS comptes;
DROP TABLE IF EXISTS accounts;
