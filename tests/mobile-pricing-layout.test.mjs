#!/usr/bin/env node
import fs from 'node:fs';
import assert from 'node:assert/strict';

const css = fs.readFileSync(new URL('../assets/style.css', import.meta.url), 'utf8');
const site = fs.readFileSync(new URL('../assets/site.css', import.meta.url), 'utf8');

assert.match(css, /@media\s*\(max-width:\s*760px\)/, 'mobile breakpoint exists');
const mobile = css.split('@media (max-width:760px)')[1]?.split('@media (max-width:360px)')[0] || '';
assert.match(mobile, /\.price-wrap\s*\{[^}]*flex-direction:\s*column/s, 'pricing cards stack vertically');
assert.match(mobile, /\.price-wrap\s*>\s*\.price-card\s*\{[^}]*width:\s*100%/s, 'pricing cards fit viewport');
assert.match(mobile, /\.price-wrap\s*>\s*\.price-card\s*\{[^}]*max-width:\s*560px/s, 'pricing cards remain readable');
assert.match(mobile, /\.price-wrap \.price-card \.amt b\s*\{[^}]*font-size:\s*clamp\(/s, 'price amount scales on narrow screens');
assert.match(mobile, /\.mbar\s*\{[^}]*safe-area-inset-bottom/s, 'sticky CTA respects iPhone safe area');
assert.match(mobile, /body\s*\{[^}]*padding-bottom:[^}]*safe-area-inset-bottom/s, 'page content clears fixed CTA');
assert.match(css, /@media \(max-width:360px\)/, 'narrow phone breakpoint exists');
assert.match(site, /\.price-wrap\{display:flex;justify-content:center\}/, 'desktop pricing layout remains the baseline');
console.log('MOBILE PRICING LAYOUT: 9 assertions passed');
