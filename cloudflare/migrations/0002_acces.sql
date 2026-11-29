-- Glouton : verrou « credentials » du site. Une seule ligne : le hash PBKDF2
-- du mot de passe (posé via cloudflare/definir-mot-de-passe.ts, jamais en clair).
-- Dès qu'un hash est présent, le Worker exige une session signée pour tout le
-- site et l'API (sauf /api/sante et /api/connexion).
CREATE TABLE IF NOT EXISTS acces (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  hash TEXT NOT NULL,
  mis_a_jour_le TEXT NOT NULL
);
