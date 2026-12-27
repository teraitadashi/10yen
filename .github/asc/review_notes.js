// 審査メモ（Notes）だけを review_notes.txt の内容に更新し、読み戻して照合する。提出はしない。冪等。
const crypto = require("crypto");
const fs = require("fs");
const APP = "6843137369";
const VERSION = "1.0";
const API = "https://api.appstoreconnect.apple.com";
// 前回このスクリプトで書き込んだ内容の sha256。これ以外の内容は上書きしない
const OLD_SHA = "5ca00854aa493307283680871b90ff3698a2ca1beeb93f2e1fc1f119894bf4a6";
const NOTES = fs.readFileSync(".github/asc/review_notes.txt", "utf8").trim();

function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "ES256", kid: process.env.KID, typ: "JWT" });
  const body = b64({ iss: process.env.ISS, iat: now, exp: now + 900, aud: "appstoreconnect-v1" });
  const sig = crypto.sign("sha256", Buffer.from(head + "." + body), { key: process.env.P8, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return head + "." + body + "." + sig;
}
async function req(method, url, body) {
  const r = await fetch(API + url, { method, headers: { Authorization: "Bearer " + token(), "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = {}; try { j = t ? JSON.parse(t) : {}; } catch (e) {}
  if (r.status >= 300) throw new Error(method + " " + url + " -> HTTP " + r.status + " " + JSON.stringify(j.errors || t).slice(0, 400));
  return j;
}
const norm = (s) => (s || "").replace(/\r\n/g, "\n").trim();

(async () => {
  const bytes = Buffer.byteLength(NOTES);
  if (!bytes || bytes > 4000) throw new Error("notes size " + bytes);
  const ver = (await req("GET", "/v1/apps/" + APP + "/appStoreVersions?filter[platform]=IOS&limit=10")).data.find((v) => v.attributes.versionString === VERSION);
  if (!ver) throw new Error("version not found");
  console.log("version state=" + ver.attributes.appStoreState);
  const path = "/v1/appStoreVersions/" + ver.id + "/appStoreReviewDetail";
  const rd = (await req("GET", path)).data;
  const cur = norm(rd.attributes.notes);
  if (cur === NOTES) { console.log("OK already up to date bytes=" + bytes); return; }
  // 想定外の内容（手入力など）は上書きしない
  if (cur && crypto.createHash("sha256").update(cur).digest("hex") !== OLD_SHA) throw new Error("unexpected existing notes, length=" + cur.length + "; not overwritten");
  await req("PATCH", "/v1/appStoreReviewDetails/" + rd.id, { data: { type: "appStoreReviewDetails", id: rd.id, attributes: { notes: NOTES } } });
  const after = norm((await req("GET", path)).data.attributes.notes);
  if (after !== NOTES) throw new Error("readback mismatch");
  console.log("OK notes updated and verified bytes=" + bytes);
})().catch((e) => { console.log("ERR " + e.message); process.exit(1); });
