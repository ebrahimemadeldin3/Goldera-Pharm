import { APPRAISAL_BANDS, type AppraisalBand, type BandCode } from "./catalog";

/** Band of an EXACT score (89.6 is Very Good). Same rules as the backend. */
export function bandForScore(score: number): AppraisalBand {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(score) ? score : 0));
  if (clamped >= 90) return APPRAISAL_BANDS[0];
  if (clamped >= 80) return APPRAISAL_BANDS[1];
  if (clamped >= 70) return APPRAISAL_BANDS[2];
  if (clamped >= 60) return APPRAISAL_BANDS[3];
  return APPRAISAL_BANDS[4];
}

export function bandByCode(code: string | null | undefined) {
  return APPRAISAL_BANDS.find((band) => band.code === code) ?? null;
}

/** Exact average to one decimal, shown everywhere (e.g. "89.6"). */
export function formatScore(score: number): string {
  return (Math.round(score * 10) / 10).toFixed(1);
}

export function averageOf(values: number[]): number {
  return values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : 0;
}

// Design-system tones per band (chips) and a solid color (bars / rings).
export const BAND_TONES: Record<BandCode, string> = {
  O: "text-gp-success border-gp-success-border bg-gp-success-soft",
  V: "text-gp-success border-gp-success-border bg-gp-success-soft",
  G: "text-gp-gold-700 border-gp-gold-300 bg-gp-gold-50",
  I: "text-gp-warning border-gp-warning-border bg-gp-warning-soft",
  U: "text-gp-danger border-gp-danger-border bg-gp-danger-soft",
};

export const BAND_HEX: Record<BandCode, string> = {
  O: "#168557",
  V: "#4C9F70",
  G: "#C9A44C",
  I: "#F59E0B",
  U: "#B42318",
};

export function scoreHex(score: number): string {
  return BAND_HEX[bandForScore(score).code];
}
