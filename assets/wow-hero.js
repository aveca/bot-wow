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
  const meter = document.querySelector('.wow-meter');

  if (!valueEl || !noteEl || spots.length === 0) return;

  // Valeurs simulées par spot (en € de marge estimée par route)
  const SPOT_VALUES = [0, 4, 9, 12];
  const SPOT_NOTES = [
    'Add spots to see your route and margin.',
    'Route forming between your spots.',
    'Margin grows as the route is optimised.',
    'Route complete — you fish yourself.'
  ];
  const FINAL = SPOT_VALUES[SPOT_VALUES.length - 1];

  let currentValue = 0;
  let rafId = null;
  let introTimer = null;
  const reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');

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

  // Valeur finale sans animation (prefers-reduced-motion)
  function setFinal() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (introTimer) { clearTimeout(introTimer); introTimer = null; }
    currentValue = FINAL;
    valueEl.textContent = formatEur(FINAL);
  }

  // Animation d'entrée : compteur de 0 à la valeur finale.
  // Délai de 600 ms pour laisser le hero se révéler avant que le compteur
  // n'anime. Déclenchée quand le compteur est visible (pas de minuterie à
  // l'aveugle : un onglet en arrière-plan ne fait pas « sauter » la valeur).
  function scheduleIntro() {
    if (introTimer) return;
    introTimer = setTimeout(function () {
      animateValue(0, FINAL, 1800);
    }, 600);
  }

  if (reduceMQ.matches) {
    setFinal();
  } else {
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(function (entries) {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          scheduleIntro();
        }
      }, { threshold: 0.2 });
      io.observe(meter || document.querySelector('.wow-hero'));
    } else {
      scheduleIntro();
    }
    // La préférence peut changer en cours de session : on fige alors la
    // valeur finale et on annule l'animation en cours.
    if (typeof reduceMQ.addEventListener === 'function') {
      reduceMQ.addEventListener('change', function (ev) {
        if (ev.matches) setFinal();
      });
    }
  }

  // Clic (ou clavier) sur un spot : met à jour la marge et la note
  function selectSpot(i) {
    if (reduceMQ.matches) {
      currentValue = SPOT_VALUES[i];
      valueEl.textContent = formatEur(SPOT_VALUES[i]);
    } else {
      animateValue(currentValue, SPOT_VALUES[i], 900);
    }
    noteEl.textContent = SPOT_NOTES[i] || SPOT_NOTES[SPOT_NOTES.length - 1];

    // Surbrillance du spot sélectionné (bouton bascule accessible)
    spots.forEach((s, j) => {
      s.classList.toggle('active', j === i);
      s.setAttribute('aria-pressed', j === i ? 'true' : 'false');
    });
  }

  spots.forEach((spot, i) => {
    spot.setAttribute('aria-pressed', 'false');
    spot.addEventListener('click', () => selectSpot(i));
    spot.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Spacebar') {
        ev.preventDefault();
        selectSpot(i);
      }
    });
  });

  if (reduceMQ.matches) {
    noteEl.textContent = SPOT_NOTES[SPOT_NOTES.length - 1];
    spots.forEach((s) => (s.style.opacity = '1'));
    if (pathLive) pathLive.style.opacity = '1';
  }

  // Révélation au scroll des sections [data-wow-reveal].
  // Même rythme que le système principal (app.js + motion.css) : un seul
  // système, une seule cadence. --wow-reveal-i porte le décalage progressif,
  // et un filet de sécurité de 3 s garantit qu'aucune section ne reste
  // invisible si l'observer ne se déclenche pas.
  (function initReveal() {
    document.documentElement.classList.add('js');
    var targets = Array.prototype.slice.call(document.querySelectorAll('[data-wow-reveal]'));
    if (!targets.length) return;

    var perParent = new Map();
    targets.forEach(function (el) {
      var p = el.parentElement;
      var i = perParent.get(p) || 0;
      perParent.set(p, i + 1);
      el.style.setProperty('--wow-reveal-i', String(Math.min(i, 3)));
    });

    function revealAll() {
      targets.forEach(function (el) { el.classList.add('wow-in'); });
    }

    if (!('IntersectionObserver' in window)) {
      revealAll();
      return;
    }
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('wow-in');
        observer.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
    targets.forEach(function (el) { observer.observe(el); });

    // Filet de sécurité : le contenu ne doit JAMAIS rester invisible.
    setTimeout(function () {
      targets.forEach(function (el) {
        if (!el.classList.contains('wow-in')) el.classList.add('wow-in');
      });
    }, 3000);
  })();
})();