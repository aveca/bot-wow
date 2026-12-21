import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const required = [
  "index.html",
  "404.html",
  ".nojekyll",
  "assets/style.css",
  "assets/app.js",
  ".github/workflows/pages.yml"
];

const failures = [];
for (const file of required) {
  if (!fs.existsSync(path.join(root, file))) failures.push(`missing: ${file}`);
}

const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
const app = fs.readFileSync(path.join(root, "assets/app.js"), "utf8");
const workflow = fs.readFileSync(path.join(root, ".github/workflows/pages.yml"), "utf8");

for (const asset of ["./assets/style.css", "./assets/app.js"]) {
  if (!index.includes(asset)) failures.push(`index missing asset reference: ${asset}`);
}

// --- Metadonnees sociales : une image reelle, annoncee correctement -------
// Une carte sociale sans image exploitable (dimensions absentes, fichier
// manquant ou image trop petite) degrade chaque partage, sans erreur
// visible au chargement de la page.
// Controle verrou : og:image + twitter:image pointent le meme fichier, les
// dimensions 1200x630 sont declarees, et le PNG livre fait vraiment 1200x630.
const ogImage = index.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
const twitterImage = index.match(/<meta name="twitter:image" content="([^"]+)"/)?.[1];
if (!ogImage) failures.push("index missing social image: og:image");
if (!twitterImage) failures.push("index missing social image: twitter:image (Twitter falls back to og:image)");
if (ogImage && twitterImage && ogImage !== twitterImage) {
  failures.push("index: twitter:image must point at the same file as og:image");
}
if (ogImage) {
  const meta = (p) => new RegExp(`<meta property="${p}" content="([^"]+)"`).exec(index)?.[1];
  if (meta("og:image:type") !== "image/png") failures.push("index missing og:image:type image/png");
  if (meta("og:image:width") !== "1200") failures.push("index missing og:image:width 1200");
  if (meta("og:image:height") !== "630") failures.push("index missing og:image:height 630");
  if (!meta("og:image:alt")) failures.push("index missing og:image:alt");
  const rel = decodeURIComponent(new URL(ogImage).pathname).replace(/^\/+/, "");
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) {
    failures.push(`social image file missing on disk: ${rel}`);
  } else {
    const bytes = fs.readFileSync(file);
    if (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
      failures.push(`social image is not a valid PNG: ${rel}`);
    } else if (bytes.length < 2048 || bytes.readUInt32BE(16) !== 1200 || bytes.readUInt32BE(20) !== 630) {
      failures.push(`social image must be a 1200x630 PNG: ${rel}`);
    }
  }
}

// --- Description de la page d'accueil : borne SEO -------------------------
const homeDescription = index.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "";
if (!homeDescription.trim()) failures.push("index.html : meta description vide");
if ([...homeDescription].length > 160) {
  failures.push(`index.html : meta description trop longue (${[...homeDescription].length} > 160)`);
}

if (!workflow.includes("actions/deploy-pages@v4")) failures.push("Pages deploy action missing");
if (!workflow.includes("actions/upload-pages-artifact@v3")) failures.push("Pages artifact action missing");
if (/sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|password\\s*[:=]/i.test(index + app)) {
  failures.push("possible secret/credential pattern detected in frontend");
}

const syntax = spawnSync(process.execPath, ["--check", "assets/app.js"], { encoding: "utf8" });
if (syntax.status !== 0) failures.push("assets/app.js syntax check failed");

// --- Demonstration de peche (chantier B) ---------------------------------
for (const file of ["demo.html", "assets/demo.js", "assets/route-planner.js", "assets/demo-map.json"]) {
  if (!fs.existsSync(path.join(root, file))) failures.push(`missing: ${file}`);
}
if (fs.existsSync(path.join(root, "demo.html"))) {
  const demo = fs.readFileSync(path.join(root, "demo.html"), "utf8");
  // La demonstration doit dependre de la carte simulee, jamais d'une session WoW.
  if (!demo.includes("./assets/demo.js")) failures.push("demo.html missing assets/demo.js");
  if (!/simul/i.test(demo)) failures.push("demo.html must state that the data is simulated");
  for (const asset of ["./assets/demo.js", "./assets/style.css"]) {
    if (!demo.includes(asset)) failures.push(`demo.html missing asset reference: ${asset}`);
  }
}
if (fs.existsSync(path.join(root, "assets/demo-map.json"))) {
  const map = JSON.parse(fs.readFileSync(path.join(root, "assets/demo-map.json"), "utf8"));
  if (map.simulated !== true) failures.push("assets/demo-map.json must be flagged as simulated");
  if (!Array.isArray(map.spots) || !map.spots.length) failures.push("assets/demo-map.json has no spot");
  // Le contrat de la carte : sans 'observations', le consommateur ne peut pas
  // distinguer un banc confirme d'un candidat.
  if (!map.spots.every((s) => typeof s.observations === "number")) {
    failures.push("assets/demo-map.json spots must carry 'observations'");
  }
}
for (const file of ["assets/demo.js", "assets/route-planner.js", "scripts/build-package.cjs", "assets/app.js"]) {
  const s = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (s.status !== 0) failures.push(`${file} syntax check failed`);
}

