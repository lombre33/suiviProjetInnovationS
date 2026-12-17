/**
 * Le filet du lanceur de tests : « vert » ne veut jamais dire « une partie des tests n'a pas tourné » (constat E2 de l'audit du 15/12/2026).
 *
 * Avant, `node tests/run-headless.js` ne comptait que les tests qui s'étaient enregistrés : une suite qui levait une erreur en route (même à sa première ligne) disparaissait en silence,
 * le lanceur affichait « 7/7 tests passés » au lieu de 12, code 0 ; un filtre qui ne trouvait rien affichait « 0/0 », code 0. Le cas s'était déjà produit (7 tests de suite-structure-compare
 * ne tournaient plus depuis f730463) : un garde-fou financier peut cesser de tourner sans que la CI le dise.
 *
 * Ce module (Node, sans dépendance) lit le RAPPORT DE CHARGEMENT que tests/loader.js dresse dans la page (`window.__LOAD_REPORT__` : pour chaque script, les erreurs levées pendant son
 * chargement et le nombre de tests enregistrés) et le compare à trois références :
 *   1. aucune erreur au chargement d'aucun script, aucune suite sans test ;
 *   2. les fichiers `tests/suite-*.js` présents sur le disque sont TOUS chargés par tests/loader.js (une suite oubliée du chargeur ne tournerait jamais) ;
 *   3. le PLANCHER (tests/plancher-tests.json) : pour chaque fichier, le nombre de tests qu'il donnait la dernière fois ; un fichier qui en donne moins, ou qui n'est plus chargé, échoue.
 *      Ajouter des tests ne demande rien. En retirer exprès : `node tests/run-headless.js --ecrire-plancher` réécrit le plancher, le changement se relit dans le commit.
 * Le plancher ne s'applique pas sous `--only` (un filtre ne rejoue qu'une partie des suites) ; le chargement, lui, est toujours contrôlé.
 *
 * Fonctions pures : elles prennent le rapport et la liste des fichiers du disque, rendent une liste de phrases (vide = rien à dire) ; tests/run-filet-test.js les éprouve de bout en bout.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const PLANCHER_FILE = path.join(__dirname, 'plancher-tests.json');
const base = file => String(file || '').split('?')[0].split('/').pop();
const isSuite = file => /^suite-.+\.js$/.test(base(file));

// Les fichiers de suites présents sur le disque (tests/suite-*.js).
function suitesOnDisk(dir) {
  return fs.readdirSync(dir || __dirname).filter(name => /^suite-.+\.js$/.test(name)).sort();
}

// Nombre de tests donnés par chaque fichier de suite chargé : { 'suite-x.js': 12, … }.
function countsByFile(report) {
  const counts = {};
  ((report && report.files) || []).forEach(file => { if (isSuite(file.file)) counts[base(file.file)] = (counts[base(file.file)] || 0) + (file.tests || 0); });
  return counts;
}

// 1 et 2 : ce que le chargement dit, et ce que le disque contient.
function checkLoading(report, onDisk) {
  const problems = [];
  const files = (report && report.files) || [];
  if (!files.length) return ['le rapport de chargement est vide : tests/loader.js n\'a chargé aucun script, aucun test n\'a pu tourner'];
  files.forEach(file => {
    const name = base(file.file);
    if (file.missing) problems.push(`${name} : script introuvable (404), ses tests ne tournent pas`);
    (file.errors || []).forEach(message => problems.push(`${name} a levé une erreur en se chargeant, ses tests ne tournent pas (tous ou en partie) : ${message}`));
    if (isSuite(file.file) && !file.missing && !(file.tests > 0)) problems.push(`${name} n'a enregistré aucun test (aucun describe/it : fichier vide, ou tout est en commentaire)`);
  });
  const loaded = new Set(files.map(file => base(file.file)));
  (onDisk || []).forEach(name => { if (!loaded.has(name)) problems.push(`${name} est dans tests/ mais tests/loader.js ne la charge pas : elle ne tournerait jamais (ajoute son await loadScript dans loader.js)`); });
  return problems;
}

// 3 : le plancher, fichier par fichier.
function readFloor(file) {
  try { return JSON.parse(fs.readFileSync(file || PLANCHER_FILE, 'utf8')); } catch (err) { return null; }
}
function checkFloor(report, floor) {
  if (!floor || !floor.fichiers || !Object.keys(floor.fichiers).length) return ['tests/plancher-tests.json manque ou est vide : sans lui, une suite perdue ne se verrait pas (node tests/run-headless.js --ecrire-plancher le recrée)'];
  const counts = countsByFile(report);
  const problems = [];
  Object.keys(floor.fichiers).sort().forEach(name => {
    const wanted = floor.fichiers[name], got = counts[name];
    if (got === undefined) problems.push(`${name} donnait ${wanted} test(s) et n'est plus chargée du tout (retirée exprès ? node tests/run-headless.js --ecrire-plancher)`);
    else if (got < wanted) problems.push(`${name} ne donne plus que ${got} test(s) au lieu de ${wanted} : des tests ont disparu (retirés exprès ? node tests/run-headless.js --ecrire-plancher)`);
  });
  return problems;
}

// Le texte du plancher : une ligne par fichier (deux fils qui ajoutent chacun une suite ne se gênent pas dans git).
function floorText(report) {
  const counts = countsByFile(report);
  const lines = Object.keys(counts).sort().map(name => `    ${JSON.stringify(name)}: ${counts[name]}`);
  return '{\n  "_": "Plancher de tests par suite (tests/filet.js) : un fichier qui donne MOINS de tests que ce nombre, ou qui n\'est plus chargé, fait échouer node tests/run-headless.js. Ajouter des tests ne demande rien ; en retirer exprès : node tests/run-headless.js --ecrire-plancher.",\n  "fichiers": {\n' +
    lines.join(',\n') + '\n  }\n}\n';
}
function writeFloor(report, file) {
  fs.writeFileSync(file || PLANCHER_FILE, floorText(report));
}

/**
 * Tout contrôler d'un coup. `only` : le filtre demandé (texte), `ran` : nombre de tests réellement joués (null : rien n'a été joué exprès, --charger-seulement).
 * Rend la liste des phrases à afficher (vide = le filet tient).
 */
function verify({ report, onDisk, floor, only, ran }) {
  const problems = checkLoading(report, onDisk);
  if (!only) problems.push(...checkFloor(report, floor));
  if (ran !== null && !(ran > 0)) problems.push(only ? `le filtre --only="${only}" ne correspond à aucune suite : 0 test joué n'est pas un succès` : '0 test joué : un lanceur qui ne teste rien n\'est pas vert');
  return problems;
}

module.exports = { PLANCHER_FILE, base, isSuite, suitesOnDisk, countsByFile, checkLoading, checkFloor, readFloor, floorText, writeFloor, verify };
