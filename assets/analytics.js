/**
 * analytics.js — collecte de parcours first-party.
 *
 * Les evenements sont envoyes au meme domaine que le site (/api/track,
 * Cloudflare Pages Function) et persistes dans D1. Aucun service tiers,
 * aucun identifiant publicitaire, aucune dependance.
 *
 * SCHEMA (version 1)
 *   { v: 1, event: nom, page: chemin, lang: 'en'|'fr', props: {...} }
 *
 * EVENEMENTS
 *   page_view      { step }                       affichage de page
 *   offer_view     { step }                       affichage de l'offre/prix
 *   demo_open      { step }                       ouverture de la demonstration
 *   cta_click      { cta, step }                  clic sur un CTA
 *   planner_mode   { mode }                       mode du planificateur
 *   ownership_view { years }                      horizon du cout de possession
 *   checkout_start { step }                       depart du checkout (soumission formulaire)
 *   checkout_requested { step }                   clic sur un CTA d'achat
 *   checkout_error { step }                       echec du checkout
 *   checkout_abandoned { step }                   abandon d'entonnoir : depart de page
 *                                                 apres checkout_requested/checkout_start
 *                                                 sans finalisation
 *   journey_view   { cta, step }                  changement de section
 *
 * Evenements cote serveur (emis par le Worker de paiement, jamais par le
 * navigateur, jamais acceptes par /api/track) :
 *   checkout_created   session de paiement creee
 *   checkout_failed    echec de creation de session
 *   payment_confirmed  paiement confirme par le webhook
 *   delivery_sent      livraison envoyee au client
 *   delivery_failed    echec de livraison
 *
 * Une conversion reelle requiert la sequence complete :
 * checkout_requested -> checkout_created -> payment_confirmed -> delivery_sent.
 * Un clic sur un CTA d'achat (checkout_requested) n'est pas une vente.
 *
 * REGLES
 *   - aucune donnee personnelle : ni email, ni nom, ni identifiant de
 *     commande, ni texte libre ;
 *   - un identifiant de parcours anonyme (journey_id) relie les evenements
 *     d'une meme session sans exposer de donnee personnelle ;
 *   - Do Not Track respecte : rien n est envoye ;
 *   - l'interface n'est jamais bloquee par la collecte : les echecs sont
 *     silencieux et sans nouvelle tentative ;
 *   - tampon memoire borne (20 evenements) et vide a l'envoi.
 *
 * Ecart connus (non bouches dans cette version) :
 *   - checkout_requested (lien Stripe direct sur buy.html) n'a pas de
 *     checkout_created cote serveur car Stripe cree la session en externe,
 *     pas via /api/checkout.
 *   - checkout_abandoned est accepte par /api/track via EVENT_SPEC
 *     (telemetry-worker/index.js), mais seulement une fois le Worker
 *     de telemetry deploye : le deploiement reste soumis a autorisation,
 *     donc en production l'evenement reste rejete jusqu'au deploiement.
 */
