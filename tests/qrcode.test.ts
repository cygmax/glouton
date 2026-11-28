import { describe, it, expect } from "vitest";
import { qrCheminSvg, qrMatrice, type Ecc } from "../src/lib/qrcode.ts";
import fixtures from "./qrcode.fixtures.json";

// Les fixtures sont générées par la librairie de référence `qrcode` (Python) :
// byte mode, masque 0, version choisie au plus juste, ECC selon le champ `ecc`.
describe("qrMatrice (vs librairie de référence Python)", () => {
  fixtures.forEach((f) => {
    it(`matrice identique — ECC ${f.ecc}, v${f.version}, ${f.texte.length} caractères`, () => {
      const m = qrMatrice(f.texte, f.ecc as Ecc);
      expect(m).not.toBeNull();
      // get_matrix() de la lib inclut la quiet zone (border=4) : on la rogne.
      const ref = f.matrix.slice(4, -4).map((row) => row.slice(4, -4).map((c) => c === 1));
      expect(m!.length).toBe(f.version * 4 + 17);
      expect(m).toEqual(ref);
    });
  });

  it("renvoie null au-delà de la capacité même en ECC L (v40 ≈ 2950 octets)", () => {
    expect(qrMatrice("x".repeat(4000), "L")).toBeNull();
  });

  it("qrCheminSvg en auto essaie M puis L, avec quiet zone de 4 modules", () => {
    const court = qrCheminSvg("https://exemple.fr/#/recette/x");
    expect(court).not.toBeNull();
    const long = qrCheminSvg("x".repeat(2500)); // tient en L seulement
    expect(long).not.toBeNull();
    expect(long!.taille).toBeGreaterThan(court!.taille);
    const tropLong = qrCheminSvg("x".repeat(4000));
    expect(tropLong).toBeNull();
  });
});
