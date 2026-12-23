#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const client = await readFile(new URL('../assets/analytics.js', import.meta.url), 'utf8');
let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures++; console.log(`  FAIL ${name} ${detail}`); }
}

async function sourceFor(search, referrer = '') {
  const sent = [];
  const store = new Map();
  const sessionStorage = {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, value); }
  };
  const window = {
    BOTWOW_TRACK_ENDPOINT: '/api/track',
    doNotTrack: '0',
    addEventListener() {}
  };
  const document = {
    documentElement: { lang: 'en' },
    readyState: 'complete',
    referrer,
    addEventListener() {},
    querySelector() { return null; }
  };
  const navigator = {
    doNotTrack: '0',
    sendBeacon(_url, blob) { sent.push(blob.text()); return true; }
  };
  const location = { search, pathname: '/', hostname: 'bot-wow.com' };
  runInNewContext(client, {
    window, document, navigator, location, sessionStorage,
    Blob, Date, Math, JSON, Object, String, Number, RegExp, console
  });
  if (!sent.length) throw new Error(`analytics emitted no event for ${search}`);
  return JSON.parse(await sent[0]).props.source;
}

console.log('=== ANALYTICS : attribution UTM ===');
const cases = [
  ['Reddit', '?utm_source=reddit', 'reddit'],
  ['Discord', '?utm_source=discord', 'discord'],
  ['YouTube alias', '?utm_source=youtube', 'yt'],
  ['YouTube canonical alias', '?utm_source=yt', 'yt'],
  ['Forum', '?utm_source=forum', 'forum'],
  ['Forum plural alias', '?utm_source=forums', 'forum'],
  ['UTM after another parameter', '?utm_campaign=october&utm_source=forum', 'forum'],
  ['Unknown/forged UTM', '?utm_source=tiktok', 'other'],
  ['No UTM and no referrer', '', 'direct']
];
for (const [label, search, expected] of cases) {
  try {
    const actual = await sourceFor(search);
    check(`${label} -> ${expected}`, actual === expected, `(recu ${actual})`);
  } catch (error) {
    check(label, false, error.message);
  }
}

const homeEn = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const homeFr = await readFile(new URL('../fr/index.html', import.meta.url), 'utf8');
check(
  'English homepage labels nav CTA as purchase (nav-buy)',
  homeEn.includes('data-cta-id="nav-buy"')
);
check(
  'French homepage labels nav CTA as purchase (nav-buy)',
  homeFr.includes('data-cta-id="nav-buy"')
);

async function checkoutClickEvents(cta, href = '', record = null) {
  const sent = [];
  const listeners = {};
  const store = new Map();
  const sessionStorage = {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, value); }
  };
  const window = { BOTWOW_TRACK_ENDPOINT: '/api/track', doNotTrack: '0', addEventListener() {} };
  const document = {
    documentElement: { lang: 'en' },
    readyState: 'complete',
    referrer: '',
    addEventListener(type, handler) { (listeners[type] ||= []).push(handler); },
    querySelector(sel) { return sel === '[data-demo-cta]' ? { getAttribute: () => 'mid' } : null; }
  };
  const navigator = {
    doNotTrack: '0',
    sendBeacon(_url, blob) { sent.push(blob.text()); return true; }
  };
  const location = { search: '', pathname: '/', hostname: 'bot-wow.com' };
  runInNewContext(client, {
    window, document, navigator, location, sessionStorage, URL,
    Blob, Date, Math, JSON, Object, String, Number, RegExp, console
  });
  sent.length = 0;
  const attrs = { href };
  const element = {
    getAttribute(name) {
      if (name === 'data-cta-id') return cta;
      if (name === 'data-track') return 'cta_click';
      if (name === 'data-price-key') return cta === 'planner-buy' ? 'planner' : cta === 'studio-buy' ? 'studio' : null;
      if (name === 'data-demo-cta') return cta === 'demo-mid-offers' ? 'mid' : null;
      if (name === 'href') return attrs.href;
      return null;
    },
    setAttribute(name, value) { attrs[name] = value; },
    closest() { return null; }
  };
  const target = {
    closest(selector) {
      if (selector === '[data-track]') return element;
      if (selector.includes('[data-cta-id="' + cta + '"]')) return element;
      if (selector === '[data-demo-cta]' && cta === 'demo-mid-offers') return element;
      if (href.startsWith('https://buy.stripe.com/') && selector.startsWith('a[href^="https://buy.stripe.com/"]')) return element;
      return null;
    }
  };
  for (const handler of listeners.click || []) handler({ target });
  if (record) record.href = element.getAttribute('href');
  return (await Promise.all(sent)).map(body => JSON.parse(body).event);
}
const statusEvents = await checkoutClickEvents('nav-status');
check(
  'status navigation click does not emit checkout_requested',
  !statusEvents.includes('checkout_requested'),
  '(' + statusEvents.join(', ') + ')'
);

