// Writes "être prévenu" requests to the Notion database « Demandes de couverture ».
// One row per submitted demand. Property names/types are resolved from the live
// schema (accent/case-insensitive) so the base can use text, multi-select or
// relation columns without code changes.
//
// Uses the classic Notion API (version 2022-06-28, databases + pages), matching
// notion/matrix.mjs — the same integration token works for both.

const NOTION_VERSION = "2022-06-28";

// Database id (the /p/ id from the database URL), NOT the data-source id.
export const DEMANDES_DB = "e0e9ba2dc3644e2db5daae9af903a212";

const strip = (s) =>
  (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

async function notionApi(token, path, method = "GET", body) {
  const res = await fetch(`https://api.notion.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": NOTION_VERSION,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Notion ${method} ${path} → ${res.status}: ${json.message || JSON.stringify(json)}`);
  }
  return json;
}

// ---- caches (dev-server lifetime, short TTL) ----
const TTL_MS = 60_000;
let dbCache = { at: 0, value: null };
const relCache = new Map(); // database_id -> { at, map: Map<strippedTitle, pageId> }

async function getDatabase(token) {
  if (!dbCache.value || Date.now() - dbCache.at > TTL_MS) {
    dbCache = { at: Date.now(), value: await notionApi(token, `/databases/${DEMANDES_DB}`) };
  }
  return dbCache.value;
}

async function relationMap(token, databaseId) {
  const hit = relCache.get(databaseId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.map;
  const map = new Map();
  let cursor;
  do {
    const json = await notionApi(
      token,
      `/databases/${databaseId}/query`,
      "POST",
      cursor ? { page_size: 100, start_cursor: cursor } : { page_size: 100 }
    );
    for (const page of json.results || []) {
      const titleProp = Object.values(page.properties || {}).find((v) => v.type === "title");
      const title = titleProp ? titleProp.title.map((t) => t.plain_text).join("").trim() : "";
      if (title) map.set(strip(title), page.id);
    }
    cursor = json.has_more ? json.next_cursor : undefined;
  } while (cursor);
  relCache.set(databaseId, { at: Date.now(), map });
  return map;
}

// Find a property whose (accent-stripped) name matches a token exactly, else contains one.
function findProp(properties, tokens) {
  const entries = Object.entries(properties);
  for (const [name, def] of entries) if (tokens.some((t) => strip(name) === t)) return { name, def };
  for (const [name, def] of entries) if (tokens.some((t) => strip(name).includes(t))) return { name, def };
  return null;
}

async function listValue(token, def, names) {
  if (!names.length) return null;
  if (def.type === "multi_select") return { multi_select: names.map((name) => ({ name })) };
  if (def.type === "relation") {
    const target = def.relation && (def.relation.database_id || def.relation.data_source_id);
    if (!target) return null;
    const map = await relationMap(token, target);
    const ids = names.map((n) => map.get(strip(n))).filter(Boolean);
    return { relation: ids.map((id) => ({ id })) };
  }
  if (def.type === "rich_text") return { rich_text: [{ text: { content: names.join(", ") } }] };
  if (def.type === "title") return { title: [{ text: { content: names.join(", ") } }] };
  return null;
}

function scalarText(def, content) {
  if (def.type === "email") return { email: content };
  if (def.type === "rich_text") return { rich_text: [{ text: { content } }] };
  if (def.type === "title") return { title: [{ text: { content } }] };
  return null;
}

function optionValue(def, wanted) {
  const options = def.type === "status" ? def.status && def.status.options : def.select && def.select.options;
  const found = (options || []).find((o) => strip(o.name) === strip(wanted));
  const name = found ? found.name : wanted;
  if (def.type === "status") return { status: { name } };
  if (def.type === "select") return { select: { name } };
  return null;
}

/**
 * Create a row in « Demandes de couverture » for one demand.
 * @param {string} token Notion integration token
 * @param {{email: string, insurers?: string[], products?: string[], today?: string}} demand
 * @returns {Promise<{pageId: string}>}
 */
export async function submitDemande(token, { email, insurers = [], products = [], today }) {
  if (!email) throw new Error("email requis");
  const db = await getDatabase(token);
  const props = db.properties || {};
  const properties = {};
  const used = new Set();

  const pIns = findProp(props, ["assureurs recherches", "assureur recherche", "assureurs", "assureur"]);
  if (pIns) {
    const v = await listValue(token, pIns.def, [...new Set(insurers)]);
    if (v) {
      properties[pIns.name] = v;
      used.add(pIns.name);
    }
  }
  const pProd = findProp(props, ["produits recherches", "produit recherche", "produits", "produit"]);
  if (pProd) {
    const v = await listValue(token, pProd.def, [...new Set(products)]);
    if (v) {
      properties[pProd.name] = v;
      used.add(pProd.name);
    }
  }
  const pEmail = findProp(props, ["email", "e-mail", "mail"]);
  if (pEmail) {
    const v = scalarText(pEmail.def, email);
    if (v) {
      properties[pEmail.name] = v;
      used.add(pEmail.name);
    }
  }

  const pDate = findProp(props, ["recu le", "recue le", "reçu le", "recu"]);
  if (pDate && pDate.def.type === "date") {
    // `today` is passed in (YYYY-MM-DD) because Date.now may be unavailable to callers
    properties[pDate.name] = { date: { start: today || new Date().toISOString().slice(0, 10) } };
  }
  const pSuivi = findProp(props, ["suivi", "statut", "status"]);
  if (pSuivi) {
    const v = optionValue(pSuivi.def, "Nouveau");
    if (v) properties[pSuivi.name] = v;
  }
  // a Notion row needs its title — if none of the mapped fields is the title
  // property, fill it with a scannable summary of the request
  const titleEntry = Object.entries(props).find(([, d]) => d.type === "title");
  if (titleEntry && !used.has(titleEntry[0]) && !properties[titleEntry[0]]) {
    const summary = [...new Set(insurers.concat(products))].join(", ") || "Demande de couverture";
    properties[titleEntry[0]] = { title: [{ text: { content: summary } }] };
  }

  const page = await notionApi(token, "/pages", "POST", {
    parent: { database_id: DEMANDES_DB },
    properties,
  });
  return { pageId: page.id };
}
