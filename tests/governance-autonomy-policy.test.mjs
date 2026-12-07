#!/usr/bin/env node
/**
 * governance-autonomy-policy.test.mjs — garde-fou de la règle permanente
 * d'autonomie (décision du propriétaire du 2026-12-03).
 *
 * La règle est écrite dans AGENTS.md, section « Gouvernance : autonomie de
 * décision et d'exécution ». Ce test vérifie que les clauses clés restent
 * présentes et que la section ne contredit pas les interdictions absolues
 * existantes (paiements, secrets, données clients, Worker, R2/D1).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}

console.log('=== GOUVERNANCE : AUTONOMIE PERMANENTE ===');

const agents = read('AGENTS.md');
const section = agents.split('## Gouvernance : autonomie')[1]?.split('\n## ')[0] || '';
const contract = read('AUTONOMY_CONTRACT.md');

check(
  'AGENTS.md contient la section de gouvernance permanente',
  section.length > 200
);

// Clauses d'autorisation permanentes
check(
  'autorise le merge sur main quand les contrôles sont verts',
  /fusionner sur `main`/.test(section) && /contrôles sont verts/.test(section)
);
check(
  'autorise le déploiement Cloudflare Pages reversible',
  /d[eé]ployer sur Cloudflare Pages/.test(section)
);
check(
  'interdit explicitement les demandes de validation ordinaires',
  /Ne demande jamais une autorisation pour une op[eé]ration d[eé]j[aà] couverte/.test(section)
);
check(
  'rapports non bloquants, terminés par la prochaine action',
  /Ne termine jamais un rapport par une demande de validation ordinaire/.test(section)
);

// Le périmètre financier/sensible reste sous gate humain
for (const clause of [
  /d[eé]bite r[eé]ellement une carte/,
  /modifie les prix, abonnements, remboursements/,
  /modifie le fonctionnement r[eé]el du checkout/,
  /modifie les secrets, cl[eé]s API, credentials/,
  /expose, supprime ou modifie des donn[eé]es personnelles ou clients/,
]) {
  check(
    `gate humain conserve : ${clause.source.slice(0, 28)}...`,
    clause.test(section)
  );
}

// Priorité des règles de sécurité existantes (pas d'écrasement)
check(
  'la section declare completer sans remplacer les regles existantes',
  /elle ne les remplace pas/.test(section)
);
check(
  'les regles de securite restent prioritaires',
  /r[eè]gles de s[eé]curit[eé].*prioritaires/.test(section)
);

// Pas de contradiction avec le protocole de collaboration existant
check(
  'le protocole ChatGPT/OpenCode reste present',
  agents.includes('## ChatGPT ↔ OpenCode : protocole de collaboration')
);
check(
  'le standard de preuve reste present',
  agents.includes('## Evidence standard')
);

// Cohérence : la date de décision du propriétaire est tracable
check(
  'décision du propriétaire datée (2026-12-03)',
  /2026-12-03/.test(section)
);


 // Les autorisations permanentes doivent rester bornées et cohérentes avec les gates historiques.
check(
  'autorisation propriétaire permanente datée et bornée reconnue par le contrat canonique',
  /standing owner authorization/i.test(contract) && /exact scope/i.test(contract) && /issue-specific hold/i.test(contract)
);
check(
  'Pages statiques couvertes seulement par autorisation permanente et gates SHA/rollback',
  /static Cloudflare Pages deployment is covered by the standing owner authorization/i.test(agents) && /exact-SHA release gates pass/i.test(agents) && /rollback is available/i.test(agents)
);
check(
  'Worker et infrastructure conservent une autorisation spécifique',
  /production Worker without specific explicit authorization/i.test(agents) && /Workers, DNS, D1\/R2/i.test(agents)
);
check(
  'les holds spécifiques à une issue restent prioritaires',
  /stricter issue-specific gate prevails/i.test(agents) && /issue-specific holds remain binding/i.test(agents)
);
check(
  'aucune interdiction générale contradictoire Worker/Pages ne subsiste',
  !/deploy Worker\/Pages without evidence.*explicit user authorization/i.test(agents)
);
check(
  'aucune interdiction générale contradictoire merge/deploy ne subsiste',
  !/merge sur branche par défaut ou déploiement de production sans autorisation explicite/i.test(agents)
);

console.log(failures === 0 ? '\nGOUVERNANCE AUTONOMIE : OK' : `\nGOUVERNANCE AUTONOMIE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);