const liveLinkEvents = await checkoutClickEvents('planner-buy', 'https://buy.stripe.com/4gM4gB62W4749MO78C63K01');
check(
  'live Payment Link click emits checkout_requested',
  liveLinkEvents.includes('checkout_requested'),
  '(' + liveLinkEvents.join(', ') + ')'
);
const studioLinkEvents = await checkoutClickEvents('studio-buy', 'https://buy.stripe.com/eVqdRb8b4dHE6AC50u63K02');
check(
  'studio Payment Link click emits checkout_requested',
  studioLinkEvents.includes('checkout_requested'),
  '(' + studioLinkEvents.join(', ') + ')'
);
const intermediateEvents = await checkoutClickEvents('planner-buy', './buy.html#planner');
check(
  'intermediate buy.html link click does not emit checkout_requested',
  !intermediateEvents.includes('checkout_requested'),
  '(' + intermediateEvents.join(', ') + ')'
);
const retiredEvents = await checkoutClickEvents('beta-reservation-stripe', 'https://buy.stripe.com/00wbJ3gHAdHEf78fF863K00');
check(
  'retired beta Payment Link click does not emit checkout_requested',
  !retiredEvents.includes('checkout_requested'),
  '(' + retiredEvents.join(', ') + ')'
);

/* Pont d'attribution : le plan choisi est nomme et le Payment Link recoit
   client_reference_id (identifiant anonyme de session), sans PII. */
const planRecord = {};
const plannerPlanEvents = await checkoutClickEvents('planner-buy', 'https://buy.stripe.com/4gM4gB62W4749MO78C63K01', planRecord);
check('clic Planner : plan_selected emis', plannerPlanEvents.includes('plan_selected'), '(' + plannerPlanEvents.join(', ') + ')');
check('clic Planner : client_reference_id ajoute au Payment Link',
  /[?&]client_reference_id=j_[a-z0-9_]+/.test(planRecord.href || ''), '(href=' + planRecord.href + ')');
const studioPlanRecord = {};
const studioPlanEvents = await checkoutClickEvents('studio-buy', 'https://buy.stripe.com/eVqdRb8b4dHE6AC50u63K02', studioPlanRecord);
check('clic Studio : plan_selected emis', studioPlanEvents.includes('plan_selected'), '(' + studioPlanEvents.join(', ') + ')');
check('clic Studio : client_reference_id ajoute au Payment Link',
  /[?&]client_reference_id=j_[a-z0-9_]+/.test(studioPlanRecord.href || ''), '(href=' + studioPlanRecord.href + ')');
const statusRecord = {};
await checkoutClickEvents('nav-status', '#buy', statusRecord);
check('un clic de navigation ne reecrit pas le lien', statusRecord.href === '#buy', '(href=' + statusRecord.href + ')');

/* Retour depuis Stripe : evenement de mesure, jamais une confirmation de
   paiement, et jamais le session_id brut. */
async function loadEvents({ pathname, search = '', withCrypto = false }) {
  const sent = [];
  const store = new Map();
  const sessionStorage = {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, value); }
  };
  const window = { BOTWOW_TRACK_ENDPOINT: '/api/track', doNotTrack: '0', addEventListener() {} };
  if (withCrypto) {
    window.crypto = { subtle: { digest: async () => new Uint8Array(32).fill(7).buffer } };
    window.TextEncoder = TextEncoder;
  }
  const document = {
    documentElement: { lang: 'en' }, readyState: 'complete', referrer: '',
    addEventListener() {}, querySelector() { return null; }
  };
  const navigator = { doNotTrack: '0', sendBeacon(_url, blob) { sent.push(blob.text()); return true; } };
  const location = { search, pathname, hostname: 'bot-wow.com' };
  const sandbox = {
    window, document, navigator, location, sessionStorage, URL, URLSearchParams, TextEncoder,
    Blob, Date, Math, JSON, Object, String, Number, RegExp, console
  };
  runInNewContext(client, sandbox);
  await new Promise((resolve) => setTimeout(resolve, 30));
  const bodies = await Promise.all(sent);
  return bodies.map((body) => JSON.parse(body));
}
{
  const events = await loadEvents({ pathname: '/success.html' });
  const ret = events.find((e) => e.event === 'payment_return');
  check('payment_return emis sur success sans session_id',
    !!ret && ret.props.step === 'success' && ret.props.ref === 'sid_none', JSON.stringify(ret && ret.props));
  check('payment_return porte le journey_id anonyme',
    !!ret && /^j_[a-z0-9_]+$/.test(ret.props.journey_id || ''), JSON.stringify(ret && ret.props.journey_id));
}
{
  const hostile = '<script>alert(1)</script>' + 'A'.repeat(300);
  const events = await loadEvents({ pathname: '/cancel', search: '?session_id=' + encodeURIComponent(hostile), withCrypto: true });
  const ret = events.find((e) => e.event === 'payment_return');
  check('payment_return cancel : type correct', !!ret && ret.props.step === 'cancel');
  check('session_id transforme de maniere non reversible',
    !!ret && /^sid_[0-9a-f]{24}$/.test(ret.props.ref) && ret.props.ref.length <= 40, JSON.stringify(ret && ret.props.ref));
  check('aucun session_id brut dans les evenements',
    events.every((e) => !JSON.stringify(e).includes('AAAAAAAAAA') && !JSON.stringify(e).includes('script')));
}
{
  const events = await loadEvents({ pathname: '/buy.html', search: '?session_id=cs_live_leak' });
  check('aucun payment_return hors pages de retour', !events.some((e) => e.event === 'payment_return'));
}

