#!/usr/bin/env node
/**
 * tests/first-sale-check.test.mjs - logique de verification de la premiere vente.
 *
 * Aucun acces reseau : checkSale() est alimente par des fixtures qui
 * reproduisent les lignes D1 d'une commande payee (commande, licence,
 * livraison, activation). Verifie aussi le CLI : code de sortie 0 sur une
 * chaine complete, 1 sur une chaine incomplete, 2 sur une fixture JSON invalide,
 * et le masquage des references sensibles.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DELIVERY_MARKERS, PRICE_GRID, checkSale, mask, parseFixture } from '../scripts/ops/first-sale-check.mjs';

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log('  ok   ' + name);
  else { failures += 1; console.log('  FAIL ' + name + (detail ? ' ' + detail : '')); }
}

const KEY = 'BOTW-AAAAA-BBBBB-CCCCC-DDDDD';
const full = {
  order: {
    id: 'ord_cs_test_123', provider: 'stripe', provider_id: 'cs_test_123', status: 'paid',
    amount: 900, currency: 'eur',
    metadata: JSON.stringify({ price_key: 'planner', currency: 'eur', amount: 900 }),
  },
  licenses: [{ id: 7, key: KEY, order_id: 'ord_cs_test_123', email: 'buyer@example.invalid', status: 'planner' }],
  deliveries: [{ status: 'sent', email: 'buyer@example.invalid', body: 'companion:' + KEY + '\nMerci', sent_at: 1765000000000 }],
  activations: [{ id: 3, license_id: 7, machine_id: 'machine-hash', activated_at: 1765000001000 }],
};

const step = (r, name) => r.steps.find((s) => s.step === name);

console.log('=== PREMIERE VENTE (fixtures) ===');
{
  const r = checkSale(full);
  check('chaine complete : ok', r.ok === true, JSON.stringify(r.steps));
  check('chaine complete : 5 etapes, aucune KO ni attente',
    r.steps.length === 5 && r.failures === 0 && r.warnings === 0, JSON.stringify({ n: r.steps.length, f: r.failures, w: r.warnings }));
  check('chaine complete : reference masquee', r.reference !== 'cs_test_123' && r.reference.includes('...'), String(r.reference));
  check('chaine complete : livraison marquee envoyee', step(r, 'livraison').status === 'OK');
}
{
  const r = checkSale({ ...full, licenses: [] });
  check('licence manquante : KO', r.ok === false && step(r, 'licence').status === 'KO', JSON.stringify(step(r, 'licence')));
  check('licence manquante : livraison non verifiable', step(r, 'livraison').status === 'ATTENTE');
}
{
  const r = checkSale({ ...full, deliveries: [{ status: 'pending', email: 'buyer@example.invalid', body: 'companion:' + KEY }] });
  check('livraison non envoyee : KO', r.ok === false && step(r, 'livraison').status === 'KO', JSON.stringify(step(r, 'livraison')));
  check('livraison non envoyee : statut observe', /status=pending/.test(step(r, 'livraison').observed), step(r, 'livraison').observed);
}
{
  const r = checkSale({ ...full, deliveries: [] });
  check('marqueur de livraison absent : KO', r.ok === false && /marqueur absent/.test(step(r, 'livraison').observed), step(r, 'livraison').observed);
}
{
  const r = checkSale({ ...full, activations: [] });
  check('activation absente : signalee', step(r, 'activation').status === 'ATTENTE', JSON.stringify(step(r, 'activation')));
  check('activation absente : non bloquante', r.ok === true && r.warnings === 1, JSON.stringify({ ok: r.ok, w: r.warnings }));
}
{
  const r = checkSale({
    ...full,
    order: { ...full.order, amount: 1000, currency: 'usd', metadata: JSON.stringify({ price_key: 'planner', currency: 'usd', amount: 1000 }) },
  });
  check('devise USD acceptee', r.ok === true && step(r, 'devise/montant').status === 'OK', JSON.stringify(step(r, 'devise/montant')));
  check('devise USD : montant non compare a la grille EUR',
    step(r, 'devise/montant').observed.includes('USD') && step(r, 'devise/montant').observed.includes('non comparable'),
    step(r, 'devise/montant').observed);
}
{
  const r = checkSale({
    ...full,
    order: { ...full.order, amount: 800, metadata: JSON.stringify({ price_key: 'planner', currency: 'eur', amount: 800 }) },
  });
  check('montant EUR hors grille : KO', r.ok === false && step(r, 'devise/montant').status === 'KO', JSON.stringify(step(r, 'devise/montant')));
}
{
  const r = checkSale({
    ...full,
    order: { ...full.order, metadata: JSON.stringify({ price_key: 'planner', currency: 'eur', amount: 2900 }) },
  });
  check('montant incoherent avec les metadonnees : KO', r.ok === false && /metadata.amount/.test(step(r, 'devise/montant').observed),
    step(r, 'devise/montant').observed);
}
{
  const r = checkSale({ orders: [] });
  check('aucune commande : KO', r.ok === false && step(r, 'commande').status === 'KO', JSON.stringify(step(r, 'commande')));
}
{
  let thrown = null;
  try { parseFixture('{pas du json'); } catch (e) { thrown = e; }
  check('JSON invalide : erreur explicite', thrown !== null && /fixture JSON invalide/.test(thrown.message), thrown && thrown.message);
  let arrayThrown = null;
  try { parseFixture('[1,2]'); } catch (e) { arrayThrown = e; }
  check('JSON valide mais pas un objet : refuse', arrayThrown !== null && /objet JSON attendu/.test(arrayThrown.message), arrayThrown && arrayThrown.message);
  check('JSON valide : objet accepte', parseFixture('{"orders":[]}').orders.length === 0);
}
{
  const hiddenKey = mask(KEY);
  check('cle masquee', hiddenKey !== KEY && hiddenKey.startsWith('BOTW-A') && hiddenKey.endsWith('DDDD'), hiddenKey);
  const hiddenMail = mask('buyer@example.invalid');
  check('e-mail masque', !hiddenMail.includes('buyer') && hiddenMail.includes('***@'), hiddenMail);
  check('grille serveur figee (planner 900, studio 2900)',
    PRICE_GRID.planner === 900 && PRICE_GRID.studio === 2900, JSON.stringify(PRICE_GRID));
  check('marqueurs de livraison documentes', DELIVERY_MARKERS.includes('companion:') && DELIVERY_MARKERS.includes('automation-withheld:'));
}

/* CLI reel : codes de sortie et message d'erreur, sans reseau. */
{
  const here = path.dirname(fileURLToPath(import.meta.url));
  const script = path.resolve(here, '../scripts/ops/first-sale-check.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'first-sale-check-'));
  try {
    const good = path.join(dir, 'good.json');
    fs.writeFileSync(good, JSON.stringify(full));
    const runOk = spawnSync(process.execPath, [script, '--fixture', good], { encoding: 'utf8' });
    check('CLI chaine complete : code 0', runOk.status === 0, `(status=${runOk.status}) ${runOk.stderr}`);
    check('CLI chaine complete : resume affiche', /CHAINE COMPLETE/.test(runOk.stdout), runOk.stdout);

    const broken = path.join(dir, 'broken.json');
    fs.writeFileSync(broken, JSON.stringify({ ...full, licenses: [] }));
    const runKo = spawnSync(process.execPath, [script, '--fixture', broken], { encoding: 'utf8' });
    check('CLI chaine incomplete : code 1', runKo.status === 1, `(status=${runKo.status})`);

    const invalid = path.join(dir, 'invalid.json');
    fs.writeFileSync(invalid, '{pas du json');
    const runBad = spawnSync(process.execPath, [script, '--fixture', invalid], { encoding: 'utf8' });
    check('CLI JSON invalide : code 2', runBad.status === 2, `(status=${runBad.status})`);
    check('CLI JSON invalide : message clair sans pile d execution',
      /fixture JSON invalide/.test(runBad.stderr) && !/\n\s+at /.test(runBad.stderr), runBad.stderr);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

console.log('');
console.log(failures === 0 ? 'PREMIERE VENTE : OK' : 'PREMIERE VENTE : ' + failures + ' ECHEC(S)');
process.exit(failures === 0 ? 0 : 1);
