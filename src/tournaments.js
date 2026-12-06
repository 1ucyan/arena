// Tournament documents: the JSON answer helper and the check of a document's shape.
// The shape is the one public/engine.js writes (version 2); see the comment at its top.
// public/shared.js holds the limits the page checks too; importing it sets globalThis.ArenaShared.
import "../public/shared.js";

export const json = (value, status = 200, headers = {}) =>
  Response.json(value, {status, headers: {"Cache-Control": "no-store", ...headers}});
/** A JSON answer built around a document already stored as text, so it is not parsed again. */
export const jsonWithDoc = (fields, doc) =>
  new Response(JSON.stringify(fields).slice(0, -1) + ',"doc":' + doc + "}",
    {headers: {"Content-Type": "application/json", "Cache-Control": "no-store"}});

// The limits and formats the page uses too.
const S = globalThis.ArenaShared;
const MAX_BODY = S.MAX_BODY;
const TOO_LARGE = S.TOO_LARGE;
const FORMATS = S.FORMATS;
const TIEBREAK = S.TIEBREAK;
const MAX_PLAYERS = S.MAX_PLAYERS;
const RESULT_KEY = S.RESULT_KEY;
const T = S.TEXT;
const DOC_FIELDS = new Set(["v", "name", "sport", "date", "dateEnd", "referee", "format", "points", "allowDraw", "tiebreak", "finalReset", "players", "seed", "seeds", "results", "finished"]);
const RESULT_FIELDS = new Set(["s", "w", "d", "at", "live", "t", "c", "r"]);

const int = v => Number.isSafeInteger(v);
const isObject = v => !!v && typeof v === "object" && !Array.isArray(v);
const text = (max, min = 0) => v => typeof v === "string" && v.length >= min && v.length <= max;
const goals = v => int(v) && v >= 0 && v <= 1e9;
const pair = v => Array.isArray(v) && v.length === 2 && v.every(goals);
const optional = (v, check) => v === undefined || check(v);
const only = (object, fields) => Object.keys(object).every(k => fields.has(k));

/** Every field the page reads must have the shape engine.js writes, so a shared link cannot
 *  carry markup or odd values to other viewers, and nothing else is stored. */
export function validDoc(d) {
  if (!isObject(d) || d.v !== S.DOC_VERSION || !only(d, DOC_FIELDS)) return false;
  if (!text(T.name, 1)(d.name) || !d.name.trim() || !text(T.sport, 1)(d.sport) || !text(T.referee)(d.referee)) return false;
  const day = v => v === "" || (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v));
  if (!day(d.date)) return false;
  // The last day: both dates set or both empty (older documents have none).
  if (!optional(d.dateEnd, v => day(v) && (v === "") === (d.date === "") && v >= d.date)) return false;
  if (!FORMATS.includes(d.format) || typeof d.allowDraw !== "boolean" || typeof d.finished !== "boolean") return false;
  if (d.format === "double" ? typeof d.finalReset !== "boolean" : d.finalReset !== undefined) return false;
  const p = d.points;
  if (!isObject(p) || !only(p, new Set(["win", "draw", "loss"])) || ![p.win, p.draw, p.loss].every(v => int(v) && v >= 0 && v <= S.POINTS_MAX)) return false;
  if (!Array.isArray(d.tiebreak) || !d.tiebreak.every(k => TIEBREAK.includes(k)) || new Set(d.tiebreak).size !== d.tiebreak.length) return false;
  const n = d.players?.length;
  if (!Array.isArray(d.players) || n < 2 || n > MAX_PLAYERS[d.format] || !d.players.every(text(T.player, 1))) return false;
  if (!Array.isArray(d.seed) || d.seed.length !== n || !d.seed.every(v => int(v) && v >= 0 && v < n) || new Set(d.seed).size !== n) return false;
  if (!optional(d.seeds, v => S.SEEDS.includes(v) && 2 * v <= n)) return false;
  if (!isObject(d.results)) return false;
  const player = v => int(v) && v >= 0 && v < n;
  // The key must belong to a phase of this format, with a group where the phase has groups.
  const phases = S.PHASES[d.format];
  const phaseOf = key => phases.includes(key[0]) && (S.GROUPED[key[0]] === d.format) === /^.\d/.test(key);
  return Object.entries(d.results).every(([key, r]) => {
    const m = RESULT_KEY.exec(key);
    if (!m || !phaseOf(key) || !player(+m[1]) || !player(+m[2]) || +m[1] >= +m[2]) return false;
    return isObject(r) && Object.keys(r).length > 0 && only(r, RESULT_FIELDS) &&
      optional(r.s, pair) && optional(r.live, pair) && !(r.s && r.live) &&
      optional(r.w, v => v === +m[1] || v === +m[2]) && (r.w === undefined || (r.s && r.s[0] === r.s[1])) &&
      optional(r.d, v => Array.isArray(v) && v.length <= 100 && v.every(goals)) && (r.d === undefined || d.allowDraw) &&
      optional(r.at, v => int(v) && v >= 0) && optional(r.t, v => int(v) && v >= 0) &&
      optional(r.c, text(T.court, 1)) && optional(r.r, text(T.referee, 1)) &&
      !(r.s && r.s[0] === r.s[1] && !d.allowDraw);
  });
}

/** The progress the page worked out with the engine (E.progress), kept in the tournament's row
 *  for the admin's list: {played, total, winner}. The page is trusted with it, as with the
 *  document itself; only its shape is checked. */
function readProgress(p, doc) {
  if (!isObject(p) || !only(p, new Set(["played", "total", "winner"]))) return null;
  const count = v => int(v) && v >= 0 && v <= 1e6;
  if (!count(p.played) || !count(p.total) || p.played > p.total) return null;
  if (p.winner !== null && !doc.players.includes(p.winner)) return null;
  return {played: p.played, total: p.total, winner: p.winner};
}

/** Lower case with «ё» as «е» and single spaces: the form names are searched in. */
export const fold = text => String(text ?? "").toLocaleLowerCase("ru").replace(/ё/g, "е").replace(/\s+/g, " ").trim();

/** The columns the admin's list reads instead of the document (migrations/0003). */
export const ROW_COLUMNS = ["name", "search", "sport", "format", "date", "date_end", "players", "finished", "played", "total", "winner"];
const rowFields = (d, p) => [d.name, fold(d.name), d.sport, d.format, d.date, d.dateEnd ?? "", d.players.length, d.finished ? 1 : 0, p.played, p.total, p.winner];

/** null: malformed request; {error,status}: a refusal to show; otherwise the document as text,
 *  the version the page started from and the values of ROW_COLUMNS. */
export async function readDoc(request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return {error: TOO_LARGE, status: 413};
  try {
    const body = JSON.parse(raw);
    if (!validDoc(body?.doc)) return null;
    const progress = readProgress(body.progress, body.doc);
    return progress ? {doc: JSON.stringify(body.doc), version: body.version, row: rowFields(body.doc, progress)} : null;
  } catch { return null; }
}
