// App Store 提出の準備（バージョン・説明文・スクリーンショット・価格・年齢・ビルド紐づけ・審査情報）。
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const APP = "6843137369";
const BUILD_ID = "2ca8ff02-06ef-46c3-a40b-b35abb05b39d"; // 1.0 (9)
const VERSION = "1.0";
const API = "https://api.appstoreconnect.apple.com";
const SUPPORT_URL = "https://teraitadashi.github.io/10yen/";
const PRIVACY_URL = "https://teraitadashi.github.io/10yen/privacy/";
const COPY = {
  name: "10円弾き駄菓子屋",
  subtitle: "昭和の駄菓子屋の10円ゲーム",
  keywords: "駄菓子屋,10円,弾き,レトロ,昭和,ゲーム,パチンコ,新幹線",
  description: "昭和の駄菓子屋で遊んだ、10円玉を弾くレトロゲームです。\n\n新幹線ゲームII、HOP STEP JUMP、FOOTBALL、ピンポンパン、世界一周の5機種を収録。レバーのタイミングと弾く強さを見極めて、10円玉をゴールへ運びましょう。\n\n無料でプレイできます。",
};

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
  if (r.status >= 300) throw new Error(method + " " + url + " -> HTTP " + r.status + " " + JSON.stringify(j.errors || t).slice(0, 500));
  return j;
}
async function step(name, fn) {
  try { const r = await fn(); console.log("OK  " + name + (r !== undefined ? " " + r : "")); return r; }
  catch (e) { console.log("ERR " + name + ": " + e.message); return undefined; }
}