// --- Site public : pages liees, aucune page morte -------------------------
const PUBLIC_PAGES = [
  "index.html", "demo.html", "success.html", "cancel.html", "404.html",
  "features.html", "product.html", "fishing.html", "getting-started.html",
  "compatibility.html", "roadmap.html", "faq.html", "positionnement.html",
  "modules.html", "compare.html",
  "docs/index.html", "docs/install.html", "docs/changelog.html",
  "docs/known-issues.html", "docs/license.html",
  "docs/fr/index.html", "docs/fr/install.html", "docs/fr/changelog.html",
  "docs/fr/known-issues.html", "docs/fr/license.html",
  "legal/terms.html", "legal/privacy.html", "legal/refund.html",
  "legal/fr/terms.html", "legal/fr/privacy.html", "legal/fr/refund.html",
  "fr/index.html", "fr/demo.html", "fr/success.html", "fr/cancel.html",
  "fr/404.html", "fr/features.html", "fr/product.html", "fr/fishing.html",
  "fr/getting-started.html", "fr/compatibility.html", "fr/roadmap.html",
  "fr/faq.html", "fr/modules.html",
  "fr/compare.html",
  "de/index.html", "de/buy.html", "de/features.html", "de/product.html", "de/faq.html",
  "es/index.html", "es/buy.html", "es/features.html", "es/product.html", "es/faq.html",
  "pt-br/index.html", "pt-br/buy.html", "pt-br/features.html", "pt-br/product.html", "pt-br/faq.html",
  "ru/index.html", "ru/buy.html", "ru/features.html", "ru/product.html", "ru/faq.html",
  "it/index.html", "it/buy.html", "it/features.html", "it/product.html", "it/faq.html",
  "pl/index.html", "pl/buy.html", "pl/features.html", "pl/product.html", "pl/faq.html",
  "legal/de/terms.html", "legal/de/privacy.html", "legal/de/refund.html",
  "legal/es/terms.html", "legal/es/privacy.html", "legal/es/refund.html",
  "legal/pt-br/terms.html", "legal/pt-br/privacy.html", "legal/pt-br/refund.html",
  "legal/ru/terms.html", "legal/ru/privacy.html", "legal/ru/refund.html",
  "legal/it/terms.html", "legal/it/privacy.html", "legal/it/refund.html",
  "legal/pl/terms.html", "legal/pl/privacy.html", "legal/pl/refund.html",
  "assets/favicon.svg", "robots.txt", "sitemap.xml",
];
for (const file of PUBLIC_PAGES) {
  if (!fs.existsSync(path.join(root, file))) failures.push(`missing page: ${file}`);
}

// --- Registre des modules (source des statuts affichés) -------------------
if (fs.existsSync(path.join(root, "assets/modules.json"))) {
  const rec = JSON.parse(fs.readFileSync(path.join(root, "assets/modules.json"), "utf8"));
  const legal = new Set(["available", "development", "planned"]);
  if (!Array.isArray(rec.modules) || rec.modules.length === 0) {
    failures.push("assets/modules.json: aucun module");
  } else {
    const bad = rec.modules.filter((m) => !legal.has(m.status));
    if (bad.length) failures.push("assets/modules.json: statut illégal pour " + bad.map((m) => m.id).join(","));
    const ids = rec.modules.map((m) => m.id);
    if (new Set(ids).size !== ids.length) failures.push("assets/modules.json: ids dupliqués");
    // honnêteté : un module "planned" ne revendique rien de livré
    for (const m of rec.modules) {
      if (m.status === "planned" && ((m.shipped && m.shipped.en.length) || (m.shipped && m.shipped.fr.length))) {
        failures.push(`assets/modules.json: "${m.id}" est planned mais revendique du contenu livré`);
      }
      if (m.status === "available" && (!m.tests || !m.tests.length)) {
        failures.push(`assets/modules.json: "${m.id}" est available sans suite de tests`);
      }
    }
    // cohérence de version avec version.txt
    if (fs.existsSync(path.join(root, "version.txt"))) {
      const v = fs.readFileSync(path.join(root, "version.txt"), "utf8").trim();
      if (rec.version !== v) failures.push(`assets/modules.json: version ${rec.version} ≠ version.txt ${v}`);
    }
  }
  // la page modules doit être bilingue et référencer le registre
  for (const p of ["modules.html", "fr/modules.html"]) {
    if (fs.existsSync(path.join(root, p))) {
      const t = fs.readFileSync(path.join(root, p), "utf8");
      if (!t.includes("modules.json")) failures.push(`${p} doit citer la source modules.json`);
      if (!/st-(ok|dev|plan)/.test(t)) failures.push(`${p} doit afficher les pilules de statut`);
    }
  }
} else {
  failures.push("missing: assets/modules.json (registre des modules)");
}

