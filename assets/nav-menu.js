/* ============================================================ nav-menu.js
   BASCULE DU MENU DE NAVIGATION MOBILE.

   Pourquoi ce fichier est separe : `assets/app.js` n'est charge que sur 28
   des 111 pages du depot (les pages d'accueil, d'achat et produits), alors
   que `.nav-links` est present sur 62 pages, y compris la FAQ, les modules
   et les pages legales. Le menu doit donc vivre dans un module universel,
   charge partout, et ne dependre d'aucun autre script.

   Ce que le script NE fait pas : il ne cree aucun lien, n'en retire aucun,
   ne change aucune destination. Il lit les liens deja presents dans
   `.nav-links` et leur ajoute seulement un panneau ouvrable. Le HTML reste
   la source de verite : sans JavaScript, la page retrouve son comportement
   d'avant (barre repliee sous 900 px), elle n'est pas cassee.
   ========================================================================= */
(function () {
  'use strict';

  /* Libelle du bouton, dans la langue de la page (`<html lang="..">`).
     Un "Menu" anglais sur les sept autres locales aurait ete un mensonge
     d'affichage, pas un detail. */
  var LABELS = {
    en: 'Menu', fr: 'Menu', de: 'Menu', es: 'Menu',
    it: 'Menu', pt: 'Menu', pl: 'Menu', ru: 'Menu'
  };

  function label() {
    var lang = (document.documentElement.getAttribute('lang') || 'en').slice(0, 2).toLowerCase();
    return LABELS[lang] || LABELS.en;
  }

  function ready(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn, { once: true });
    } else {
      fn();
    }
  }

  ready(function () {
    var links = document.querySelector('.nav-links');
    if (!links) return;

    /* `aria-controls` doit pointer sur un id reel : on en cree un seul si
       la page n'en porte pas (les 62 pages n'en ont aucun aujourd'hui). */
    if (!links.id) links.id = 'nav-links';

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nav-toggle';
    btn.setAttribute('aria-controls', links.id);
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', label());
    btn.innerHTML =
      '<span class="bars" aria-hidden="true"><i></i><i></i><i></i></span>';

    /* Insere juste avant la barre de liens : au-dessus de 900 px le bouton
       est en `display:none`, la mise en page desktop est donc inchangee. */
    links.parentNode.insertBefore(btn, links);

    function isOpen() {
      return links.classList.contains('is-open');
    }

    function setOpen(open) {
      links.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    btn.addEventListener('click', function (event) {
      event.stopPropagation();
      setOpen(!isOpen());
    });

    /* Un clic sur une destination referme le panneau (ancre interne ou
       navigation) : sinon le menu resterait ouvert par-dessus la cible. */
    links.addEventListener('click', function (event) {
      if (event.target.closest('a')) setOpen(false);
    });

    /* Clic a l'exterieur : fermeture, comme tout menu depliant. */
    document.addEventListener('click', function (event) {
      if (!isOpen()) return;
      if (links.contains(event.target) || btn.contains(event.target)) return;
      setOpen(false);
    });

    /* Echap ferme et rend le focus au bouton : le clavier garde la main. */
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && isOpen()) {
        setOpen(false);
        btn.focus();
      }
    });

    /* Au retour au desktop (rotation, fenetre redimensionnee), un panneau
       ouvert n'a plus de sens : la barre est de nouveau depliee. */
    var wide = window.matchMedia('(min-width: 901px)');
    function onWide() {
      if (wide.matches && isOpen()) setOpen(false);
    }
    if (wide.addEventListener) wide.addEventListener('change', onWide);
    else if (wide.addListener) wide.addListener(onWide);
  });
})();