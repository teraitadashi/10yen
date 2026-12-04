// App Store Connect API: バンドルIDの登録（冪等）。setup.json の apply が true のときだけ作成する。
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "setup.json"), "utf8"));
const BUNDLE_ID = "jp.teraitadashi.dagashiya10yen";
const NAME = "Dagashiya10yen"; // バンドルIDの内部名は英数字のみ（ストアの表示名は App Store Connect のアプリ側で設定）
const API = "https://api.appstoreconnect.apple.com";

function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "ES256", kid: process.env.KID, typ: "JWT" });
  const body = b64({ iss: process.env.ISS, iat: now, exp: now + 900, aud: "appstoreconnect-v1" });
  const sig = crypto.sign("sha256", Buffer.from(head + "." + body), { key: process.env.P8, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return head + "." + body + "." + sig;
}

async function call(method, p, body) {
  const r = await fetch(API + p, {
    method,
    headers: { Authorization: "Bearer " + token(), "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.log(method + " " + p + " -> HTTP " + r.status + " " + JSON.stringify(j.errors || j).slice(0, 800));
    process.exit(1);
  }
  return j;
}

(async () => {
  console.log("apply=" + cfg.apply);
  const q = await call("GET", "/v1/bundleIds?filter[identifier]=" + encodeURIComponent(BUNDLE_ID) + "&limit=5");
  const found = (q.data || []).find((b) => b.attributes.identifier === BUNDLE_ID);
  if (found) {
    console.log("bundleId already exists: " + found.id + " " + BUNDLE_ID);
    return;
  }
  if (!cfg.apply) {
    console.log("DRY RUN: would create bundleId " + BUNDLE_ID + " (" + NAME + ")");
    return;
  }
  const c = await call("POST", "/v1/bundleIds", {
    data: { type: "bundleIds", attributes: { identifier: BUNDLE_ID, name: NAME, platform: "IOS" } },
  });
  console.log("created bundleId: " + c.data.id + " " + c.data.attributes.identifier);
})();
