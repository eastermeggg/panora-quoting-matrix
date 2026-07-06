// Data model for the Panora coverage matrix ("Couverture Cotation").
// Ported verbatim from the design prototype's getData()/helpers.

export type StatusKey = "Disponible" | "En cours" | "Prévu";

export interface Product {
  name: string;
  emoji: string;
}

export interface Couple {
  i: string; // insurer
  p: string; // product
  s: StatusKey;
  d?: string; // "YYYY-MM"
}

export interface StatusMeta {
  label: string;
  dot: string;
  bg: string;
  text: string;
  order: number;
}

export const INSURERS = [
  "AXA", "Générali", "Allianz", "AIG", "Hiscox", "Chubb", "MMA",
  "April", "Entoria", "SADA", "Solly Azar", "+Simple", "Tetris",
];

export const PRODUCTS: Product[] = [
  { name: "Auto", emoji: "🚗" },
  { name: "RC Pro", emoji: "🛡️" },
  { name: "MR Immeuble", emoji: "🏢" },
  { name: "Décennale", emoji: "🏗️" },
  { name: "MRH", emoji: "🏠" },
  { name: "Flotte Auto", emoji: "🚛" },
];

// Source : Notion « Matrice assureur × produit » (couples Bloqué exclus du rendu)
export const COUPLES: Couple[] = [
  { i: "AXA", p: "Auto", s: "Disponible" },
  { i: "AXA", p: "RC Pro", s: "Disponible" },
  { i: "AXA", p: "MR Immeuble", s: "Disponible" },
  { i: "AXA", p: "MRH", s: "Prévu", d: "2026-09" },
  { i: "AXA", p: "Flotte Auto", s: "Prévu", d: "2026-10" },
  { i: "Générali", p: "Auto", s: "Disponible" },
  { i: "Générali", p: "RC Pro", s: "Disponible" },
  { i: "Générali", p: "MR Immeuble", s: "En cours", d: "2026-07" },
  { i: "Générali", p: "MRH", s: "Prévu", d: "2026-09" },
  { i: "Générali", p: "Flotte Auto", s: "Prévu", d: "2026-10" },
  { i: "Allianz", p: "Auto", s: "En cours", d: "2026-07" },
  { i: "Allianz", p: "MRH", s: "Prévu", d: "2026-09" },
  { i: "AIG", p: "RC Pro", s: "En cours", d: "2026-07" },
  { i: "Hiscox", p: "RC Pro", s: "Disponible" },
  { i: "Chubb", p: "RC Pro", s: "Prévu", d: "2026-10" },
  { i: "MMA", p: "Flotte Auto", s: "Prévu", d: "2026-10" },
  { i: "April", p: "Décennale", s: "Prévu", d: "2026-10" },
  { i: "Entoria", p: "Décennale", s: "Prévu", d: "2026-10" },
  { i: "Entoria", p: "MR Immeuble", s: "Prévu", d: "2026-10" },
  { i: "SADA", p: "MR Immeuble", s: "Prévu", d: "2026-10" },
  { i: "Solly Azar", p: "Auto", s: "Disponible" },
  { i: "+Simple", p: "Auto", s: "Disponible" },
  { i: "Tetris", p: "Décennale", s: "En cours", d: "2026-07" },
];

export const STATUS: Record<StatusKey, StatusMeta> = {
  "Disponible": { label: "Disponible", dot: "#56C37E", bg: "#E7F4EC", text: "#256E43", order: 0 },
  "En cours": { label: "En cours", dot: "#E9C162", bg: "#FBF1DA", text: "#8A6117", order: 1 },
  "Prévu": { label: "Prévu", dot: "#2F6BFF", bg: "#EAF0FF", text: "#2F5BD6", order: 2 },
};

// Entrées « roadmap » : connues mais Disponible décochée — pas d'axe par défaut, aucun couple.
export const ROADMAP_I: string[] = [];
export const ROADMAP_P: Product[] = [
  { name: "Cyber", emoji: "🔒" },
  { name: "D&O", emoji: "👔" },
  { name: "Dommage ouvrage", emoji: "🧱" },
  { name: "MR Industrielle", emoji: "🏭" },
  { name: "MRP", emoji: "🏬" },
  { name: "Protection juridique", emoji: "⚖️" },
  { name: "Santé collective", emoji: "⚕️" },
  { name: "Prévoyance", emoji: "🩺" },
  { name: "Emprunteur", emoji: "🏦" },
  { name: "Bris de machine", emoji: "⚙️" },
];

