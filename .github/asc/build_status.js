const crypto = require("crypto");
const API = "https://api.appstoreconnect.apple.com";
const APP = "6843137369";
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
  const b = await get("/v1/builds?filter[app]=" + APP + "&sort=-uploadedDate&limit=5");
  console.log("builds HTTP " + b.s);
  (b.j.data || []).forEach((x) => console.log("build id=" + x.id + " version=" + x.attributes.version + " processingState=" + x.attributes.processingState + " expired=" + x.attributes.expired + " uploaded=" + x.attributes.uploadedDate));
  const g = await get("/v1/apps/" + APP + "/betaGroups?limit=50");
  (g.j.data || []).forEach((x) => console.log("group " + x.id + " name=" + x.attributes.name + " internal=" + x.attributes.isInternalGroup + " hasAccessToAllBuilds=" + x.attributes.hasAccessToAllBuilds));
  const grp = (g.j.data || []).find((x) => x.attributes.name === "内部テスト");
  if (grp) {
    const gb = await get("/v1/betaGroups/" + grp.id + "/builds?limit=20");
    console.log("group builds HTTP " + gb.s);
    (gb.j.data || []).forEach((x) => console.log("  in group: build " + x.attributes.version + " id=" + x.id));
  }
})();
