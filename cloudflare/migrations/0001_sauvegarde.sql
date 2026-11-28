-- Glouton : une seule ligne, la sauvegarde JSON complète du carnet.
CREATE TABLE IF NOT EXISTS sauvegarde (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  json TEXT NOT NULL,
  modifie_le TEXT NOT NULL
);