// sitemap : les pages modules doivent y figurer. Le sitemap declare les
// URL SANS extension, celles que Cloudflare Pages sert reellement (une
// URL en `.html` repart en 308 vers sa forme propre) : les deux formes
// sont acceptees, la forme propre est la forme canonique.
if (fs.existsSync(path.join(root, "sitemap.xml"))) {
  const sm = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");
  for (const u of ["modules.html", "fr/modules.html"]) {
    const clean = u.replace(/\.html$/, "");
    if (!sm.includes(`/${u}<`) && !sm.includes(`/${clean}<`)) {
      failures.push(`sitemap.xml : URL manquante ${u}`);
    }
  }
}

// Chaque lien interne de la page d'accueil doit pointer vers une page
// existante (une page morte est un obstacle a l'achat).
// « Existante » = la forme servie par Cloudflare Pages : `/buy` designe
// `buy.html` et `/buy.html` repart en 308 vers `/buy`. Un lien sans
// extension n'est donc PAS un lien mort : c'est la forme canonique.
function pageExists(rel) {
  if (!rel) return true;
  const base = path.join(root, rel);
  if (fs.existsSync(base) && fs.statSync(base).isFile()) return true;
  // Polices auto-hebergees : le .woff2 preload n'existe dans le depot
  // qu'en .woff2.b64, materialise en .woff2 par build-site.mjs dans
  // l'artefact publie. La source .b64 presente = lien valide.
  if (rel.endsWith(".woff2") && fs.existsSync(base + ".b64")) return true;
  if (fs.existsSync(base + ".html")) return true;
  if (fs.existsSync(path.join(base, "index.html"))) return true;
  return false;
}

