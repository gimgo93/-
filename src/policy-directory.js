import {enrich,noticeFields} from "./detail-fields.js";
import snapshot from "../data/local-notices.json" with { type: "json" };
import { fetchLocalNotice, fetchLocalNotices, fetchLocalNoticesForArea, localNoticeNumber, localNoticePolicy } from "./local-notices.js";
import { isOfficialArea, noticeArea, noticeMatchesArea } from "./notice-areas.js";

const withArea = (item) => ({ ...item, mapArea: noticeArea(item) });
export const localNotices = snapshot.items.map((item) => withArea(localNoticePolicy(item)));
const noticeById = new Map(localNotices.map((item) => [item.id, item]));
const freshness = 10 * 60 * 1000;

const cleanSnapshot = (value) => value && Array.isArray(value.items) &&
  Number.isFinite(Date.parse(value.fetchedAt)) ? value : null;

async function readStoredSnapshot(db, key) {
  if (!db) return null;
  try {
    const row = await db.prepare(
      "SELECT payload_json FROM public_source_snapshots WHERE snapshot_key=?",
    ).bind(key).first();
    return cleanSnapshot(row ? JSON.parse(row.payload_json) : null);
  } catch {
    return null;
  }
}

async function writeStoredSnapshot(db, key, value) {
  if (!db) return;
  await db.prepare(
    "INSERT INTO public_source_snapshots(snapshot_key,payload_json,fetched_at) VALUES(?,?,?) " +
      "ON CONFLICT(snapshot_key) DO UPDATE SET payload_json=excluded.payload_json,fetched_at=excluded.fetched_at",
  ).bind(key, JSON.stringify(value), value.fetchedAt).run();
}

const normalized = (value) => String(value || "").replace(/\s+/g, "");

export async function readLatestNotices(ctx, {
  refresh = false,
  db = null,
  province = "",
  district = "",
} = {}) {
  const scoped = !!(province && district && isOfficialArea(province, district));
  if ((province || district) && !scoped) throw Error("Unknown notice area");
  const scopeKey = scoped ? `local-notices:v2:${normalized(province)}:${normalized(district)}` : "local-notices:v2:global";
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const cacheKey = new Request("https://ageclan.com/app/internal-cache/" + encodeURIComponent(scopeKey));
  const stored = await readStoredSnapshot(db, scopeKey);
  const edge = await cache?.match(cacheKey).then((hit) => hit?.json()).then(cleanSnapshot).catch(() => null);
  const cached = [stored, edge].filter(Boolean)
    .sort((a, b) => Date.parse(b.fetchedAt) - Date.parse(a.fetchedAt))[0] || null;
  if (!refresh && cached && Date.now() - Date.parse(cached.fetchedAt) < freshness) return cached;
  try {
    const fetched = scoped
      ? await fetchLocalNoticesForArea(district,province)
      : await fetchLocalNotices();
    const selected = scoped
      ? fetched.filter((item) => noticeMatchesArea(item, province, district))
      : fetched;
    const selectedRows = [...new Map(selected.map(item=>[item.id,item])).values()]
      .sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0, 6).map((item) => withArea(localNoticePolicy(item)));
    const items=await Promise.all(selectedRows.map(p=>enrich(p,noticeFields,cached?.items.find(old=>old.id===p.id))));
    const latest = {
      status: "live",
      scope: scoped ? "local" : "nationwide",
      items,
      fetchedAt: new Date().toISOString(),
    };
    await writeStoredSnapshot(db, scopeKey, latest).catch(() => {});
    if (cache) {
      const write = cache.put(cacheKey, Response.json(latest, {
        headers: { "Cache-Control": "public, max-age=86400" },
      })).catch(() => {});
      if (ctx?.waitUntil) ctx.waitUntil(write);
      else await write;
    }
    return latest;
  } catch {
    return {
      status: "stale",
      scope: scoped ? "local" : "nationwide",
      items: cached?.items ?? localNotices.filter(p=>!scoped||noticeMatchesArea(p,province,district)).slice(0,6),
      fetchedAt: cached?.fetchedAt ?? snapshot.collectedAt,
    };
  }
}

export async function findLocalNotice(id, ctx) {
  if (!localNoticeNumber(id)) return null;
  return noticeById.get(id) ??
    (await readLatestNotices(ctx)).items.find((item) => item.id === id) ??
    await fetchLocalNotice(id).then(p=>p && withArea(p)).catch(() => null);
}
