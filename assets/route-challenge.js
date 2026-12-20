/**
 * route-challenge.js — défi de route partageable de la démo BOT-WOW.
 *
 * Score de marge SIMULÉ, formule affichée sur la page :
 *   score = 100 × (prises attendues / bancs) × (temps de pêche /
 *           (temps de pêche + temps de trajet))
 * Il récompense une ronde qui rapporte (taux de prise attendu) sans
 * brûler la session en trajets. Toutes les entrées viennent des
 * métriques déjà calculées par la démo sur données simulées
 * (#m-spots, #m-travel, #m-fish, #m-exp) : aucun prix réel, aucune
 * donnée de jeu, aucune connexion au client. Information seulement.
 *
 * Partage : texte + lien UTM (utm_source=share) via l'API Web Share
 * quand elle existe, sinon presse-papiers. Aucun envoi serveur.
 */

export function computeScore({ spots, travelSec, fishSec, expected }) {
  const s = Number(spots);
  const travel = Number(travelSec);
  const fish = Number(fishSec);
  const exp = Number(expected);
  if (![s, travel, fish, exp].every(Number.isFinite)) return null;
  if (s <= 0 || fish <= 0 || travel < 0 || exp < 0) return null;
  const catchRate = Math.min(exp / s, 1);
  const fishingShare = fish / (fish + travel);
  return Math.max(0, Math.min(100, Math.round(100 * catchRate * fishingShare)));
}

export function shareUrl(lang) {
  const base = lang === 'fr' ? 'https://bot-wow.com/fr/demo' : 'https://bot-wow.com/demo';
  return `${base}?utm_source=share&utm_medium=demo_challenge&utm_campaign=route_score`;
}

export function buildShareText({ score, spots, expected, lang }) {
  const url = shareUrl(lang);
  if (lang === 'fr') {
    return `Mon score de marge simulé BOT-WOW : ${score}/100 (${spots} bancs, ${expected} prises attendues, données simulées). Tu peux faire mieux ? ${url}`;
  }
  return `My BOT-WOW simulated margin score: ${score}/100 (${spots} spots, ${expected} expected catches, simulated data). Can you beat it? ${url}`;
}

function parseMetric(id) {
  const el = document.getElementById(id);
  if (!el) return NaN;
  return Number.parseFloat(String(el.textContent).replace(',', '.').replace(/[^0-9.]/g, ''));
}

function init() {
  const scoreEl = document.getElementById('challengeScore');
  const bestEl = document.getElementById('challengeBest');
  const meterEl = document.getElementById('challengeMeterFill');
  const shareBtn = document.getElementById('challengeShare');
  const statusEl = document.getElementById('challengeShareStatus');
  if (!scoreEl || !shareBtn) return;

  const lang = (document.documentElement.lang || 'en').toLowerCase() === 'fr' ? 'fr' : 'en';
  const T = lang === 'fr'
    ? { best: 'Ton meilleur score (ce navigateur) : ', copied: 'Résultat copié — colle-le où tu veux.', shared: 'Merci !', failed: 'Partage impossible ici : copie le score à la main.' }
    : { best: 'Your best score (this browser): ', copied: 'Result copied — paste it anywhere.', shared: 'Thanks!', failed: 'Sharing is not available here: copy the score manually.' };

  const BEST_KEY = 'botwow_demo_best_score_v1';
  let current = null;

  function renderBest() {
    if (!bestEl) return;
    let best = null;
    try { best = Number(localStorage.getItem(BEST_KEY)); } catch { best = null; }
    bestEl.textContent = Number.isFinite(best) && best > 0 ? `${T.best}${best}/100` : '';
  }

  function update() {
    const spots = parseMetric('m-spots');
    const expected = parseMetric('m-exp');
    const score = computeScore({
      spots,
      travelSec: parseMetric('m-travel'),
      fishSec: parseMetric('m-fish'),
      expected,
    });
    if (score === null) return;
    current = { score, spots, expected };
    scoreEl.textContent = `${score}/100`;
    if (meterEl) meterEl.style.width = `${score}%`;
    try {
      const best = Number(localStorage.getItem(BEST_KEY)) || 0;
      if (score > best) localStorage.setItem(BEST_KEY, String(score));
    } catch { /* stockage indisponible : le défi reste jouable */ }
    renderBest();
  }

  const metrics = document.querySelector('.metrics tbody');
  if (metrics && 'MutationObserver' in window) {
    new MutationObserver(update).observe(metrics, { childList: true, subtree: true, characterData: true });
  }
  update();

  shareBtn.addEventListener('click', async () => {
    if (!current) update();
    if (!current) return;
    const text = buildShareText({ ...current, lang });
    try {
      if (navigator.share) {
        await navigator.share({ text, url: shareUrl(lang) });
        if (statusEl) statusEl.textContent = T.shared;
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        if (statusEl) statusEl.textContent = T.copied;
      } else if (statusEl) {
        statusEl.textContent = T.failed;
      }
    } catch {
      /* partage annulé par l'utilisateur : rien à signaler */
    }
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}