/* CTA commercial de la demo : evenement dedie, placement en step, et surtout
   PAS de checkout_requested (il ne s'agit pas encore d'un paiement). */
const demoEvents = await checkoutClickEvents('demo-mid-offers', './buy.html#buy');
check('demo CTA : demo_cta_click emis', demoEvents.includes('demo_cta_click'), '(' + demoEvents.join(', ') + ')');
check('demo CTA : cta_click conserve', demoEvents.includes('cta_click'), '(' + demoEvents.join(', ') + ')');
check('demo CTA : pas de checkout_requested', !demoEvents.includes('checkout_requested'), '(' + demoEvents.join(', ') + ')');
check('demo CTA : vue instrumentee (IntersectionObserver)',
  /track\('demo_cta_view', \{ step: placement \}\)/.test(client) && /IntersectionObserver/.test(client));
check('demo_view : les URL propres servies en production sont couvertes',
  /'\/demo', '\/demo\.html', '\/fr\/demo', '\/fr\/demo\.html'/.test(client), '(seul /demo.html etait teste avant)');

/* Impression du CTA demo et barre fixe mobile : a 390x844 la barre
   `.demo-mobile-offer` (68 px) recouvre le bas du viewport. L impression ne
   doit etre comptee que si le CTA est reellement atteignable, pas quand
   IntersectionObserver le voit sous la barre. */
async function demoViewHarness({ mobile }) {
  const sent = [];
  const observers = [];
  const ctaRect = { left: 16, top: 826, width: 358, height: 48 };
  const cta = {
    getAttribute(name) { return name === 'data-demo-cta' ? 'mid' : null; },
    getBoundingClientRect() { return ctaRect; },
    contains() { return false; }
  };
  const bar = { getBoundingClientRect() { return { top: 776, height: 68, bottom: 844 }; } };
  function FakeIntersectionObserver(callback, options) {
    this.callback = callback;
    this.options = options;
    this.target = null;
    this.disconnected = false;
    observers.push(this);
  }
  FakeIntersectionObserver.prototype.observe = function (target) { this.target = target; };
  FakeIntersectionObserver.prototype.disconnect = function () { this.disconnected = true; };
  const store = new Map();
  const sessionStorage = {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, value); }
  };
  const window = {
    BOTWOW_TRACK_ENDPOINT: '/api/track',
    doNotTrack: '0',
    innerHeight: 844,
    IntersectionObserver: FakeIntersectionObserver,
    getComputedStyle() { return { display: 'flex' }; },
    addEventListener() {}
  };
  const document = {
    documentElement: { lang: 'en' },
    readyState: 'complete',
    referrer: '',
    addEventListener() {},
    querySelector(selector) { return selector === '[data-demo-cta]' ? cta : null; },
    querySelectorAll(selector) {
      return mobile && selector === '.mbar.is-on, .demo-mobile-offer' ? [bar] : [];
    },
    elementFromPoint(x, y) { return y >= 776 ? bar : cta; }
  };
  const navigator = { doNotTrack: '0', sendBeacon(_url, blob) { sent.push(blob.text()); return true; } };
  const location = { search: '', pathname: '/demo.html', hostname: 'bot-wow.com' };
  runInNewContext(client, {
    window, document, navigator, location, sessionStorage,
    IntersectionObserver: FakeIntersectionObserver,
    Blob, Date, Math, JSON, Object, String, Number, RegExp, console
  });
  const fire = () => {
    for (const observer of observers) {
      observer.callback([{ isIntersecting: true, target: observer.target }]);
    }
  };
  const events = async () => (await Promise.all(sent))
    .map((body) => JSON.parse(body))
    .filter((payload) => payload.event === 'demo_cta_view');
  return { observers, ctaRect, fire, events };
}
console.log('=== ANALYTICS : CTA demo reellement visible (barre fixe mobile) ===');
{
  const mobile = await demoViewHarness({ mobile: true });
  check('mobile : rootMargin bas egal a la hauteur de la barre fixe',
    mobile.observers[0].options.rootMargin === '0px 0px -68px 0px',
    `(${mobile.observers[0].options.rootMargin})`);
  mobile.fire();
  check('mobile : pas de demo_cta_view tant que le CTA est sous la barre fixe',
    (await mobile.events()).length === 0, `(${(await mobile.events()).length})`);
  mobile.ctaRect.top = 700;
  mobile.fire();
  const shown = await mobile.events();
  check('mobile : demo_cta_view emis quand le CTA est visible au-dessus de la barre',
    shown.length === 1 && shown[0].props.step === 'mid', `(${JSON.stringify(shown.map((e) => e.props))})`);
  mobile.fire();
  check('mobile : une seule impression par session', (await mobile.events()).length === 1,
    `(${(await mobile.events()).length})`);
}
{
  const desktop = await demoViewHarness({ mobile: false });
  desktop.fire();
  check('desktop : demo_cta_view emis a la premiere intersection (comportement inchange)',
    (await desktop.events()).length === 1, `(${(await desktop.events()).length})`);
  check('desktop : aucun rootMargin sans barre fixe',
    desktop.observers[0].options.rootMargin === undefined, `(${desktop.observers[0].options.rootMargin})`);
}

