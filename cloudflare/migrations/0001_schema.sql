-- Glouton : schéma D1 en anglais.
--   backup   : une seule ligne, la sauvegarde JSON complète du carnet (enveloppe v3).
--   accounts : comptes du verrou (name + hash PBKDF2 du mot de passe), posés via
--              cloudflare/add-account.ts.
-- Les anciennes tables françaises (sauvegarde/comptes, colonnes modifie_le/
-- mis_a_jour_le/nom) sont créées si absentes, copiées, puis supprimées : la
-- migration est sûre sur une base neuve comme sur une base ayant déjà joué
-- les anciennes migrations (les fichiers supprimés restent tolérés par wrangler).
CREATE TABLE IF NOT EXISTS sauvegarde (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  json TEXT NOT NULL,
  modifie_le TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS comptes (
  nom TEXT PRIMARY KEY COLLATE NOCASE,
  hash TEXT NOT NULL,
  mis_a_jour_le TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS backup (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS accounts (
  name TEXT PRIMARY KEY COLLATE NOCASE,
  hash TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO backup (id, json, updated_at) SELECT id, json, modifie_le FROM sauvegarde;
INSERT OR IGNORE INTO accounts (name, hash, updated_at) SELECT nom, hash, mis_a_jour_le FROM comptes;
DROP TABLE IF EXISTS sauvegarde;
DROP TABLE IF EXISTS comptes;
