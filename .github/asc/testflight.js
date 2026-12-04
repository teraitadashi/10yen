// TestFlight: 内部テストグループを作成し、ビルド 1.0(7) を追加し、本人をテスターに入れる（冪等）。
const crypto = require("crypto");
const APP = "6843137369";
const GROUP_NAME = "内部テスト";
const BUILD_VERSION = "7";
const TESTER = { email: "teraitadashi@gmail.com", firstName: "Tadashi", lastName: "Terai" };
const API = "https://api.appstoreconnect.apple.com";

function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "ES256", kid: process.env.KID, typ: "JWT" });
  const body = b64({ iss: process.env.ISS, iat: now, exp: now + 900, aud: "appstoreconnect-v1" });
  const sig = crypto.sign("sha256", Buffer.from(head + "." + body), { key: process.env.P8, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return head + "." + body + "." + sig;
}
async function call(method, url, body) {
  const full = url.startsWith("http") ? url : API + url;
  const r = await fetch(full, { method, headers: { Authorization: "Bearer " + token(), "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  let j = {}; try { j = t ? JSON.parse(t) : {}; } catch (e) {}
  if (!r.ok) { console.log(method + " " + url + " -> HTTP " + r.status + " " + JSON.stringify(j.errors || t).slice(0, 800)); process.exit(1); }
  return j;
}

(async () => {
  // 1) ビルド 1.0(7)
  const bq = await call("GET", "/v1/builds?filter[app]=" + APP + "&sort=-uploadedDate&limit=10");
  const build = (bq.data || []).find((b) => String(b.attributes.version) === BUILD_VERSION);
  if (!build) { console.log("build " + BUILD_VERSION + " not found"); process.exit(1); }
  console.log("build: " + build.id + " version=" + build.attributes.version + " state=" + (build.attributes.processingState || "-"));

  // 2) 内部テストグループ
  const gq = await call("GET", "/v1/apps/" + APP + "/betaGroups?limit=200");
  let group = (gq.data || []).find((g) => g.attributes.name === GROUP_NAME);
  if (!group) {
    const c = await call("POST", "/v1/betaGroups", {
      data: {
        type: "betaGroups",
        attributes: { name: GROUP_NAME, isInternalGroup: true, hasAccessToAllBuilds: false },
        relationships: { app: { data: { type: "apps", id: APP } } },
      },
    });
    group = c.data;
    console.log("group: created " + group.id);
  } else {
    console.log("group: exists " + group.id);
  }

  // 3) ビルドをグループに追加（既に入っていれば無視）
  await call("POST", "/v1/betaGroups/" + group.id + "/relationships/builds", { data: [{ type: "builds", id: build.id }] });
  console.log("build added to group");

  // 4) 本人をテスターに追加（既存のテスターを探し、なければ作成）
  const tq = await call("GET", "/v1/betaTesters?filter[email]=" + encodeURIComponent(TESTER.email) + "&limit=50");
  const candidates = tq.data || [];
  let assigned = false;
  for (const t of candidates) {
    const r = await fetch(API + "/v1/betaGroups/" + group.id + "/relationships/betaTesters", {
      method: "POST",
      headers: { Authorization: "Bearer " + token(), "Content-Type": "application/json" },
      body: JSON.stringify({ data: [{ type: "betaTesters", id: t.id }] }),
    });
    if (r.status === 204 || r.status === 200) { console.log("tester: assigned " + t.id); assigned = true; break; }
    console.log("tester " + t.id + " -> HTTP " + r.status);
  }
  if (!assigned) {
    const c = await fetch(API + "/v1/betaTesters", {
      method: "POST",
      headers: { Authorization: "Bearer " + token(), "Content-Type": "application/json" },
      body: JSON.stringify({ data: { type: "betaTesters", attributes: { email: TESTER.email, firstName: TESTER.firstName, lastName: TESTER.lastName }, relationships: { betaGroups: { data: [{ type: "betaGroups", id: group.id }] } } } }),
    });
    const t = await c.text();
    console.log("create tester -> HTTP " + c.status + " " + t.slice(0, 600));
    if (c.status >= 300) { console.log("tester: none could be assigned to the internal group"); process.exit(1); }
    console.log("tester: created and assigned");
  }
  console.log("DONE");
})();
