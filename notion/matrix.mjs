// Fetches the Panora "Matrice assureur × produit" from Notion and normalizes it
// into the app's Dataset shape ({ INSURERS, PRODUCTS, COUPLES, ROADMAP_I,
// ROADMAP_P, INSURERS_EXTRA }). Runs server-side (Node) so the integration token
// never reaches the browser. Called by the /api/matrix dev-server middleware.

const NOTION_VERSION = "2022-06-28";

// Database (collection) ids, taken from the Notion URLs of each database.
export const DB = {
  MATRIX: "caad2035e1df43e5a9c573e2b3bcc601", // Matrice assureur × produit
  ASSUREURS: "57d8861d5afd4779951691b36761e351", // Assureurs
  PRODUITS: "addd55d9a40442f3a03eee3c443eafb5", // Produits
};

// Product emoji lookup — emojis are not stored in Notion, so map by product name.
const PRODUCT_EMOJI = {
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
const emojiFor = (name) => PRODUCT_EMOJI[name] || "📄";

const normId = (id) => (id || "").replace(/-/g, "").toLowerCase();

async function queryAll(token, dbId) {
  const rows = [];
  let cursor;
  do {
    const res = await fetch(`https://api.notion.com/v1/databases/${dbId}/query`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Notion-Version": NOTION_VERSION,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(cursor ? { start_cursor: cursor, page_size: 100 } : { page_size: 100 }),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Notion query ${dbId} failed: ${res.status} ${text}`);
    }
    const json = await res.json();
    rows.push(...json.results);
    cursor = json.has_more ? json.next_cursor : undefined;
  } while (cursor);
  return rows;
}

const titleOf = (prop) =>
  prop && Array.isArray(prop.title) ? prop.title.map((t) => t.plain_text).join("").trim() : "";
const checkboxOf = (prop) => !!(prop && prop.checkbox);
const selectOf = (prop) => (prop && prop.select ? prop.select.name : null);
const relIdsOf = (prop) => (prop && Array.isArray(prop.relation) ? prop.relation.map((r) => normId(r.id)) : []);
const dateStartOf = (prop) => (prop && prop.date && prop.date.start ? prop.date.start : null);

/**
 * @param {string} token Notion integration token
 * @returns {Promise<import("../src/components/couvertureData").Dataset>}
 */
export async function fetchMatrix(token) {
  const [matrixRows, insurerRows, productRows] = await Promise.all([
    queryAll(token, DB.MATRIX),
    queryAll(token, DB.ASSUREURS),
    queryAll(token, DB.PRODUITS),
  ]);

  // insurers / products, ordered by creation for a stable axis order
  const insurers = insurerRows
    .map((p) => ({ id: normId(p.id), name: titleOf(p.properties.Assureur), disponible: checkboxOf(p.properties.Disponible), created: p.created_time }))
    .filter((x) => x.name)
    .sort((a, b) => (a.created < b.created ? -1 : a.created > b.created ? 1 : 0));
  const products = productRows
    .map((p) => ({ id: normId(p.id), name: titleOf(p.properties.Produit), disponible: checkboxOf(p.properties.Disponible), created: p.created_time }))
    .filter((x) => x.name)
    .sort((a, b) => (a.created < b.created ? -1 : a.created > b.created ? 1 : 0));

  const insById = new Map(insurers.map((x) => [x.id, x.name]));
  const prodById = new Map(products.map((x) => [x.id, x.name]));

  // couples — drop rows without both axes, without a status, or marked "Bloqué"
  const COUPLES = [];
  for (const row of matrixRows) {
    const s = selectOf(row.properties.Statut);
    if (!s || s === "Bloqué") continue;
    const iId = relIdsOf(row.properties.Assureur)[0];
    const pId = relIdsOf(row.properties.Produit)[0];
    const i = iId && insById.get(iId);
    const p = pId && prodById.get(pId);
    if (!i || !p) continue;
    const start = dateStartOf(row.properties.Date);
    const couple = { i, p, s };
    if (start) couple.d = start.slice(0, 7); // "YYYY-MM"
    COUPLES.push(couple);
  }

  const toProduct = (name) => ({ name, emoji: emojiFor(name) });

  return {
    INSURERS: insurers.filter((x) => x.disponible).map((x) => x.name),
    INSURERS_EXTRA: insurers.filter((x) => !x.disponible).map((x) => x.name),
    ROADMAP_I: [],
    PRODUCTS: products.filter((x) => x.disponible).map((x) => toProduct(x.name)),
    ROADMAP_P: products.filter((x) => !x.disponible).map((x) => toProduct(x.name)),
    COUPLES,
  };
}
