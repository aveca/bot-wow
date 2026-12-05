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
     d'affichage, pas un detail : un lecteur d'ecran en allemand prononce
     "Menu" a l'anglaise, et l'utilisateur ne comprend pas le nom du bouton.
     Orthographe locale usuelle (libelle d'interface, pas une traduction
     marketing) : tréma en allemand et en espagnol, cyrillique en russe ;
     l'italien, le portugais, le polonais et le francais ecrivent deja
     "Menu", ces entrees restent donc inchangees. */
  var LABELS = {
    en: 'Menu', fr: 'Menu', de: 'Menü', es: 'Menú',
    it: 'Menu', pt: 'Menu', pl: 'Menu', ru: 'Меню'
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
      if (open) fitPanel();
      else links.style.removeProperty('max-height');
    }

    /* La barre qui porte le panneau n'a pas une hauteur fixe : a 320 px son
       contenu s'enroule (mesure : 175 px au lieu de 96) et la barre
       informative s'enroule aussi selon la langue (115 px en espagnol). Le
       `max-height: calc(100vh - 96px)` de la feuille supposait 96 px : le
       panneau depassait alors le viewport par le bas (mesure : bas du
       panneau a 597 px, puis 658 px en espagnol, sur un ecran de 568 px).
       On mesure donc la place reellement disponible sous le panneau et on
       la borne ; le defilement interne du panneau reste la pour les locales
       les plus longues. Aucun lien n'est masque : il est defilable. */
    function fitPanel() {
      if (!isOpen()) return;
      var top = links.getBoundingClientRect().top;
      var room = window.innerHeight - top - 12;
      links.style.setProperty('max-height', Math.max(140, Math.round(room)) + 'px');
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

    /* La barre est `sticky` : au defilement elle remonte, la place disponible
       sous le panneau augmente. On recalcule (rien n'est fait si le panneau
       est ferme ; le listener est passif, le geste n'est pas intercepte). */
    window.addEventListener('resize', fitPanel);
    window.addEventListener('scroll', fitPanel, { passive: true });
  });
})();