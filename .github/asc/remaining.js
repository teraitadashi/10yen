// 審査用ビルドの差し替え、配信地域（日本のみ）、課金の審査用スクリーンショット。提出はしない。冪等。
const crypto = require("crypto");
const fs = require("fs");
const APP = "6843137369";
const IAP = "6843137729";
const BUILD_VERSION = "12";
const VERSION = "1.0";
const API = "https://api.appstoreconnect.apple.com";

function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "ES256", kid: process.env.KID, typ: "JWT" });
  const body = b64({ iss: process.env.ISS, iat: now, exp: now + 900, aud: "appstoreconnect-v1" });
  const sig = crypto.sign("sha256", Buffer.from(head + "." + body), { key: process.env.P8, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return head + "." + body + "." + sig;
}
async function req(method, url, body) {
  const full = url.startsWith("http") ? url : API + url;
  const r = await fetch(full, { method, headers: { Authorization: "Bearer " + token(), "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = {}; try { j = t ? JSON.parse(t) : {}; } catch (e) {}
  if (r.status >= 300) throw new Error(method + " " + url + " -> HTTP " + r.status + " " + JSON.stringify(j.errors || t).slice(0, 400));
  return j;
}
async function step(name, fn) {
  try { const r = await fn(); console.log("OK  " + name + (r !== undefined ? " " + r : "")); return r; }
  catch (e) { console.log("ERR " + name + ": " + e.message); return undefined; }
}

const rel = (type, id) => ({ data: { type, id } });

(async () => {
  // 1) 審査用ビルド
  const ver = (await req("GET", "/v1/apps/" + APP + "/appStoreVersions?filter[platform]=IOS&limit=10")).data.find((v) => v.attributes.versionString === VERSION);
  console.log("OK  version state=" + ver.attributes.appStoreState);
  await step("build link", async () => {
    const b = (await req("GET", "/v1/builds?filter[app]=" + APP + "&filter[version]=" + BUILD_VERSION)).data[0];
    if (!b || b.attributes.processingState !== "VALID") throw new Error("build not ready");
    await req("PATCH", "/v1/appStoreVersions/" + ver.id + "/relationships/build", rel("builds", b.id));
    return "-> " + (await req("GET", "/v1/appStoreVersions/" + ver.id + "/build")).data.attributes.version;
  });

  // 2) 配信地域: 日本のみ。未作成（404）のときだけ新規作成する
  await step("availability", async () => {
    let cur = null;
    try { cur = (await req("GET", "/v1/apps/" + APP + "/appAvailabilityV2")).data; } catch (e) { if (!e.message.includes("HTTP 404")) throw e; }
    if (!cur) {
      // 全地域を列挙し、日本だけ available=true にする
      const all = (await req("GET", "/v1/territories?limit=200")).data.map((x) => x.id);
      if (!all.includes("JPN")) throw new Error("JPN not listed");
      await req("POST", "/v2/appAvailabilities", {
        data: { type: "appAvailabilities", attributes: { availableInNewTerritories: false },
          relationships: { app: rel("apps", APP), territoryAvailabilities: { data: all.map((t) => ({ type: "territoryAvailabilities", id: "${" + t + "}" })) } } },
        included: all.map((t) => ({ type: "territoryAvailabilities", id: "${" + t + "}", attributes: { available: t === "JPN" }, relationships: { territory: rel("territories", t) } })),
      });
      cur = (await req("GET", "/v1/apps/" + APP + "/appAvailabilityV2")).data;
    }
    const t = (await req("GET", "/v2/appAvailabilities/" + cur.id + "/territoryAvailabilities?include=territory&limit=200")).data;
    return "new=" + cur.attributes.availableInNewTerritories + " on=" + t.filter((x) => x.attributes.available).map((x) => x.relationships.territory.data.id).join(",").slice(0, 200);
  });

  // 3) 課金商品: 配信地域と審査用スクリーンショット
  await step("iap availability", async () => {
    let cur = null;
    try { cur = (await req("GET", "/v2/inAppPurchases/" + IAP + "/inAppPurchaseAvailability")).data; } catch (e) { if (!e.message.includes("HTTP 404")) throw e; }
    if (cur) return "exists";
    await req("POST", "/v1/inAppPurchaseAvailabilities", { data: { type: "inAppPurchaseAvailabilities", attributes: { availableInNewTerritories: false }, relationships: { inAppPurchase: rel("inAppPurchases", IAP), availableTerritories: { data: [{ type: "territories", id: "JPN" }] } } } });
    return "created JPN";
  });
  await step("iap screenshot", async () => {
    let cur = null;
    try { cur = (await req("GET", "/v2/inAppPurchases/" + IAP + "/appStoreReviewScreenshot")).data; } catch (e) { if (!e.message.includes("HTTP 404")) throw e; }
    if (cur) return "exists " + JSON.stringify(cur.attributes.assetDeliveryState);
    const buf = fs.readFileSync(".github/asc/screens/01_game.png");
    const r = (await req("POST", "/v1/inAppPurchaseAppStoreReviewScreenshots", { data: { type: "inAppPurchaseAppStoreReviewScreenshots", attributes: { fileName: "purchase.png", fileSize: buf.length }, relationships: { inAppPurchaseV2: rel("inAppPurchases", IAP) } } })).data;
    for (const op of r.attributes.uploadOperations) {
      const u = await fetch(op.url, { method: op.method, headers: Object.fromEntries(op.requestHeaders.map((h) => [h.name, h.value])), body: buf.subarray(op.offset, op.offset + op.length) });
      if (!u.ok) throw new Error("upload HTTP " + u.status);
    }
    await req("PATCH", "/v1/inAppPurchaseAppStoreReviewScreenshots/" + r.id, { data: { type: r.type, id: r.id, attributes: { uploaded: true, sourceFileChecksum: crypto.createHash("md5").update(buf).digest("hex") } } });
    return "uploaded";
  });
  await new Promise((r) => setTimeout(r, 30000));
  await step("iap state", async () => (await req("GET", "/v2/inAppPurchases/" + IAP)).data.attributes.state);
  console.log("DONE");
})();
