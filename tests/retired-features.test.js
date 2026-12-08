'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const acorn = require('acorn');

const www = path.resolve(process.env.BIRDCHASER_WWW || path.join(__dirname, '..', 'www'));
const retired = ['tripBtn', 'allUnseenBtn', 'activeBtn'];
const entryPoints = new Set([
  'loadTripPlanner', 'planRoute', 'routeMapsUrl', 'renderRoute', 'refreshRouteLink',
  'loadAllUnseen', 'allUnseenCardHtml', 'renderAllUnseenCards',
  'loadActiveRarities', 'buildActiveRarities'
]);

test('F1655 retired features have no packaged screens, menus, help or executable entry points', () => {
  const dom = new JSDOM(fs.readFileSync(path.join(www, 'index.html'), 'utf8'));
  try {
    const doc = dom.window.document;
    const menus = [
      JSON.parse(fs.readFileSync(path.join(www, 'menu.json'), 'utf8')),
      JSON.parse(doc.getElementById('menu-definition').textContent)
    ];
    const notes = JSON.parse(fs.readFileSync(path.join(www, 'section-docs.json'), 'utf8')).docs;
    for (const id of retired) {
      assert.equal(doc.getElementById(id), null, `${id}: retired screen remains packaged`);
      for (const menu of menus) {
        assert.ok(!menu.some(row => row.at === id), `${id}: retired menu entry remains packaged`);
      }
      assert.ok(!Object.hasOwn(notes, id), `${id}: retired calculation help remains packaged`);
    }
    for (const name of ['sections.html', 'info-dialogs.js', 'birder-jargon.json']) {
      assert.doesNotMatch(fs.readFileSync(path.join(www, name), 'utf8'),
        /Trip planner|Nemesis birds|Twitches this week/,
        `${name}: retired user-facing example remains packaged`);
    }
    const declarations = new Set();
    function visit(node) {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'FunctionDeclaration' && node.id) declarations.add(node.id.name);
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(visit);
        else if (value && typeof value === 'object') visit(value);
      }
    }
    for (const script of doc.querySelectorAll('script:not([src])')) {
      if (script.type && script.type !== 'text/javascript') continue;
      visit(acorn.parse(script.textContent, { ecmaVersion: 'latest' }));
    }
    for (const name of entryPoints) {
      assert.ok(!declarations.has(name), `${name}: retired executable code remains packaged`);
    }
    for (const id of ['destBtn', 'excBtn', 'quickBtn', 'easyBtn', 'refreshBtn']) {
      assert.ok(doc.getElementById(id), `${id}: active feature was removed`);
      assert.ok(menus.every(menu => menu.some(row => row.at === id)),
        `${id}: active feature disappeared from a menu`);
    }
    assert.ok(declarations.has('buildAllUnseen'), 'active shared grouping helper must remain');
  } finally {
    dom.window.close();
  }
});