/* Affichage de l'offre : offer_view doit etre branche sur les sections
   d'offre REELLES (#buy sur l'accueil et les pages d'achat, #pricing sur
   docs), pas seulement sur #pricing qui n'existe sur aucune page
   commerciale : 0 ligne en D1 depuis toujours avant ce correctif. */
async function offerViewEvents(selectors) {
  const sent = [];
  const observers = [];
  const store = new Map();
  const sessionStorage = {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, value); }
  };
  function FakeIntersectionObserver(callback) {
    this.callback = callback;
    this.target = null;
    this.disconnected = false;
    observers.push(this);
  }
  FakeIntersectionObserver.prototype.observe = function (target) { this.target = target; };
  FakeIntersectionObserver.prototype.disconnect = function () { this.disconnected = true; };
  const window = {
    BOTWOW_TRACK_ENDPOINT: '/api/track',
    doNotTrack: '0',
    IntersectionObserver: FakeIntersectionObserver,
    addEventListener() {}
  };
  const document = {
    documentElement: { lang: 'en' },
    readyState: 'complete',
    referrer: '',
    addEventListener() {},
    querySelector(selector) { return selectors.includes(selector) ? { id: selector.slice(1) } : null; }
  };
  const navigator = {
    doNotTrack: '0',
    sendBeacon(_url, blob) { sent.push(blob.text()); return true; }
  };
  const location = { search: '', pathname: '/buy.html', hostname: 'bot-wow.com' };
  runInNewContext(client, {
    window, document, navigator, location, sessionStorage,
    IntersectionObserver: FakeIntersectionObserver,
    Blob, Date, Math, JSON, Object, String, Number, RegExp, console
  });
  for (const observer of observers) {
    observer.callback([{ isIntersecting: true, target: observer.target }]);
  }
  return (await Promise.all(sent))
    .map((body) => JSON.parse(body))
    .filter((payload) => payload.event === 'offer_view');
}

console.log('=== ANALYTICS : affichage de l\'offre (offer_view) ===');
{
  const buy = await offerViewEvents(['#buy']);
  check(
    'offer_view emis sur #buy (accueil et pages d\'achat)',
    buy.length === 1 && buy[0].props.step === 'buy',
    `(${JSON.stringify(buy.map((e) => e.props))})`
  );
  const pricing = await offerViewEvents(['#pricing']);
  check(
    'offer_view conserve #pricing (docs) avec step pricing',
    pricing.length === 1 && pricing[0].props.step === 'pricing',
    `(${JSON.stringify(pricing.map((e) => e.props))})`
  );
  const none = await offerViewEvents([]);
  check('aucune section d\'offre : aucun offer_view', none.length === 0, `(${none.length})`);
}

console.log(failures === 0 ? '\nANALYTICS SOURCES : OK' : `\nANALYTICS SOURCES : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
