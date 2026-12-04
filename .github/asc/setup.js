// App Store Connect API の冪等セットアップ。setup.json の apply が true のときだけ作成・変更する。
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "setup.json"), "utf8"));
const BUNDLE_ID = "jp.teraitadashi.dagashiya10yen";
const BUNDLE_NAME = "Dagashiya10yen"; // バンドルIDの内部名は英数字のみ
const PRODUCT_ID = "jp.teraitadashi.dagashiya10yen.yen1000";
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
  const r = await fetch(full, {
    method,
    headers: { Authorization: "Bearer " + token(), "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.log(method + " " + url + " -> HTTP " + r.status + " " + JSON.stringify(j.errors || j).slice(0, 1000));
    process.exit(1);
  }
  return j;
}

async function allPages(url) {
  let out = [], next = url;
  while (next) {
    const j = await call("GET", next);
    out = out.concat(j.data || []);
    next = j.links && j.links.next ? j.links.next : null;
  }
  return out;
}

(async () => {
  console.log("apply=" + cfg.apply);

  // 1) バンドルID
  const bq = await call("GET", "/v1/bundleIds?filter[identifier]=" + encodeURIComponent(BUNDLE_ID) + "&limit=5");
  if ((bq.data || []).some((b) => b.attributes.identifier === BUNDLE_ID)) {
    console.log("bundleId: exists");
  } else if (cfg.apply) {
    await call("POST", "/v1/bundleIds", { data: { type: "bundleIds", attributes: { identifier: BUNDLE_ID, name: BUNDLE_NAME, platform: "IOS" } } });
    console.log("bundleId: created");
  } else {
    console.log("bundleId: DRY RUN would create");
  }

  // 2) アプリ（本人が作成済みか）
  const aq = await call("GET", "/v1/apps?filter[bundleId]=" + encodeURIComponent(BUNDLE_ID) + "&limit=5");
  const app = (aq.data || [])[0];
  if (!app) {
    console.log("app: NOT FOUND for bundleId " + BUNDLE_ID + "（App Store Connectでアプリを作成してください）");
    return;
  }
  console.log("app: found id=" + app.id + " name=" + app.attributes.name);

  // 3) 消耗型課金商品
  const iq = await call("GET", "/v1/apps/" + app.id + "/inAppPurchasesV2?filter[productId]=" + encodeURIComponent(PRODUCT_ID) + "&limit=5");
  let iap = (iq.data || []).find((p) => p.attributes.productId === PRODUCT_ID);
  if (iap) {
    console.log("iap: exists id=" + iap.id + " state=" + iap.attributes.state);
    return;
  }
  if (!cfg.apply) {
    console.log("iap: DRY RUN would create " + PRODUCT_ID);
    return;
  }
  const created = await call("POST", "/v2/inAppPurchases", {
    data: {
      type: "inAppPurchases",
      attributes: { name: "Yen1000 Pack", productId: PRODUCT_ID, inAppPurchaseType: "CONSUMABLE", reviewNote: "100円で1000円分の所持金を購入できます（ゲーム内通貨の消耗型）。" },
      relationships: { app: { data: { type: "apps", id: app.id } } },
    },
  });
  iap = created.data;
  console.log("iap: created id=" + iap.id);

  // 4) 価格（日本、100円）
  const points = await allPages("/v2/inAppPurchases/" + iap.id + "/pricePoints?filter[territory]=JPN&limit=200");
  const pp = points.find((p) => String(p.attributes.customerPrice) === "100");
  if (!pp) {
    console.log("price: 100円の価格ポイントが見つかりません。候補: " + points.map((p) => p.attributes.customerPrice).slice(0, 40).join(", "));
    process.exit(1);
  }
  await call("POST", "/v1/inAppPurchasePriceSchedules", {
    data: {
      type: "inAppPurchasePriceSchedules",
      relationships: {
        inAppPurchase: { data: { type: "inAppPurchases", id: iap.id } },
        baseTerritory: { data: { type: "territories", id: "JPN" } },
        manualPrices: { data: [{ type: "inAppPurchasePrices", id: "${price1}" }] },
      },
    },
    included: [
      {
        type: "inAppPurchasePrices",
        id: "${price1}",
        attributes: { startDate: null },
        relationships: { inAppPurchasePricePoint: { data: { type: "inAppPurchasePricePoints", id: pp.id } } },
      },
    ],
  });
  console.log("price: set 100 JPY");

  // 5) 日本語の表示名・説明
  await call("POST", "/v1/inAppPurchaseLocalizations", {
    data: {
      type: "inAppPurchaseLocalizations",
      attributes: { locale: "ja", name: "1000円分", description: "ゲーム内の所持金を1000円分追加します。" },
      relationships: { inAppPurchaseV2: { data: { type: "inAppPurchases", id: iap.id } } },
    },
  });
  console.log("localization: ja set");
})();
