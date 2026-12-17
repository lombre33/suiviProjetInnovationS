#!/usr/bin/env node
/**
 * Essai de bout en bout du filet du lanceur de tests (constat E2 de l'audit du 15/12/2026) : on ABÎME une copie jetable du dépôt de la façon dont une suite peut disparaître en silence,
 * puis on lance le VRAI lanceur (`tests/run-headless.js`) sur cette copie : il doit refuser (code 1) et dire pourquoi. Le dépôt lui-même n'est jamais modifié.
 *
 * Usage : node tests/run-filet-test.js [--verbose]        (≈ 2 min ; `npm run filet`, étape de la CI)
 *
 * Chaque cas est une MUTATION qui doit être attrapée ; le cas « témoin » (copie intacte) doit passer, sinon une alarme permanente ne prouverait rien.
 * Les contrôles de plancher, de chargement et de fichiers oubliés se jouent en `--charger-seulement` (≈ 10 s : tout se charge, aucun test ne tourne) ; le filtre vide et le test
 * du vrai résultat se jouent avec `--only=` sur la petite suite « Filet des tests ».
 */
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const filet = require('./filet');

const ROOT = path.join(__dirname, '..');
const VERBOSE = process.argv.includes('--verbose');
const BASE_PORT = Number((process.argv.find(a => a.startsWith('--port=')) || '').split('=')[1]) || 8620;
const SMALL = '--only=Filet des tests';

// ── La copie jetable ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'filet-'));
const copy = path.join(work, 'depot');
fs.cpSync(ROOT, copy, { recursive: true, filter: source => { const name = path.basename(source); return name !== '.git' && name !== 'node_modules'; } });
// Le Playwright du dépôt (celui qu'installe `npm ci` en CI) vit dans node_modules : la copie le retrouve par un lien, sinon chaque cas échouait « Playwright introuvable » (ici il est installé globalement, donc l'oubli ne se voyait pas).
if (fs.existsSync(path.join(ROOT, 'node_modules'))) fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(copy, 'node_modules'), 'dir');
process.on('exit', () => { try { fs.rmSync(work, { recursive: true, force: true }); } catch (err) { /* déjà parti */ } });

const inCopy = (...parts) => path.join(copy, ...parts);
const read = file => fs.readFileSync(inCopy(file), 'utf8');
const write = (file, text) => fs.writeFileSync(inCopy(file), text);
const restore = file => { fs.mkdirSync(path.dirname(inCopy(file)), { recursive: true }); fs.copyFileSync(path.join(ROOT, file), inCopy(file)); };

let port = BASE_PORT;
function run(args) {
  const result = spawnSync('node', [inCopy('tests/run-headless.js'), `--port=${port++}`, ...args], { cwd: copy, encoding: 'utf8', timeout: 240000, env: process.env });
  return { code: result.status, out: (result.stdout || '') + (result.stderr || '') };
}

