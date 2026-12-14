import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(here, '../fr/features.html'), 'utf8')
  .replace(String.fromCharCode(0xFEFF), '');

const includes = (value, message) => assert.ok(html.includes(value), message);

includes('<html lang="fr">', 'la page doit rester déclarée en français');
includes('<title>Fonctionnalités BOT-WOW — itinéraires et marge</title>', 'title localisé et orienté fonctionnalités');
includes('Planifiez vos spots de pêche, ordonnez un itinéraire et calculez une marge avec vos propres prix.', 'description utile et localisée');
includes('Démo sur données simulées, sans connexion ni automatisation du jeu.', 'description honnête sur la démo et le périmètre');
includes('<link rel="canonical" href="https://bot-wow.com/fr/features.html">', 'canonical FR conservé');
includes('<link rel="alternate" hreflang="en" href="https://bot-wow.com/features.html">', 'alternate EN conservé');
includes('<meta property="og:title"', 'Open Graph title présent');
includes('<meta property="og:description"', 'Open Graph description présente');
assert.equal(html.split('<h1').length - 1, 1, 'un seul H1');
includes('données simulées', 'la démo est explicitement décrite comme simulée');
includes('ne se connecte pas au jeu', 'absence de connexion au jeu explicitée');
includes('ne récupère pas de prix de marché', 'source des prix explicitée');
includes('jusqu’à 40 spots', 'capacité Studio cohérente avec la fiche produit');
includes('href="./demo.html"', 'lien vers la démo conservé');
includes('href="./buy.html"', 'lien vers les offres conservé');
includes('Planner 9,00 € et Studio 29,00 € en paiement unique', 'prix existants inchangés');

for (const staleClaim of [
  'L’assistant, lui, lit la fenêtre du jeu.',
  'Il parcourt la ronde',
  'Retour après une mort',
  'Odométrie sur la minicarte',
  'Testé en conditions réelles',
  'une licence à vie',
  'Assistant de pêche 1.2.0'
]) {
  assert.equal(html.includes(staleClaim), false, 'ancienne promesse ou description legacy absente : ' + staleClaim);
}

// Les six autres locales ont longtemps gardé la copie de l'ancien produit
// d'automatisation (lecture de la fenêtre de jeu, navigation automatique,
// récupération après mort) alors que le registre assets/modules.json déclare
// navigate/recovery en développement. La migration FR (d33c3ffb) et EN (#200)
// ne les couvrait pas : ce garde-fou est multi-locale.
const LOCALE_LEGACY_GUARDS = {
  'de/features.html': {
    disclaimer: 'liest das Spielfenster nicht',
    legacy: ['Unter realen Bedingungen getestet', 'Der Assistent selbst liest das Spielfenster', 'Geht die Runde', 'Minimap-Odometrie', 'Zurück nach einem Tod'],
  },
  'es/features.html': {
    disclaimer: 'No lee la ventana del juego',
    legacy: ['Probado en condiciones reales', 'El asistente lee la ventana del juego', 'Recorre la ronda', 'Odómetro del minimapa', 'Vuelta tras una muerte'],
  },
  'it/features.html': {
    disclaimer: 'Non legge la finestra di gioco',
    legacy: ['Provato in condizioni reali', 'assistente legge la finestra di gioco', 'Percorre il giro', 'Odometro della minimappa', 'Ritorno dopo una morte'],
  },
  'pl/features.html': {
    disclaimer: 'Nie czyta okna gry',
    legacy: ['Sprawdzone w realnych warunkach', 'asystent czyta okno gry', 'Idzie rundę', 'Odometr minimapy', 'Powrót po śmierci'],
  },
  'pt-br/features.html': {
    disclaimer: 'não lê a janela do jogo',
    legacy: ['Testado em condições reais', 'assistente lê a janela do jogo', 'Percorre a rodada', 'Odômetro do minimapa', 'Volta após uma morte'],
  },
  'ru/features.html': {
    disclaimer: 'не читает окно игры',
    legacy: ['Проверено в реальных условиях', 'помощник читает окно игры', 'Проходит круг', 'Одометр миникарты', 'Возврат после смерти'],
  },
};

for (const [file, guard] of Object.entries(LOCALE_LEGACY_GUARDS)) {
  const page = readFileSync(path.join(here, '..', file), 'utf8').replace(String.fromCharCode(0xFEFF), '');
  for (const claim of guard.legacy) {
    assert.equal(page.includes(claim), false, `${file} : ancienne promesse d'automatisation absente : ${claim}`);
  }
  assert.ok(page.includes(guard.disclaimer), `${file} : la démo est décrite comme ne lisant pas la fenêtre de jeu`);
}

console.log('FEATURES POSITIONING: PASS — metadata, canonical, hreflang, one H1, factual feature scope, CTA and multi-locale legacy-claim regression checks.');
