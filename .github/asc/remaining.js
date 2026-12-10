// 提出前の残り設定: 配信地域（日本のみ）、年齢制限の確認、審査情報（デモアカウント不要）、課金の状態確認。冪等。
const crypto = require("crypto");
const APP = "6843137369";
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

(async () => {
  // 1) 配信地域：日本のみ
  const avail = await step("availability get", async () => (await req("GET", "/v1/apps/" + APP + "/appAvailabilityV2")).data);
  if (avail) {
    await step("availability: new territories off", () => req("PATCH", "/v2/appAvailabilities/" + avail.id, { data: { type: "appAvailabilities", id: avail.id, attributes: { availableInNewTerritories: false } } }).then(() => ""));
    const tas = await step("territory list", async () => (await req("GET", "/v2/appAvailabilities/" + avail.id + "/territoryAvailabilities?limit=200")).data || []);
    if (tas) {
      const jpn = tas.find((t) => t.relationships && t.relationships.territory && t.relationships.territory.data.id === "JPN");
      const others = tas.filter((t) => t !== jpn && t.attributes.available);
      await step("JPN available", async () => { if (!jpn) throw new Error("JPN row not found"); return jpn.attributes.available ? "already" : (await req("PATCH", "/v1/territoryAvailabilities/" + jpn.id, { data: { type: "territoryAvailabilities", id: jpn.id, attributes: { available: true } } }).then(() => "set")); });
      let off = 0;
      for (const t of others) { await step("off " + t.relationships.territory.data.id, () => req("PATCH", "/v1/territoryAvailabilities/" + t.id, { data: { type: "territoryAvailabilities", id: t.id, attributes: { available: false } } }).then(() => "")) ? off++ : null; }
      console.log("territories turned off: " + off + " / " + others.length);
    }
  }

  // 2) 年齢制限の現状（位置情報などの新しい質問の有無を確認）
  await step("ageRating attributes", async () => {
    const info = (await req("GET", "/v1/apps/" + APP + "/appInfos")).data[0];
    const age = (await req("GET", "/v1/appInfos/" + info.id + "/ageRatingDeclaration")).data;
    return Object.keys(age.attributes).join(",");
  });

  // 3) 審査情報：デモアカウント不要（サインイン不要）
  const ver = (await req("GET", "/v1/apps/" + APP + "/appStoreVersions?filter[platform]=IOS&limit=10")).data.find((v) => v.attributes.versionString === VERSION);
  const rd = ver && await step("review detail get", async () => (await req("GET", "/v1/appStoreVersions/" + ver.id + "/appStoreReviewDetail")).data);
  if (rd) {
    await step("demoAccountRequired=false", () => req("PATCH", "/v1/appStoreReviewDetails/" + rd.id, { data: { type: "appStoreReviewDetails", id: rd.id, attributes: { demoAccountRequired: false, notes: "ゲーム内の所持金は端末に保存されます。アカウントやログインは不要です。" } } }).then(() => ""));
  }

  // 4) 課金の状態（バージョンへの紐づけは確認のみ）
  await step("iap list", async () => (await req("GET", "/v1/apps/" + APP + "/inAppPurchasesV2?limit=50")).data.map((x) => x.attributes.productId + " " + x.attributes.state).join(" | "));
  console.log("DONE");
})();