const home = fs.readFileSync(path.join(root, "index.html"), "utf8");
const hrefs = [...home.matchAll(/href="([^"#][^"]*)"/g)].map((m) => m[1]);
for (const href of new Set(hrefs)) {
  if (/^(https?:|mailto:)/.test(href)) continue;
  const target = href.split("#")[0].split("?")[0].replace(/^\.\//, "");
  if (!target) continue;
  if (!pageExists(target)) {
    failures.push(`lien interne mort dans index.html : ${href}`);
  }
}

// Aucune promesse non verifiee ne doit figurer dans les sections COMMERCIALES
// (hero, avantages, offre). Les sections de documentation et d'avertissement
// peuvent au contraire mentionner ces notions pour les mettre en sourdine.
// Le balisage réel utilise `class="hero variant-c"` et l'offre est
// la section `id="buy"` (avec un alias historique `id="offre"` séparé).
// Les sélecteurs exacts précédents ne trouvaient donc pas le hero et
// laissaient les garde-fous commerciaux partiellement inopérants.
const heroMatch = home.match(/<section\b(?=[^>]*\bclass="[^"]*\bhero\b[^"]*")[^>]*>[\s\S]*?<\/section>/i);
const offerMatch = home.match(/<section\b(?=[^>]*\bid="buy")[^>]*>[\s\S]*?<\/section>/i);
const heroCommercial = heroMatch?.[0] || "";
const offerCommercial = offerMatch?.[0] || "";

if (!heroCommercial) failures.push("index.html : section commerciale hero introuvable");
if (heroCommercial && !heroCommercial.includes('class="hero')) {
  failures.push("index.html : section hero mal extraite");
}
if (!offerCommercial) failures.push("index.html : section commerciale id=buy introuvable");
if (offerCommercial && !/\bid="buy"/.test(offerCommercial)) {
  failures.push("index.html : section d'offre mal extraite");
}

const commercial = [heroCommercial, offerCommercial].join('\n');
const forbidden = [/\bzero ban\b/i, /\bzéro ban\b/i, /24\/7/i, /garanti/i,
  /sans risque/i, /\bBG\b/, /Retail/i, /tous les niveaux/i, /\+\+ *joueurs/i,
  /zéro risque/i];
for (const re of forbidden) {
  if (re.test(commercial)) failures.push(`section commerciale : promesse a ne pas prouver : ${re}`);
}
// Aucune offre payante : la page d'accueil ne renvoie pas vers un paiement.
if (!home.includes("9,00 €") || !home.includes("29,00 €")) failures.push("index.html : les deux offres doivent etre explicites");
if (home.includes("buy.stripe.com")) failures.push("index.html : le Payment Link ne doit pas etre promu");
if (/308\s*ms|PrintWindow|window messages/i.test(home)) failures.push("index.html : argument d'automatisation encore present");

// --- Migrations D1 : le schema doit etre reproductible --------------------
// FIX 2026-10-23 : les migrations sont separees par base de donnees.
//   migrations/production : metier et paiement (botwow-production)
//   migrations/analytics  : telemetrie uniquement (botwow-analytics)
// Melanger les deux dans un meme repertoire faisait proposer a wrangler
// l'application des migrations metier sur la base de telemetrie.
const PROD_MIGRATIONS = [
  "migrations/production/0001_botwow_emails.sql",
  "migrations/production/0002_botwow_licenses.sql",
  "migrations/production/0003_botwow_payment_integrity.sql",
  "migrations/production/0004_reconcile_order_ids.sql",
];
for (const file of PROD_MIGRATIONS) {
  if (!fs.existsSync(path.join(root, file))) failures.push(`missing: ${file}`);
}
if (fs.existsSync(path.join(root, "migrations/production/0002_botwow_licenses.sql"))) {
  const mig = fs.readFileSync(path.join(root, "migrations/production/0002_botwow_licenses.sql"), "utf8");

  for (const t of ["orders", "licenses", "activations", "downloads", "webhook_events", "mollie_customers"]) {
    if (!new RegExp(`CREATE TABLE IF NOT EXISTS ${t}\\b`, "i").test(mig)) {
      failures.push(`migration 0002 missing table: ${t}`);
    }
  }
}

// --- Separation des migrations par base ---------------------------------
// La base de telemetrie ne doit JAMAIS recevoir de table de paiement.
const ANALYTICS_TABLES = ["events", "rl"];
const FORBIDDEN_IN_ANALYTICS = ["orders", "licenses", "activations", "downloads", "webhook_events", "mollie_customers", "deliveries", "admin_sessions", "botwow_emails"];
const analyticsDir = path.join(root, "migrations", "analytics");
if (!fs.existsSync(analyticsDir)) {
  failures.push("missing: migrations/analytics (migrations de telemetrie)");
} else {
  const analyticsFiles = fs.readdirSync(analyticsDir).filter((f) => f.endsWith(".sql"));
  if (analyticsFiles.length === 0) failures.push("migrations/analytics est vide");
  for (const f of analyticsFiles) {
    const content = fs.readFileSync(path.join(analyticsDir, f), "utf8");
    for (const t of FORBIDDEN_IN_ANALYTICS) {
      if (new RegExp(`CREATE TABLE(\\s+IF NOT EXISTS)?\\s+${t}\\b`, "i").test(content)) {
        failures.push(`migrations/analytics/${f} : table de paiement interdite (${t})`);
      }
    }
  }
  // Aucune table de paiement n'a ete trouvee (verification faite juste au
  // dessus). On passe a la verification d'ensemble des tables de telemetrie.
  // Les tables de telemetrie sont reparties sur PLUSIEURS fichiers
  // (0001 events, 0002 rl) : on verifie leur presence dans l'ENSEMBLE.
  const analyticsAll = analyticsFiles
    .map((f) => fs.readFileSync(path.join(analyticsDir, f), "utf8"))
    .join("\n");
  for (const t of ANALYTICS_TABLES) {
    if (!new RegExp(`CREATE TABLE(\\s+IF NOT EXISTS)?\\s+${t}\\b`, "i").test(analyticsAll)) {
      failures.push(`migrations/analytics : table de telemetrie attendue manquante (${t})`);
    }
  }
}
// Chaque base doit declarer son propre migrations_dir dans wrangler.toml.
if (fs.existsSync(path.join(root, "wrangler.toml"))) {
  const cfg = fs.readFileSync(path.join(root, "wrangler.toml"), "utf8");
  const m = cfg.match(/\[\[d1_databases\]\][\s\S]*?migrations_dir\s*=\s*"([^"]+)"/g) || [];
  if (m.length < 2) failures.push("wrangler.toml : chaque base D1 doit declarer migrations_dir");
  if (!cfg.includes("migrations/production")) failures.push("wrangler.toml : migrations_dir production manquant");
  if (!cfg.includes("migrations/analytics")) failures.push("wrangler.toml : migrations_dir analytics manquant");
}

const lockCheck = spawnSync(process.execPath, ["scripts/check-agent-state.mjs"], { encoding: "utf8" });
if (lockCheck.status !== 0) {
  failures.push("etat agent invalide\n" + (lockCheck.stdout || "") + (lockCheck.stderr || ""));
}

if (failures.length) {
  console.error("BOT-WOW validation FAILED");
  for (const f of failures) console.error(" - " + f);
  process.exit(1);
}

console.log("BOT-WOW validation PASS");
console.log("Checked required files, asset references, Pages workflow, frontend secret patterns, JavaScript syntax, "
  + "the fishing demo (simulated map + contract), the distribution scripts and the D1 migrations.");
