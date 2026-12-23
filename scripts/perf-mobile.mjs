#!/usr/bin/env node
/**
 * perf-mobile.mjs — mesure LCP/CLS en Chromium mobile.
 *
 * Conditions : viewport 390x844, deviceScaleFactor 2, isMobile, CPU x4,
 * réseau 4G simulé (150 ms RTT, 1,6 Mbit/s descendant, 750 kbit/s montant),
 * cache désactivé. Les métriques sont collectées DANS la page via
 * PerformanceObserver (installé avant tout chargement), jamais estimées.
 *
 * Usage : node scripts/perf-mobile.mjs [baseURL] [pages...]
 *   ex. : node scripts/perf-mobile.mjs http://127.0.0.1:8099 /index.html /buy.html
 * Variables : RUNS (nombre de passages par page, défaut 3), JSON_OUT (fichier).
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const BASE = process.argv[2] || 'http://127.0.0.1:8099';
const PAGES = process.argv.length > 3 ? process.argv.slice(3) : ['/index.html', '/buy.html', '/demo.html', '/companion.html'];
const RUNS = Number(process.env.RUNS || 3);
const JSON_OUT = process.env.JSON_OUT || '';

const VIEWPORT = { width: 390, height: 844 };
const NETWORK = { latency: 150, download: 1.6 * 1024 * 1024 / 8, upload: 750 * 1024 / 8 }; // octets/s
const CPU_RATE = 4;

const INIT = () => {
  window.__perf = { lcp: [], cls: 0, shifts: [] };
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        window.__perf.lcp.push({
          t: e.startTime,
          size: e.size,
          url: e.url,
          element: e.element ? `${e.element.tagName}${e.element.className ? '.' + String(e.element.className).split(' ').join('.') : ''}` : null,
        });
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.hadRecentInput) continue;
        window.__perf.cls += e.value;
        window.__perf.shifts.push({
          v: e.value,
          t: e.startTime,
          sources: (e.sources || []).map((s) => (s.node ? `${s.node.nodeName}${s.node.className ? '.' + String(s.node.className).split(' ').join('.') : ''} y:${Math.round(s.previousRect.y)}->${Math.round(s.currentRect.y)}` : '')),
        });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch (err) {
    window.__perf.error = String(err);
  }
};

function median(values) {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

const results = [];
const browser = await chromium.launch();
try {
  for (const path of PAGES) {
    const runs = [];
    for (let run = 1; run <= RUNS; run++) {
      const context = await browser.newContext({
        viewport: VIEWPORT,
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
      });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: NETWORK.latency,
        downloadThroughput: NETWORK.download,
        uploadThroughput: NETWORK.upload,
      });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE });
      await page.addInitScript(INIT);
      await page.goto(BASE + path, { waitUntil: 'load', timeout: 60000 });
      await page.waitForTimeout(3000); // laisse arriver les candidats LCP tardifs (polices, etc.)
      const data = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0] || {};
        const paints = Object.fromEntries(performance.getEntriesByType('paint').map((p) => [p.name, p.startTime]));
        const resources = performance.getEntriesByType('resource').map((r) => ({
          name: r.name.replace(location.origin, ''),
          type: r.initiatorType,
          start: Math.round(r.startTime),
          end: Math.round(r.responseEnd),
          transfer: r.transferSize,
          decoded: r.decodedBodySize,
        }));
        return {
          lcp: window.__perf.lcp,
          cls: window.__perf.cls,
          shifts: window.__perf.shifts,
          fcp: paints['first-contentful-paint'] ?? null,
          domContentLoaded: nav.domContentLoadedEventEnd ?? null,
          load: nav.loadEventEnd ?? null,
          resources,
          viewport: { w: innerWidth, h: innerHeight },
        };
      });
      await context.close();
      const lcp = data.lcp.length ? data.lcp[data.lcp.length - 1] : null;
      runs.push({
        lcp: lcp ? Math.round(lcp.t) : null,
        lcpElement: lcp ? lcp.element : null,
        lcpUrl: lcp ? lcp.url : null,
        cls: Number(data.cls.toFixed(4)),
        topShifts: data.shifts.sort((a, b) => b.v - a.v).slice(0, 3),
        fcp: data.fcp !== null ? Math.round(data.fcp) : null,
        load: data.load !== null ? Math.round(data.load) : null,
        requests: data.resources.length,
        transferKB: Math.round(data.resources.reduce((s, r) => s + (r.transfer || 0), 0) / 1024),
        fontRequests: data.resources.filter((r) => /fonts\.(googleapis|gstatic)/.test(r.name)),
        cssRequests: data.resources.filter((r) => r.type === 'link' || /\.css/.test(r.name)),
        resources: data.resources,
      });
    }
    const summary = {
      path,
      lcpMedian: median(runs.map((r) => r.lcp).filter((v) => v !== null)),
      clsMedian: median(runs.map((r) => r.cls)),
      fcpMedian: median(runs.map((r) => r.fcp)),
      loadMedian: median(runs.map((r) => r.load)),
      runs,
    };
    results.push(summary);
    console.log(`\n=== ${path} ===`);
    console.log(`LCP médian : ${summary.lcpMedian ?? 'NON MESURÉ'} ms | CLS médian : ${summary.clsMedian} | FCP médian : ${summary.fcpMedian} ms | load médian : ${summary.loadMedian} ms`);
    for (const r of runs) {
      console.log(`  run: LCP ${r.lcp ?? 'NON MESURÉ'} ms (${r.lcpElement || '-'}) | CLS ${r.cls} | FCP ${r.fcp} | ${r.requests} req, ${r.transferKB} Ko`);
      if (r.topShifts.length) console.log(`    shifts: ${r.topShifts.map((s) => `${s.v.toFixed(4)} @${Math.round(s.t)}ms [${s.sources.join('; ')}]`).join(' | ')}`);
      if (r.fontRequests.length) console.log(`    fonts: ${r.fontRequests.map((f) => `${f.name} ${f.start}->${f.end}ms`).join(' | ')}`);
    }
  }
} finally {
  await browser.close();
}

if (JSON_OUT) {
  fs.writeFileSync(JSON_OUT, JSON.stringify({ measuredAt: new Date().toISOString(), viewport: VIEWPORT, cpuRate: CPU_RATE, network: '4G 150ms/1.6Mbps', results }, null, 2));
  console.log(`\nJSON écrit : ${JSON_OUT}`);
}
