import type { Recette } from "../types.ts";

/** Durée de minuteur d'une étape, en minutes (null = pas de minuteur). */
export function dureeEtape(r: Recette, index: number): number | null {
  const d = r.etapes[index]?.minuteur;
  return typeof d === "number" && Number.isFinite(d) && d > 0 ? d : null;
}

/** Compte à rebours lisible : 65 -> "1:05", 3661 -> "1:01:01". */
export function formaterCompteARebours(totalSecondes: number): string {
  const s = Math.max(0, Math.round(totalSecondes));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * Alarme douce : 3 bips sinusoïdaux via WebAudio (aucun fichier son).
 * Repli silencieux si l'API est absente (contexte non sécurisé, etc.).
 */
export function jouerAlarme(): void {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    osc.connect(gain);
    gain.connect(ctx.destination);
    const t0 = ctx.currentTime + 0.05;
    for (let i = 0; i < 3; i++) {
      const t = t0 + i * 0.35;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.15, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    }
    osc.start(t0);
    osc.stop(t0 + 3 * 0.35);
    void ctx.close();
  } catch {
    // pas de son disponible : la vibration suffit
  }
}
