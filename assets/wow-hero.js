/* ==========================================================================
   BOT-WOW — wow-hero.js (Aha moment · mode Persuade)
   --------------------------------------------------------------------------
   Anime le compteur de marge du hero et rend la carte de route interactive.
   Aucune donnée réelle, aucune connexion au jeu : tout est simulé.
   Les prix (9,00 € / 29,00 €) ne sont pas modifiés.
   ========================================================================== */

(function () {
  const valueEl = document.querySelector('.wow-meter-value');
  const noteEl = document.querySelector('.wow-meter-note');
  const spots = document.querySelectorAll('.wow-route-spot');
  const pathLive = document.querySelector('.wow-route-path--live');

  if (!valueEl || !noteEl || spots.length === 0) return;

  // Valeurs simulées par spot (en € de marge estimée par route)
  const SPOT_VALUES = [0, 4, 9, 12];
  const SPOT_NOTES = [
    'Add spots to see your route and margin.',
    'Route forming between your spots.',
    'Margin grows as the route is optimised.',
    'Route complete — you fish yourself.'
  ];

  let currentValue = 0;
  let targetValue = 0;
  let rafId = null;

  function formatEur(n) {
    return n.toFixed(2).replace('.', ',') + ' €';
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function animateValue(from, to, duration) {
    const start = performance.now();
    function frame(now) {
      const elapsed = now - start;
      const p = Math.min(elapsed / duration, 1);
      const e = easeOutCubic(p);
      currentValue = from + (to - from) * e;
      valueEl.textContent = formatEur(currentValue);
      if (p < 1) {
        rafId = requestAnimationFrame(frame);
      } else {
        currentValue = to;
        valueEl.textContent = formatEur(to);
        rafId = null;
      }
    }
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(frame);
  }

  // Animation d'entrée : compteur de 0 à la valeur finale
  animateValue(0, SPOT_VALUES[SPOT_VALUES.length - 1], 1800);

  // Clic sur un spot : met à jour la marge et la note
  spots.forEach((spot, i) => {
    spot.addEventListener('click', () => {
      targetValue = SPOT_VALUES[i];
      animateValue(currentValue, targetValue, 900);
      noteEl.textContent = SPOT_NOTES[i] || SPOT_NOTES[SPOT_NOTES.length - 1];

      // Surbrillance du spot cliqué
      spots.forEach((s, j) => {
        s.classList.toggle('active', j === i);
        s.setAttribute('aria-selected', j === i ? 'true' : 'false');
      });
    });
  });

  // Réduire le mouvement si demandé
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    valueEl.textContent = formatEur(SPOT_VALUES[SPOT_VALUES.length - 1]);
    noteEl.textContent = SPOT_NOTES[SPOT_NOTES.length - 1];
    spots.forEach((s) => (s.style.opacity = '1'));
    if (pathLive) pathLive.style.opacity = '1';
  }
})();