(async () => {
  // 1) アプリ情報（カテゴリ・年齢・名前・プライバシーURL）
  const appInfo = await step("appInfo", async () => (await req("GET", "/v1/apps/" + APP + "/appInfos")).data[0]);
  if (appInfo) {
    await step("category GAMES", () => req("PATCH", "/v1/appInfos/" + appInfo.id, { data: { type: "appInfos", id: appInfo.id, relationships: { primaryCategory: { data: { type: "appCategories", id: "GAMES" } } } } }).then(() => ""));
    const infoLocs = await step("appInfoLocs list", async () => (await req("GET", "/v1/appInfos/" + appInfo.id + "/appInfoLocalizations")).data || []);
    const existing = (infoLocs || []).find((l) => l.attributes.locale === "ja");
    const attrs = { name: COPY.name, subtitle: COPY.subtitle, privacyPolicyUrl: PRIVACY_URL };
    if (existing) {
      await step("appInfo ja update", () => req("PATCH", "/v1/appInfoLocalizations/" + existing.id, { data: { type: "appInfoLocalizations", id: existing.id, attributes: attrs } }).then(() => ""));
    } else {
      await step("appInfo ja create", () => req("POST", "/v1/appInfoLocalizations", { data: { type: "appInfoLocalizations", attributes: { locale: "ja", ...attrs }, relationships: { appInfo: { data: { type: "appInfos", id: appInfo.id } } } } }).then(() => ""));
    }
    const age = await step("ageRating get", async () => (await req("GET", "/v1/appInfos/" + appInfo.id + "/ageRatingDeclaration")).data);
    if (age) {
      const none = { alcoholTobaccoOrDrugUseOrReferences: "NONE", contests: "NONE", gamblingSimulated: "NONE", gunsOrOtherWeapons: "NONE", horrorOrFearThemes: "NONE", matureOrSuggestiveThemes: "NONE", medicalOrTreatmentInformation: "NONE", profanityOrCrudeHumor: "NONE", sexualContentGraphicAndNudity: "NONE", sexualContentOrNudity: "NONE", violenceCartoonOrFantasy: "NONE", violenceRealistic: "NONE", violenceRealisticProlongedGraphicOrSadistic: "NONE", gambling: false, unrestrictedWebAccess: false, lootBox: false, messagingAndChat: false, userGeneratedContent: false, advertising: true, healthOrWellnessTopics: false, parentalControls: false, ageAssurance: false, socialMedia: false };
      await step("ageRating 4+", () => req("PATCH", "/v1/ageRatingDeclarations/" + age.id, { data: { type: "ageRatingDeclarations", id: age.id, attributes: none } }).then(() => ""));
    }
  }
  await step("contentRights", () => req("PATCH", "/v1/apps/" + APP, { data: { type: "apps", id: APP, attributes: { contentRightsDeclaration: "DOES_NOT_USE_THIRD_PARTY_CONTENT" } } }).then(() => ""));

  // 2) バージョン 1.0
  let ver = await step("version find", async () => (await req("GET", "/v1/apps/" + APP + "/appStoreVersions?filter[platform]=IOS&limit=10")).data.find((v) => v.attributes.versionString === VERSION));
  if (!ver) {
    ver = await step("version create", async () => (await req("POST", "/v1/appStoreVersions", { data: { type: "appStoreVersions", attributes: { platform: "IOS", versionString: VERSION, copyright: "2026 Tadashi Terai", releaseType: "AFTER_APPROVAL" }, relationships: { app: { data: { type: "apps", id: APP } } } } })).data);
  }
  if (!ver) { console.log("STOP: no version"); return; }
  console.log("version id=" + ver.id + " state=" + ver.attributes.appStoreState);
  await step("copyright set", () => req("PATCH", "/v1/appStoreVersions/" + ver.id, { data: { type: "appStoreVersions", id: ver.id, attributes: { copyright: "2026 Tadashi Terai" } } }).then(() => ""));

  // 3) 日本語の説明文・キーワード・サポートURL
  let vloc = await step("vloc list", async () => ((await req("GET", "/v1/appStoreVersions/" + ver.id + "/appStoreVersionLocalizations")).data || []).find((l) => l.attributes.locale === "ja"));
  const vattrs = { description: COPY.description, keywords: COPY.keywords, supportUrl: SUPPORT_URL, marketingUrl: SUPPORT_URL };
  if (vloc) {
    await step("vloc ja update", () => req("PATCH", "/v1/appStoreVersionLocalizations/" + vloc.id, { data: { type: "appStoreVersionLocalizations", id: vloc.id, attributes: vattrs } }).then(() => ""));
  } else {
    vloc = await step("vloc ja create", async () => (await req("POST", "/v1/appStoreVersionLocalizations", { data: { type: "appStoreVersionLocalizations", attributes: { locale: "ja", ...vattrs }, relationships: { appStoreVersion: { data: { type: "appStoreVersions", id: ver.id } } } } })).data);
  }

  // 4) ビルド 1.0 (9) を紐づけ
  await step("build link", () => req("PATCH", "/v1/appStoreVersions/" + ver.id + "/relationships/build", { data: { type: "builds", id: BUILD_ID } }).then(() => ""));

  // 5) 審査用の連絡先
  const rd = await step("review detail find", async () => (await req("GET", "/v1/appStoreVersions/" + ver.id + "/appStoreReviewDetail")).data);
  const rattrs = { contactFirstName: "Tadashi", contactLastName: "Terai", contactEmail: "teraitadashi@gmail.com", contactPhone: process.env.REVIEW_PHONE || "", demoAccountRequired: false, notes: "ゲーム内の所持金は端末に保存されます。アカウントやログインは不要です。" };
  if (!process.env.REVIEW_PHONE) {
    console.log("review contact: skipped (phone is entered in App Store Connect)");
  } else if (rd && rd.id) {
    await step("review detail update", () => req("PATCH", "/v1/appStoreReviewDetails/" + rd.id, { data: { type: "appStoreReviewDetails", id: rd.id, attributes: rattrs } }).then(() => ""));
  } else {
    await step("review detail create", () => req("POST", "/v1/appStoreReviewDetails", { data: { type: "appStoreReviewDetails", attributes: rattrs, relationships: { appStoreVersion: { data: { type: "appStoreVersions", id: ver.id } } } } }).then(() => ""));
  }

  // 6) 価格：無料（日本）
  await step("price free", async () => {
    const pts = await req("GET", "/v1/apps/" + APP + "/appPricePoints?filter[territory]=JPN&limit=200");
    const free = (pts.data || []).find((p) => String(p.attributes.customerPrice) === "0" || String(p.attributes.customerPrice) === "0.0");
    if (!free) throw new Error("free price point not found");
    await req("POST", "/v1/appPriceSchedules", {
      data: { type: "appPriceSchedules", relationships: { app: { data: { type: "apps", id: APP } }, baseTerritory: { data: { type: "territories", id: "JPN" } }, manualPrices: { data: [{ type: "appPrices", id: "${p1}" }] } } },
      included: [{ type: "appPrices", id: "${p1}", attributes: { startDate: null }, relationships: { appPricePoint: { data: { type: "appPricePoints", id: free.id } } } }],
    });
    return "JPN free";
  });

  // 7) スクリーンショット（iPhone 6.7/6.9 = 1290x2796）
  if (vloc) {
    const have = await step("screenshot sets list", async () => ((await req("GET", "/v1/appStoreVersionLocalizations/" + vloc.id + "/appScreenshotSets")).data || []).find((x) => x.attributes.screenshotDisplayType === "APP_IPHONE_67"));
    const set = have || await step("screenshot set", async () => (await req("POST", "/v1/appScreenshotSets", { data: { type: "appScreenshotSets", attributes: { screenshotDisplayType: "APP_IPHONE_67" }, relationships: { appStoreVersionLocalization: { data: { type: "appStoreVersionLocalizations", id: vloc.id } } } } })).data);
    if (set && !have) {
      const dir = path.join(__dirname, "screens");
      for (const f of ["01_game.png", "02_howto.png", "03_empty.png"]) {
        await step("shot " + f, async () => {
          const buf = fs.readFileSync(path.join(dir, f));
          const res = await req("POST", "/v1/appScreenshots", { data: { type: "appScreenshots", attributes: { fileName: f, fileSize: buf.length }, relationships: { appScreenshotSet: { data: { type: "appScreenshotSets", id: set.id } } } } });
          for (const op of res.data.attributes.uploadOperations) {
            const chunk = buf.subarray(op.offset, op.offset + op.length);
            const headers = {}; (op.requestHeaders || []).forEach((h) => (headers[h.name] = h.value));
            const r = await fetch(op.url, { method: op.method, headers, body: chunk });
            if (r.status >= 300) throw new Error("upload part HTTP " + r.status);
          }
          const md5 = crypto.createHash("md5").update(buf).digest("hex");
          await req("PATCH", "/v1/appScreenshots/" + res.data.id, { data: { type: "appScreenshots", id: res.data.id, attributes: { uploaded: true, sourceFileChecksum: md5 } } });
          return res.data.id;
        });
      }
    }
  }
  const shotLoc = vloc ? await step("shots check", async () => (await req("GET", "/v1/appStoreVersionLocalizations/" + vloc.id + "/appScreenshotSets")).data) : null;
  if (shotLoc) for (const st of shotLoc) { const n = await step("shot count " + st.attributes.screenshotDisplayType, async () => (await req("GET", "/v1/appScreenshotSets/" + st.id + "/appScreenshots")).data.map((x) => x.attributes.assetDeliveryState && x.attributes.assetDeliveryState.state).join(",")); }
  console.log("DONE");
})();