(function () {
  var SCHEMA = 1;
  /* Point de collecte : MEME ORIGINE par defaut (first-party, aucun
     identifiant publicitaire tiers). Surchargeable par
     window.BOTWOW_TRACK_ENDPOINT pour un test ou un environnement
     different — jamais un secret : c'est une URL publique. */
  var ENDPOINT = (typeof window !== 'undefined' && window.BOTWOW_TRACK_ENDPOINT) || '/api/track';
  var MAX_BUFFER = 20;

  var buffer = [];
  var enabled = true;

  try {
    if (navigator.doNotTrack === '1' || window.doNotTrack === '1') enabled = false;
  } catch (e) { /* API absente : on continue */ }

  /* Identifiant de parcours anonyme : genere une fois par session,
     stocke en sessionStorage. Ne contient aucune donnee personnelle. */
  function journeyId() {
    var key = 'botwow_journey_id';
    var stored = sessionStorage.getItem(key);
    if (stored) return stored;
    var id = 'j_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    try { sessionStorage.setItem(key, id); } catch (e) { /* stockage indisponible */ }
    return id;
  }

  var JID = journeyId();

  /* Relie le parcours navigateur au webhook Stripe : le Payment Link accepte
     le parametre documente client_reference_id. Aucune donnee personnelle :
     c'est l'identifiant anonyme de session deja envoye avec chaque evenement. */
  function bridgeJourney(el) {
    try {
      var raw = el.getAttribute && el.getAttribute('href');
      if (!raw || raw.indexOf('https://buy.stripe.com/') !== 0) return;
      var u = new URL(raw);
      u.searchParams.set('client_reference_id', JID);
      if (typeof el.setAttribute === 'function') el.setAttribute('href', u.toString());
      else el.href = u.toString();
    } catch (e) { /* URL indisponible : ne jamais bloquer le clic */ }
  }

  /* Dernier evenement piste de la session : utilise pour detecter
     l'abandon d'entonnoir (depart de page apres checkout sans
     finalisation). Aucune donnee personnelle : seul le type
     d'evenement et l'etape (cta-id ou section id). */
  var LAST_EVENT = null;
  var LAST_STEP = '';

  /* Provenance du trafic, normalisee en courte liste fermee :
     google, yt, reddit, discord, forum, direct, other.
     Aucune URL complete, aucun parametre, aucune donnee personnelle :
     on ne lit que le referrer (hôte) et un utm_source reconnu. */
  var SOURCE_MAP = {
    'google': 'google', 'googlesyndication': 'google',
    'youtube': 'yt', 'yt': 'yt', 'youtu.be': 'yt',
    'reddit': 'reddit', 'redd.it': 'reddit',
    'discord': 'discord', 'discordapp': 'discord', 'discord.gg': 'discord',
    'forum': 'forum', 'forums': 'forum'
  };
  function source() {
    try {
      var q = location.search || '';
      var m = /[?&]utm_source=([a-z0-9._-]{1,30})/i.exec(q);
      // Un UTM present a priorite : une valeur inconnue devient "other",
      // elle ne doit pas etre remplacee a tort par "direct" ou un referrer.
      if (m) {
        var raw = m[1].toLowerCase();
        return SOURCE_MAP[raw] || 'other';
      }
      var ref = document.referrer || '';
      if (!ref) return 'direct';
      var host = ref.replace(/^https?:\/\//, '').split('/')[0].toLowerCase();
      if (host.indexOf(location.hostname) >= 0) return 'direct';
      host = host.replace(/^www\./, '');
      if (SOURCE_MAP[host]) return SOURCE_MAP[host];
      if (/(^|\.)google\.[a-z.]+$/.test(host)) return 'google';
      if (/(^|\.)t\.co$|(^|\.)twitter\.com$|(^|\.)x\.com$/.test(host)) return 'other';
      return 'other';
    } catch (e) { return 'other'; }
  }
  var SRC = source();

  function lang() {
    var l = (document.documentElement.lang || 'en').toLowerCase();
    return l.indexOf('fr') === 0 ? 'fr' : 'en';
  }

  function page() {
    var p = location.pathname || '/';
    if (p.length > 64) p = p.slice(0, 64);
    return p;
  }

  /* Un evenement de test est demande explicitement (?telemetry_test=ref). */
  function testRef() {
    try {
      var m = /[?&]telemetry_test=([a-z0-9_-]{1,40})/.exec(location.search);
      return m ? m[1] : null;
    } catch (e) { return null; }
  }

  var test = testRef();

  function build(event, props) {
    // On complete l'objet de proprietes AVANT de le placer dans le payload :
    // réaffecter la variable après coup ne modifierait pas payload.props.
    var p = (props && typeof props === 'object') ? props : {};
    p.journey_id = JID;
    p.source = SRC;
    var payload = {
      v: SCHEMA,
      event: event,
      page: page(),
      lang: lang(),
      props: p,
    };
    if (test) { payload.test = true; payload.ref = test; }
    return payload;
  }

  function send(payload) {
    if (!enabled) return;
    try {
      var body = JSON.stringify(payload);
      if (navigator.sendBeacon) {
        navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'application/json' }));
      } else if (window.fetch) {
        window.fetch(ENDPOINT, {
          method: 'POST',
          body: body,
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          mode: 'same-origin',
          credentials: 'omit',
        }).catch(function () {});
      }
    } catch (e) { /* la collecte ne doit jamais casser l'interface */ }
  }

  /* DEDUPLICATION DES EVENEMENTS.
   *
   * La table `events` n'a aucune contrainte d'unicite : sans deduplication,
   * un double-clic, un double chargement de page, un retry de beacon ou un
   * rejeu de page gonflerait le tunnel. On n'enregistre donc qu'UNE
   * occurrence par cle et par session de navigation.
   *
   * Cle = event | page | cta | step | mode | years
   *   - la PAGE entre dans la cle : deux pages differentes de la meme
   *     session comptent chacune (sinon `page_view` ne compterait qu'une
   *     fois par session et le trafic multi-pages serait invisible) ;
   *   - les identifiants (cta / step / mode / years) distinguent les
   *     variantes : deux CTA differents ou deux sections differentes
   *     comptent separement ;
   *   - un meme evenement, meme page, meme identifiant : UNE seule fois.
   *
   * Echappatoire QA : ?telemetry_dedup=0 desactive la deduplication.
   */
  var DEDUP_ENABLED = (function () {
    try { return !/[?&]telemetry_dedup=0(?:&|$)/.test(location.search || ''); } catch (e) { return true; }
  })();
  var seenEvents = Object.create(null);

  function dedupKey(event, props) {
    var p = (props && typeof props === 'object') ? props : {};
    return event + '|' + page() + '|' + (p.cta || '') + '|' + (p.step || '') + '|' + (p.mode || '') + '|' + (p.years || '');
  }

  function track(event, props) {
    if (!enabled) return;
    if (DEDUP_ENABLED) {
      var key = dedupKey(event, props);
      if (seenEvents[key]) return;
      seenEvents[key] = true;
    }
    var payload = build(event, props);
    send(payload);
    /* L evenement vient d etre envoye un par un : le tampon est vide.
       Le conserver ferait renvoyer toute la session par
       botwowTrackFlush() a la sortie de page. La table D1 n a aucune
       contrainte d unicite : chaque evenement (page_view, cta_click,
       checkout_requested, checkout_abandoned...) serait alors stocke
       deux fois et le tunnel mesure le double. La deduplication de
       track() ne protege pas de ce renvoi : elle ne garde que les
       appels a track(), pas le vidage du tampon. */
    buffer.length = 0;
    /* Memoire du dernier evenement de parcours : sert a detecter un
       abandon d'entonnoir a la sortie de page (checkout_abandoned n'est
       jamais emis deux fois de suite). */
    if (event !== 'checkout_abandoned') {
      LAST_EVENT = event;
      LAST_STEP = (props && props.step) ? String(props.step) : '';
    }
  }

  /* Publie l'API pour l'application (et pour les tests). */
  window.botwowTrack = track;
  window.botwowJourneyId = JID;
  window.botwowTrackFlush = function () {
    if (!enabled || !buffer.length) return;
    // Un envoi par evenement : le Worker /api/track attend un objet evenement
    // ({ v, event, page, lang, ... }) et refuse un payload { batch: [...] }.
    // Le lot etait donc systematiquement rejete (400), ce qui perdait tous les
    // evenements emis juste avant la sortie de page.
    var pending = buffer.slice();
    buffer = [];
    for (var i = 0; i < pending.length; i++) send(pending[i]);
  };

  /* 1. Clics sur les elements marques (delegation : fonctionne meme si le
        contenu est injecte plus tard par app.js). */
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest ? ev.target.closest('[data-track]') : null;
    if (!el) return;
    var name = el.getAttribute('data-track');
    if (!name) return;
    var props = {};
    var id = el.getAttribute('data-cta-id');
    if (id) props.cta = id;
    var place = el.closest('[id]');
    if (place && place.id) props.step = place.id;
    track(name, props);
  }, { passive: true });

  /* 2. Mode du planificateur. */
  document.addEventListener('click', function (ev) {
    var btn = ev.target.closest ? ev.target.closest('#plannerModes button[data-mode]') : null;
    if (!btn) return;
    track('planner_mode', { mode: btn.getAttribute('data-mode') });
  }, { passive: true });

  /* 2b. Meme mesure pour le selecteur de mode de la demo (#mode) : un
        <select> emet `change`, pas un clic par option. Sans cela, le mode
        du planificateur n'etait jamais mesure sur /demo. */
  document.addEventListener('change', function (ev) {
    var sel = ev.target && ev.target.id === 'mode' ? ev.target : null;
    if (!sel) return;
    track('planner_mode', { mode: sel.value });
  });

  /* 3. Horizon du calculateur de cout de possession. */
  document.addEventListener('click', function (ev) {
    var btn = ev.target.closest ? ev.target.closest('.own-switch button[data-years]') : null;
    if (!btn) return;
    track('ownership_view', { years: Number(btn.getAttribute('data-years')) });
  }, { passive: true });

  /* 4. Clics sur les CTA d'achat (checkout_requested). */
  // Deux sources d'intention d'achat :
  //   a) les IDs CTA buy historiques (hero-offer, mbar-buy, final-buy,
  //      compare-buy, journey-*-buy, steps-buy), encore presents sur les
  //      variantes A/B (ab/a, ab/b) ;
  //   b) tout lien qui ouvre directement un Payment Link Stripe (href
  //      https://buy.stripe.com/) : sur buy.html, les boutons planner-buy et
  //      studio-buy pointent vers le checkout Stripe, le clic est donc
  //      l'intention d'achat reelle (semantique du commit 190cd61). Les
  //      liens intermediaires vers /buy.html (index.html, product.html)
  //      restent de simples cta_click : ils n'ouvrent pas le checkout.
  //      L'ancien lien de reservation beta (00wbJ3gHAdHEf78fF863K00) est
  //      refuse par assets/payment-links.js et ne compte pas.
  // Le serveur conserve le controle : seul payment_confirmed ->
  // license_created -> delivery_sent cree une conversion reelle.
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest ? ev.target.closest('[data-cta-id="hero-offer"], [data-cta-id="mbar-buy"], [data-cta-id="final-buy"], [data-cta-id="compare-buy"], [data-cta-id="journey-fish-buy"], [data-cta-id="journey-licence-buy"], [data-cta-id="steps-buy"]') : null;
    if (!el) {
      var link = ev.target.closest ? ev.target.closest('a[href^="https://buy.stripe.com/"]') : null;
      if (!link || link.getAttribute('href') === 'https://buy.stripe.com/00wbJ3gHAdHEf78fF863K00') return;
      el = link;
    }
    track('checkout_requested', { step: el.getAttribute('data-cta-id') || 'unknown' });
    var plan = el.getAttribute('data-price-key');
    if (plan === 'planner' || plan === 'studio') {
      bridgeJourney(el);
      track('plan_selected', { step: plan });
    }
  }, { passive: true });

  /* Pont public minimal pour les pages hors vitrine (Compagnon) : la liste
     fermee des evenements reste validee cote serveur. */
  window.botwowTrack = track;

  /* 5. Depart et echec du checkout (soumission du formulaire). */
  document.addEventListener('submit', function (ev) {
    var form = ev.target;
    if (form && form.id === 'buyForm') {
      track('checkout_start', { step: 'buy_form' });
    }
  }, true);

  /* 6. Affichage de page (une fois, au chargement). */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { track('page_view', { step: 'load' }); });
  } else {
    track('page_view', { step: 'load' });
  }

  /* 6b. Retour depuis Stripe (success/thanks/cancel) : evenement de MESURE,
        jamais une confirmation de paiement. Le session_id n'est jamais
        transmis brut : empreinte SHA-256 tronquee quand elle est disponible,
        sinon simple marqueur de presence. Seul le webhook signe confirme. */
  (function () {
    var path = location.pathname || '';
    var kind = /(^|\/)(success|thanks)(\.html)?$/.test(path) ? 'success'
      : /(^|\/)cancel(\.html)?$/.test(path) ? 'cancel' : null;
    if (!kind) return;
    var sid = null;
    try { sid = new URLSearchParams(location.search).get('session_id'); } catch (e) { /* URLSearchParams absent */ }
    function emit(ref) { track('payment_return', { step: kind, ref: ref }); }
    if (sid && window.crypto && window.crypto.subtle && window.TextEncoder) {
      window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(sid).slice(0, 200)))
        .then(function (buf) {
          var hex = Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
          emit('sid_' + hex.slice(0, 24));
        })
        .catch(function () { emit('sid_hash_error'); });
    } else {
      emit(sid ? 'sid_unhashed' : 'sid_none');
    }
  })();

  /* Ouverture de la demonstration (demo_view). Les URL propres /demo et
     /fr/demo sont celles servies en production ; /demo.html reste accepte
     pour le developpement local. */
  if (['/demo', '/demo.html', '/fr/demo', '/fr/demo.html'].indexOf(location.pathname) !== -1) {
    track('demo_open', { step: 'demo_open' });
  }

  /* CTA commercial de la demo : vue (IntersectionObserver) et clic, avec le
     placement en `step`. Aucune donnee personnelle, aucun doublon : la vue
     n'est emise qu'une fois par placement. */
  (function () {
    var cta = document.querySelector('[data-demo-cta]');
    if (!cta) return;
    var placement = cta.getAttribute('data-demo-cta') || 'demo';
    var seen = false;
    function view() { if (seen) return; seen = true; track('demo_cta_view', { step: placement }); }

    /* Barres fixes collees en bas du viewport (achat mobile `.mbar`,
       offre de la demo `.demo-mobile-offer`) : elles recouvrent le bas de
       la page. Mesure 2026-12-14 a 390x844 : l'impression etait emise avec
       un CTA entierement sous la barre (hauteur 68 px), donc invisible et
       non cliquable ; le denominateur du ratio d'experimentation etait
       gonfle, jamais les clics. */
    function bottomBarHeight() {
      var height = 0;
      try {
        var bars = document.querySelectorAll ? document.querySelectorAll('.mbar.is-on, .demo-mobile-offer') : [];
        for (var i = 0; i < bars.length; i++) {
          var bar = bars[i];
          var style = window.getComputedStyle ? window.getComputedStyle(bar) : null;
          if (style && style.display === 'none') continue;
          var rect = bar.getBoundingClientRect ? bar.getBoundingClientRect() : null;
          if (!rect || !rect.height) continue;
          var covered = (window.innerHeight || 0) - rect.top;
          if (covered > height) height = covered;
        }
      } catch (e) { /* mesure impossible : comportement historique */ }
      return height;
    }

    /* Le CTA n'est compte que si son centre est reellement atteignable :
       au-dessus de la barre fixe et renvoye par elementFromPoint (aucun
       element ne le recouvre). Sans barre fixe (desktop), rien ne change. */
    function reachable() {
      var barHeight = bottomBarHeight();
      if (barHeight <= 0) return true;
      var rect = cta.getBoundingClientRect ? cta.getBoundingClientRect() : null;
      if (!rect || !document.elementFromPoint) return true;
      var x = rect.left + rect.width / 2;
      var y = rect.top + rect.height / 2;
      if (y > (window.innerHeight || 0) - barHeight) return false;
      var hit = document.elementFromPoint(x, y);
      if (!hit) return false;
      return hit === cta || (cta.contains ? cta.contains(hit) : false) ||
        (hit.closest ? hit.closest('[data-demo-cta]') === cta : false);
    }

    if (window.IntersectionObserver) {
      var barHeight = bottomBarHeight();
      var options = { threshold: [0.25, 0.5, 0.75, 1] };
      if (barHeight > 0) options.rootMargin = '0px 0px -' + Math.round(barHeight) + 'px 0px';
      var obs = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting || !reachable()) return;
          view();
          obs.disconnect();
        });
      }, options);
      obs.observe(cta);
    } else {
      view();
    }
    document.addEventListener('click', function (ev) {
      var el = ev.target.closest ? ev.target.closest('[data-demo-cta]') : null;
      if (el) track('demo_cta_click', { step: el.getAttribute('data-demo-cta') || 'demo' });
    }, { passive: true });
  })();

  /* 7. Fin de page : abandon d'entonnoir puis vidage du tampon.

        Un depart de page APRES une intention d'achat (checkout_requested)
        ou un depart de checkout (checkout_start) et SANS finalisation est
        un abandon : on l'emet AVANT de vider le tampon, pour qu'il soit
        envoye avec les autres evenements. Ce n'est pas une conversion :
        seuls checkout_created / payment_confirmed / delivery_sent (cote
        serveur) en etablissent une. Aucune donnee personnelle : seul le
        type d'evenement et l'etape (identifiant de CTA ou de section)
        sont transmis. */
  window.addEventListener('pagehide', function () {
    if (LAST_EVENT === 'checkout_requested' || LAST_EVENT === 'checkout_start') {
      track('checkout_abandoned', { step: LAST_STEP || 'buy_form' });
    }
    window.botwowTrackFlush();
  });

  /* 8. Affichage de l'offre (offer_view) : quand la section des offres
        entre dans le viewport. Les sections reelles sont #buy sur
        l'accueil et les pages d'achat, #pricing sur la page docs
        (commercial-reset) : l'ancien selecteur #pricing seul ne
        correspondait a aucune page commerciale, donc offer_view n'etait
        jamais mesure (0 ligne en D1 depuis toujours). Chaque section est
        observee une fois et porte son nom en `step`. */
  (function () {
    if (!window.IntersectionObserver) return;
    var sections = [['#pricing', 'pricing'], ['#buy', 'buy']];
    for (var i = 0; i < sections.length; i++) {
      (function (selector, step) {
        var section = document.querySelector(selector);
        if (!section) return;
        var observer = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              track('offer_view', { step: step });
              observer.disconnect();
            }
          });
        }, { threshold: 0.1 });
        observer.observe(section);
      })(sections[i][0], sections[i][1]);
    }
  })();

})();
