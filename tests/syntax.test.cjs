'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { root, htmlPath, markup, ids, inlineScripts } = require('./helpers/load-app.cjs');

test('index.html exists and every inline script compiles as written', () => {
  assert.ok(fs.statSync(htmlPath).isFile());
  assert.ok(inlineScripts.length > 0, 'The page contains its application script');
  inlineScripts.forEach((source, index) => {
    assert.ok(source.trim());
    assert.doesNotThrow(() => new vm.Script(source, { filename: 'index.html inline script ' + (index + 1) }));
  });
});

test('the main form, wallet summary, and history entry points exist', () => {
  const required = [
    'todaySection', 'restaurant', 'date', 'time', 'people', 'total', 'sideDishTotal',
    'splitMode', 'owedArea', 'singleBtn', 'multiBtn', 'paidArea', 'result', 'walletSummaryCard',
    'walletSummary', 'todayRecords', 'walletSection', 'walletManager', 'walletHistory',
    'historySection', 'historySearch', 'historyRecords', 'modal', 'historyPassword',
    'loginSubmit', 'nearbySearchButton',
  ];
  for (const id of required) assert.equal(ids.filter((value) => value === id).length, 1, id);
  assert.ok(ids.indexOf('result') < ids.indexOf('walletSummaryCard'));
  assert.ok(ids.indexOf('walletSummaryCard') < ids.indexOf('todayRecords'));
});

test('document title, heading and footer match the Current State version', () => {
  const state = fs.readFileSync(path.join(root, 'docs/CURRENT_STATE.md'), 'utf8');
  const version = state.match(/^## Version\s*\*\*(V\d+\.\d+(?:\.\d+)?)\*\*/m)?.[1];
  assert.ok(version, 'Current State must declare the current version under ## Version');
  for (const [label, region] of [
    ['title', markup.match(/<title>([^<]+)<\/title>/i)?.[1]],
    ['heading', markup.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]],
    ['footer', markup.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/i)?.[1]],
  ]) {
    assert.equal(region?.match(/\bV\d+\.\d+(?:\.\d+)?\b/)?.[0], version, label);
  }
});
