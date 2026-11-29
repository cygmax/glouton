-- Glouton : verrou par comptes (utilisateur + mot de passe) devant le site.
-- Un compte = une ligne : nom (insensible à la casse) + hash PBKDF2-SHA-256
-- du mot de passe (posé via cloudflare/ajouter-compte.ts, jamais en clair).
-- Dès qu'au moins un compte existe, le Worker exige une session signée.
-- Le DROP ci-dessous nettoie la table `acces` sur les environnements où une
-- ancienne version de cette migration (mot de passe unique) a déjà été appliquée.
CREATE TABLE IF NOT EXISTS comptes (
  nom TEXT PRIMARY KEY COLLATE NOCASE,
  hash TEXT NOT NULL,
  mis_a_jour_le TEXT NOT NULL
);
DROP TABLE IF EXISTS acces;
