#!/usr/bin/env python3
"""Assemble un fichier HTML unique qui s'ouvre par double-clic (file://).

Vite produit un script CLASSIQUE (iife, voir vite.config.file.ts) : les modules
ES sont refusés par les navigateurs sur une URL `file://`, ce qui donne une page
blanche. Ici on remet le CSS et le JS dans le document, et on s'assure que le
script n'est pas typé `module`.
"""
import pathlib
import re
import sys

source = pathlib.Path("dist-file")
css = sorted(source.glob("*.css"))
js = sorted(source.glob("*.js"))

if not js:
    sys.exit("dist-file/app.js introuvable : lance d'abord le build")

code = js[0].read_text(encoding="utf-8")
if "</script" in code.lower():
    sys.exit("le bundle contient </script : inlining impossible tel quel")

feuille = ""
if css:
    feuille = "<style>\n" + css[0].read_text(encoding="utf-8") + "\n</style>"

html = f"""<!doctype html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="theme-color" content="#a86a2a" />
    <meta name="description" content="Glouton — tes meilleures recettes, dans un carnet qui ne se tache pas." />
    <title>Glouton — mon carnet de recettes</title>
    {feuille}
  </head>
  <body>
    <div id="root"></div>
    <script>
{code}
    </script>
  </body>
</html>
"""

sortie = pathlib.Path("dist-file")
(sortie / "glouton.html").write_text(html, encoding="utf-8")

# On retire les intermédiaires : le dossier publié ne doit contenir QUE
# glouton.html, sinon le fichier ouvert n'est pas celui qu'on croit.
for f in css + js:
    f.unlink()

print("glouton.html :", len(html), "octets")
print("script de type module ?", 'type="module"' in html)
print("references externes ?", bool(re.search(r'(src|href)="[^"]*"', html)))