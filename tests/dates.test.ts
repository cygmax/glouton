import { describe, it, expect } from "vitest";
import {
  addDays,
  fromISO,
  formatLongDate,
  formatShortWeekday,
  toLocalISO,
  mondayOfWeek,
} from "../src/lib/dates.ts";

describe("isoLocal / depuisISO", () => {
  it("roundtrip en heure locale", () => {
    const d = new Date(2026, 10, 30, 15, 45); // 30 nov 2026, 15:45 locale
    expect(toLocalISO(d)).toBe("2026-11-30");
    const reread = fromISO("2026-11-30");
    expect(reread.getFullYear()).toBe(2026);
    expect(reread.getMonth()).toBe(10);
    expect(reread.getDate()).toBe(30);
  });
});

describe("lundiDeLaSemaine", () => {
  it("renvoie le lundi de la semaine courante (lundi = lundi)", () => {
    // 30 nov 2026 est un lundi
    const l = mondayOfWeek(new Date(2026, 10, 30));
    expect(toLocalISO(l)).toBe("2026-11-30");
  });
  it("depuis un mercredi, renvoie le lundi précédent", () => {
    // 2 déc 2026 est un mercredi
    const l = mondayOfWeek(new Date(2026, 11, 2));
    expect(toLocalISO(l)).toBe("2026-11-30");
  });
  it("depuis un dimanche, renvoie le lundi 6 jours plus tôt", () => {
    // 6 déc 2026 est un dimanche
    const l = mondayOfWeek(new Date(2026, 11, 6));
    expect(toLocalISO(l)).toBe("2026-11-30");
  });
});

describe("ajouterJours", () => {
  it("traverse les mois", () => {
    expect(toLocalISO(addDays(new Date(2026, 10, 30), 3))).toBe("2026-12-03");
    expect(toLocalISO(addDays(new Date(2026, 11, 1), -1))).toBe("2026-11-30");
  });
});

describe("formaterJourCourt / formaterDateLong", () => {
  it("formate court : « lun. 30 nov. »", () => {
    expect(formatShortWeekday("2026-11-30")).toBe("lun. 30 nov.");
  });
  it("formate long en français", () => {
    expect(formatLongDate("2026-11-30")).toBe("lundi 30 novembre 2026");
  });
});
