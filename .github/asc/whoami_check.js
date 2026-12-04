const crypto = require("crypto");
const API = "https://api.appstoreconnect.apple.com";
function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "ES256", kid: process.env.KID, typ: "JWT" });
  const body = b64({ iss: process.env.ISS, iat: now, exp: now + 900, aud: "appstoreconnect-v1" });
  const sig = crypto.sign("sha256", Buffer.from(head + "." + body), { key: process.env.P8, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return head + "." + body + "." + sig;
}
async function get(u) { const r = await fetch(API + u, { headers: { Authorization: "Bearer " + token() } }); return { s: r.status, j: await r.json().catch(() => ({})) }; }
(async () => {
  const u = await get("/v1/users?limit=200");
  console.log("users HTTP " + u.s);
  (u.j.data || []).forEach((x) => console.log("user: " + (x.attributes.username || "") + " roles=" + (x.attributes.roles || []).join(",") + " allApps=" + x.attributes.allAppsVisible + " provisioning=" + x.attributes.provisioningAllowed));
  const t = await get("/v1/betaTesters?limit=200");
  console.log("betaTesters HTTP " + t.s + " count=" + (t.j.data || []).length);
  (t.j.data || []).forEach((x) => console.log("tester: " + x.attributes.email + " " + (x.attributes.firstName || "") + " state=" + x.attributes.state));
})();
