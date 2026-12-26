// 内部テストグループに指定ビルドを、Apple側の処理完了を待ってから追加する（冪等）。
const crypto = require("crypto");
const API = "https://api.appstoreconnect.apple.com";
const APP = "6843137369";
const GROUP_ID = "e6fa9003-54c9-4bc6-a8c0-bb8fb693d51d";
const BUILD_VERSION = "14";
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
  let build;
  for (let i = 0; i < 40; i++) { // 最大20分待つ
    const b = await req("GET", "/v1/builds?filter[app]=" + APP + "&sort=-uploadedDate&limit=10");
    build = (b.j.data || []).find((x) => String(x.attributes.version) === BUILD_VERSION);
    if (build && build.attributes.processingState !== "PROCESSING") break;
    await new Promise((r) => setTimeout(r, 30000));
  }
  if (!build) { console.log("build " + BUILD_VERSION + " not found"); process.exit(1); }
  console.log("build " + BUILD_VERSION + " id=" + build.id + " state=" + build.attributes.processingState);
  const a = await req("POST", "/v1/betaGroups/" + GROUP_ID + "/relationships/builds", { data: [{ type: "builds", id: build.id }] });
  console.log("add build -> HTTP " + a.s + (a.s >= 300 ? " " + a.t.slice(0, 400) : ""));
  if (a.s >= 300) process.exitCode = 1;
  const gb = await req("GET", "/v1/betaGroups/" + GROUP_ID + "/builds?limit=20");
  (gb.j.data || []).forEach((x) => console.log("  in group: build " + x.attributes.version));
  console.log("DONE");
})();