// Assureurs Disponible cochée mais sans couple aujourd'hui : sélectionnables, pas des axes par défaut.
export const INSURERS_EXTRA = [
  "MAF", "Wakam", "Malakoff Humanis", "Zurich", "Millenium", "Beazley", "SMABTP",
  "Albingia", "Swiss Life", "Acheel", "Groupama", "Helvetia", "Axeria", "Covéa", "AG2R La Mondiale",
];

export const LOGOS: Record<string, string> = {
  "AXA": "/logos/AXA.png",
  "Générali": "/logos/GENERALI.png",
  "Allianz": "/logos/ALLIANZ.png",
  "AIG": "/logos/AIG.png",
  "Hiscox": "/logos/HISCOX.png",
  "Chubb": "/logos/CHUBB.png",
  "MMA": "/logos/MMA.png",
  "April": "/logos/APRIL.png",
  "Entoria": "/logos/ENTORIA.png",
  "Solly Azar": "/logos/SOLLYHAZARD.png",
  "+Simple": "/logos/PLUSSIMPLE.png",
  "Tetris": "/logos/TETRIS.jpeg",
};

// ---- pure helpers ----
export function initials(name: string): string {
  if (name === "+Simple") return "+S";
  const w = name.split(" ").filter(Boolean);
  if (w.length > 1) return (w[0][0] + w[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

const SHORT = ["Janv", "Févr", "Mars", "Avr", "Mai", "Juin", "Juil", "Août", "Sept", "Oct", "Nov", "Déc"];

export function dateLabel(c: Couple): string {
  if (!c.d) return "";
  const m = parseInt(c.d.slice(5, 7), 10);
  const yy = c.d.slice(2, 4);
  const base = SHORT[m - 1] + " " + yy;
  if (c.s === "Prévu") return "Q" + Math.ceil(m / 3) + " · " + base;
  return base;
}

export function monthFull(key: string): string {
  const FULL = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
  return FULL[parseInt(key.slice(5, 7), 10) - 1] + " " + key.slice(0, 4);
}

export function norm(s: string): string {
  return (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function joinAnd(arr: string[]): string {
  if (!arr || !arr.length) return "";
  if (arr.length === 1) return arr[0];
  return arr.slice(0, -1).join(", ") + " et " + arr[arr.length - 1];
}

export function capFirst(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

export const SHORT_MONTHS = SHORT;
export const MONTHS_ABBR = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

// ---- product emoji lookup (not stored in Notion; keyed by product name) ----
export const PRODUCT_EMOJI: Record<string, string> = {
  "Auto": "🚗",
  "RC Pro": "🛡️",
  "MR Immeuble": "🏢",
  "Décennale": "🏗️",
  "MRH": "🏠",
  "Flotte Auto": "🚛",
  "Cyber": "🔒",
  "D&O": "👔",
  "Dommage ouvrage": "🧱",
  "MR Industrielle": "🏭",
  "MRP": "🏬",
  "Protection juridique": "⚖️",
  "Santé collective": "⚕️",
  "Prévoyance": "🩺",
  "Emprunteur": "🏦",
  "Bris de machine": "⚙️",
};
export const FALLBACK_EMOJI = "📄";
export function emojiFor(name: string): string {
  return PRODUCT_EMOJI[name] || FALLBACK_EMOJI;
}

// ---- The full matrix dataset. Shape shared by the static fallback below and the
//      live Notion feed served at /api/matrix (see notion/matrix.mjs). ----
export interface Dataset {
  INSURERS: string[];
  PRODUCTS: Product[];
  COUPLES: Couple[];
  ROADMAP_I: string[];
  ROADMAP_P: Product[];
  INSURERS_EXTRA: string[];
}

// Static snapshot of the Notion database — used until the live /api/matrix feed
// resolves, and as the fallback when no NOTION_TOKEN is configured.
export const defaultDataset: Dataset = {
  INSURERS,
  PRODUCTS,
  COUPLES,
  ROADMAP_I,
  ROADMAP_P,
  INSURERS_EXTRA,
};