// ── Les cas ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// mutate() abîme la copie, undo() la remet ; expect : code de sortie attendu et morceaux de texte que le message doit contenir.
const CASES = [
  { name: 'TÉMOIN : copie intacte, filet seul → tenu (code 0)', args: ['--charger-seulement'], expect: { code: 0, says: ['Filet tenu'] } },
  { name: 'TÉMOIN : copie intacte, la petite suite « Filet des tests » → tout vert (code 0)', args: [SMALL], expect: { code: 0, says: ['tests passés'], saysNot: ['problème(s) de filet'] } },
  {
    name: 'E2 (le cas de l\'audit) : une erreur à la PREMIÈRE ligne de suite-source-guard.js → le lanceur échoue au lieu de « 7/7 »', args: [SMALL],
    files: ['tests/suite-source-guard.js'], mutate: () => write('tests/suite-source-guard.js', 'throw new Error("mutation : première ligne");\n' + read('tests/suite-source-guard.js')),
    expect: { code: 1, says: ['suite-source-guard.js a levé une erreur', 'mutation : première ligne'] }
  },
  {
    name: 'une suite qui lève EN ROUTE (après avoir enregistré des tests) → échec', args: [SMALL],
    files: ['tests/suite-undo.js'], mutate: () => write('tests/suite-undo.js', read('tests/suite-undo.js') + '\ndescribe("en route", function () { throw new Error("mutation : en route"); });\n'),
    expect: { code: 1, says: ['suite-undo.js a levé une erreur', 'mutation : en route'] }
  },
  {
    name: 'un `it` hors `describe` (la seule panne que le lanceur savait déjà voir) → toujours un échec', args: [SMALL],
    files: ['tests/suite-undo.js'], mutate: () => write('tests/suite-undo.js', read('tests/suite-undo.js') + '\nit("hors describe", function () {});\n'),
    expect: { code: 1, says: ['suite-undo.js a levé une erreur', 'outside describe'] }
  },
  {
    name: 'une erreur de SYNTAXE dans une suite → échec', args: [SMALL],
    files: ['tests/suite-utils.js'], mutate: () => write('tests/suite-utils.js', read('tests/suite-utils.js') + '\n}}} syntaxe cassée\n'),
    expect: { code: 1, says: ['suite-utils.js a levé une erreur'] }
  },
  {
    name: 'un fichier de suite VIDE (ou tout en commentaire) → échec', args: [SMALL],
    files: ['tests/suite-csp.js'], mutate: () => write('tests/suite-csp.js', '// tout est en commentaire\n'),
    expect: { code: 1, says: ['suite-csp.js n\'a enregistré aucun test'] }
  },
  {
    name: 'un script SOURCE du widget qui lève au chargement (pas une suite) → échec aussi', args: [SMALL],
    files: ['js/core/escape-close.js'], mutate: () => write('js/core/escape-close.js', 'throw new Error("mutation : source");\n' + read('js/core/escape-close.js')),
    expect: { code: 1, says: ['escape-close.js a levé une erreur', 'mutation : source'] }
  },
  {
    name: 'un fichier tests/suite-*.js que loader.js ne charge pas → échec (il ne tournerait jamais)', args: ['--charger-seulement'],
    mutate: () => write('tests/suite-orpheline.js', 'describe("orpheline", function () { it("ne tourne jamais", function () {}); });\n'), files: ['tests/suite-orpheline.js'],
    expect: { code: 1, says: ['suite-orpheline.js est dans tests/ mais tests/loader.js ne la charge pas'] }
  },
  {
    name: 'une suite retirée de loader.js (le fichier reste sur le disque) → échec', args: ['--charger-seulement'],
    files: ['tests/loader.js'], mutate: () => write('tests/loader.js', read('tests/loader.js').replace("  await loadScript('suite-source-guard.js');\n", '')),
    expect: { code: 1, says: ['suite-source-guard.js est dans tests/ mais tests/loader.js ne la charge pas', 'n\'est plus chargée du tout'] }
  },
  {
    name: 'un test RETIRÉ d\'une suite (plancher) → échec, avec le nombre attendu et la commande pour le retirer exprès', args: ['--charger-seulement'],
    files: ['tests/suite-undo.js'], mutate: () => { const text = read('tests/suite-undo.js'); const at = text.indexOf("\n    it("); if (at < 0) throw new Error('aucun it( trouvé dans suite-undo.js'); const end = text.indexOf("\n    });\n", at); write('tests/suite-undo.js', text.slice(0, at) + text.slice(end + "\n    });".length)); },
    expect: { code: 1, says: ['suite-undo.js ne donne plus que', 'au lieu de', '--ecrire-plancher'] }
  },
  {
    name: 'le plancher SUPPRIMÉ ne désarme pas le filet → échec', args: ['--charger-seulement'],
    files: ['tests/plancher-tests.json'], mutate: () => fs.rmSync(inCopy('tests/plancher-tests.json')),
    expect: { code: 1, says: ['plancher-tests.json manque'] }
  },
  {
    name: 'un test AJOUTÉ à une suite ne demande rien (le plancher monte sans geste)', args: ['--charger-seulement'],
    files: ['tests/suite-undo.js'], mutate: () => write('tests/suite-undo.js', read('tests/suite-undo.js') + '\ndescribe("ajout", function () { it("un de plus", function () {}); });\n'),
    expect: { code: 0, says: ['Filet tenu'] }
  },
  {
    name: 'un filtre --only qui ne trouve aucune suite → échec (avant : « 0/0 tests passés », code 0)', args: ['--only=aucune suite ne porte ce nom-là'],
    expect: { code: 1, says: ['ne correspond à aucune suite'] }
  },
  {
    name: 'un script introuvable dans loader.js → échec TOUT DE SUITE, sans attendre 7 minutes', args: ['--charger-seulement'],
    files: ['tests/loader.js'], mutate: () => write('tests/loader.js', read('tests/loader.js').replace("await loadScript('suite-source-guard.js');", "await loadScript('suite-qui-n-existe-pas.js');")),
    expect: { code: 1, says: ['Le chargeur de tests (tests/loader.js) a échoué', 'suite-qui-n-existe-pas.js'], within: 90 }
  },
];

