// 内部テストグループにビルド8を追加し、今後のビルドも自動で配信されるようにする（冪等）。
const crypto = require("crypto");
const API = "https://api.appstoreconnect.apple.com";
const APP = "6843137369";
const GROUP_ID = "e6fa9003-54c9-4bc6-a8c0-bb8fb693d51d";
const BUILD_VERSION = "8";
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
  return { s: r.status, j, t };
}
(async () => {
  const b = await req("GET", "/v1/builds?filter[app]=" + APP + "&sort=-uploadedDate&limit=10");
  const build = (b.j.data || []).find((x) => String(x.attributes.version) === BUILD_VERSION);
  if (!build) { console.log("build " + BUILD_VERSION + " not found"); process.exit(1); }
  console.log("build " + BUILD_VERSION + " id=" + build.id + " state=" + build.attributes.processingState);
  const g = await req("PATCH", "/v1/betaGroups/" + GROUP_ID, { data: { type: "betaGroups", id: GROUP_ID, attributes: { hasAccessToAllBuilds: true } } });
  console.log("group hasAccessToAllBuilds=true -> HTTP " + g.s + (g.s >= 300 ? " " + g.t.slice(0, 400) : ""));
  const a = await req("POST", "/v1/betaGroups/" + GROUP_ID + "/relationships/builds", { data: [{ type: "builds", id: build.id }] });
  console.log("add build -> HTTP " + a.s + (a.s >= 300 ? " " + a.t.slice(0, 400) : ""));
  const gb = await req("GET", "/v1/betaGroups/" + GROUP_ID + "/builds?limit=20");
  (gb.j.data || []).forEach((x) => console.log("  in group: build " + x.attributes.version));
  console.log("DONE");
})();
