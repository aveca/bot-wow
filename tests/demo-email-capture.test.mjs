#!/usr/bin/env node
/**
 * demo-email-capture.test.mjs — garde-fou du formulaire de capture e-mail opt-in
 * des pages demo EN/FR.
 *
 * Contexte : la route POST /api/subscribe existe dans worker/index.js et est
 * deployee (sonde live 2026-12-14 : 400 invalid_email sans ecriture D1). Les
 * pages demo n'avaient aucun moyen de capturer une adresse.
 *
 * Ce test verrouille les regles de la mission :
 *   - consentement explicite OBLIGATOIRE, phrase exacte, aucune promesse de
 *     frequence ;
 *   - lien vers la politique de confidentialite de la langue de la page ;
 *   - honeypot anti-spam present mais jamais focusable ;
 *   - messages de succes/erreur honnetes ;
 *   - aucun nouvel evenement analytique (cta_click existant seulement) ;
 *   - place juste avant le bloc CTA de fin.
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

console.log('=== CAPTURE E-MAIL OPT-IN (DEMO EN/FR) ===');

// La route serveur doit exister avant de brancher un formulaire client.
const worker = read('worker/index.js');
check('Worker : route POST /api/subscribe branchee',
  /path === "\/api\/subscribe" && method === "POST"/.test(worker));
check('Worker : handler handleSubscribe defini', /async function handleSubscribe\(/.test(worker));
check('Worker : la table de stockage est botwow_emails',
  /INSERT INTO botwow_emails/.test(worker) && /FROM botwow_emails WHERE email/.test(worker));
check('Migration production de botwow_emails presente',
  fs.existsSync(path.join(REPO, 'migrations', 'production', '0001_botwow_emails.sql')));

const pages = [
  {
    file: 'demo.html',
    lang: 'en',
    privacy: 'href="./legal/privacy.html"',
    consent: 'Receive BOT-WOW updates and new guides by email. Unsubscribe at any time.',
    okMessage: 'Thank you! Your email address has been registered.',
    failMessage: 'Subscription failed (%1)'
  },
  {
    file: 'fr/demo.html',
    lang: 'fr',
    privacy: 'href="../legal/fr/privacy.html"',
    consent: 'Recevoir les mises à jour BOT-WOW et les nouveaux guides par e-mail. Désinscription à tout moment.',
    okMessage: 'Merci ! Votre adresse e-mail a bien été enregistrée.',
    failMessage: "L'inscription a échoué (%1)"
  }
];

for (const page of pages) {
  const html = read(page.file);

  check(`${page.file} : un seul formulaire de capture`,
    (html.match(/id="captureForm"/g) || []).length === 1);
  check(`${page.file} : champ e-mail de type email`,
    /<input id="capture-email"[^>]*type="email"/.test(html));
  check(`${page.file} : case de consentement obligatoire`,
    /<input id="capture-consent"[^>]*type="checkbox"[^>]*required/.test(html));
  check(`${page.file} : phrase de consentement exacte`, html.includes(page.consent));
  check(`${page.file} : lien confidentialite de la langue`, html.includes(page.privacy));
  check(`${page.file} : honeypot present, non focusable`,
    /id="capture-website"[^>]*tabindex="-1"/.test(html) && /class="capture-hp"/.test(html));
  check(`${page.file} : message de succes honnete`, html.includes(page.okMessage));
  check(`${page.file} : message d'echec honnete`, html.includes(page.failMessage));
  check(`${page.file} : envoi vers la route existante /api/subscribe`,
    /fetch\(base \+ '\/api\/subscribe'/.test(html));
  check(`${page.file} : consentement marketing transmis explicitement`,
    /consent_marketing: true/.test(html) && /consent_transactional: false/.test(html));
  check(`${page.file} : source demo identifiee`, /source: 'demo'/.test(html));
  check(`${page.file} : aucun nouvel evenement analytique`,
    !/botwowTrack\(/.test(html) && /data-track="cta_click"/.test(html));
  check(`${page.file} : aucun ancien formulaire data-waitlist`,
    !/data-waitlist/.test(html));

  const formAt = html.indexOf('id="captureForm"');
  const finalCtaAt = html.indexOf('id="demo-close-title"');
  check(`${page.file} : place juste avant le bloc CTA de fin`,
    formAt !== -1 && finalCtaAt !== -1 && formAt < finalCtaAt);
}

console.log(failures === 0 ? '\nCAPTURE E-MAIL DEMO : OK' : `\nCAPTURE E-MAIL DEMO : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