// ── Des vérifications sans navigateur sur les fonctions du filet ───────────────────────────────────────────────────────────────────────────────────────
function unit() {
  const problems = [];
  const eq = (got, want, label) => { if (JSON.stringify(got) !== JSON.stringify(want)) problems.push(`${label} : attendu ${JSON.stringify(want)}, obtenu ${JSON.stringify(got)}`); };
  const report = tests => ({ files: [{ file: 'harness.js?run=1', tests: 0, errors: [] }, { file: 'suite-a.js?run=1', tests, errors: [] }] });
  eq(filet.checkFloor(report(5), { fichiers: { 'suite-a.js': 5 } }), [], 'plancher atteint');
  eq(filet.checkFloor(report(9), { fichiers: { 'suite-a.js': 5 } }), [], 'plancher dépassé (tests ajoutés)');
  eq(filet.checkFloor(report(4), { fichiers: { 'suite-a.js': 5 } }).length, 1, 'un test de moins');
  eq(filet.checkFloor(report(5), { fichiers: { 'suite-a.js': 5, 'suite-b.js': 3 } }).length, 1, 'une suite du plancher plus chargée');
  eq(filet.checkFloor(report(5), { fichiers: {} }).length, 1, 'plancher vide = problème');
  eq(filet.checkFloor(report(5), null).length, 1, 'plancher absent = problème');
  eq(filet.checkLoading({ files: [] }, []).length, 1, 'rapport vide');
  eq(filet.checkLoading(report(2), ['suite-a.js', 'suite-b.js']).length, 1, 'suite du disque non chargée');
  eq(filet.verify({ report: report(2), onDisk: ['suite-a.js'], floor: { fichiers: { 'suite-a.js': 2 } }, only: '', ran: 0 }).length, 1, '0 test joué sans filtre');
  eq(filet.verify({ report: report(2), onDisk: ['suite-a.js'], floor: { fichiers: { 'suite-a.js': 2 } }, only: 'x', ran: 0 }).length, 1, '0 test joué avec un filtre');
  eq(filet.verify({ report: report(2), onDisk: ['suite-a.js'], floor: { fichiers: { 'suite-a.js': 99 } }, only: 'x', ran: 1 }), [], 'le plancher ne s\'applique pas sous --only');
  eq(filet.verify({ report: report(2), onDisk: ['suite-a.js'], floor: { fichiers: { 'suite-a.js': 2 } }, only: '', ran: null }), [], 'rien joué exprès (--charger-seulement) : pas de problème de « 0 test »');
  // Le plancher du dépôt lui-même : bien formé, une suite par fichier du disque.
  const floor = filet.readFloor(path.join(ROOT, 'tests/plancher-tests.json'));
  eq(!!floor && Object.keys(floor.fichiers).length > 150, true, 'tests/plancher-tests.json se lit et couvre plus de 150 suites');
  eq(filet.suitesOnDisk(path.join(ROOT, 'tests')).filter(name => !(floor && name in floor.fichiers)), [], 'chaque tests/suite-*.js est au plancher (sinon : node tests/run-headless.js --ecrire-plancher)');
  return problems;
}

// ── Jeu ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
let failed = 0;
const say = (ok, text) => { if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${text}`); };

unit().forEach(problem => say(false, `fonctions du filet : ${problem}`));
say(!failed, 'fonctions du filet (plancher, chargement, filtre, fichiers oubliés) : toutes les vérifications sans navigateur tiennent');

for (const testCase of CASES) {
  (testCase.files || []).forEach(file => { if (fs.existsSync(path.join(ROOT, file))) restore(file); });
  if (testCase.mutate) testCase.mutate();
  const started = Date.now();
  const { code, out } = run(testCase.args);
  const seconds = (Date.now() - started) / 1000;
  (testCase.files || []).forEach(file => { if (fs.existsSync(path.join(ROOT, file))) restore(file); else fs.rmSync(inCopy(file), { force: true }); });
  const miss = [];
  if (code !== testCase.expect.code) miss.push(`code ${code} au lieu de ${testCase.expect.code}`);
  (testCase.expect.says || []).forEach(text => { if (!out.includes(text)) miss.push(`le message ne dit pas « ${text} »`); });
  (testCase.expect.saysNot || []).forEach(text => { if (out.includes(text)) miss.push(`le message dit « ${text} » à tort`); });
  if (testCase.expect.within && seconds > testCase.expect.within) miss.push(`${Math.round(seconds)} s au lieu de moins de ${testCase.expect.within} s`);
  say(!miss.length, `${testCase.name}${miss.length ? ' — ' + miss.join(' ; ') : ''}`);
  if (miss.length || VERBOSE) console.log(out.split('\n').map(line => '    ' + line).join('\n').slice(0, 3000));
}

console.log(failed ? `\n✗ ${failed} contrôle(s) du filet en échec : le lanceur de tests peut dire « vert » sur des suites disparues.` : `\nLe filet tient : ${CASES.length} mutations attrapées, témoins verts.`);
process.exitCode = failed ? 1 : 0;
