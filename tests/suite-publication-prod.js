/**
 * Non-regression suite : la mise en ligne n'arrive que sur CI verte (audit du 15/12/2026, constat E3 « main est la production, sans barrière »).
 *
 * Avant, GitHub Pages servait la branche `main` : le widget en service changeait dans la minute qui suivait chaque push, que la CI soit verte ou rouge (elle ne tourne qu'APRÈS le push).
 * Maintenant Pages sert la branche `prod` (réglage fait une fois par le propriétaire, docs/publication.md), et le job `publier` de .github/workflows/tests.yml est le SEUL à la faire avancer,
 * au commit exact qu'il vient de tester, une fois TOUS les autres jobs verts.
 *
 * Ces tests relisent le workflow tel quel (le fichier que GitHub exécute) et refusent tout ce qui rouvrirait la voie : un job de test que `publier` n'attend pas, une poussée forcée,
 * une autre étape qui pousse, une mise en ligne depuis une branche ou une pull request, des droits d'écriture donnés aux jobs de test.
 */
(function () {
  'use strict';

  const load = async () => (await (await fetch('../.github/workflows/tests.yml', { cache: 'no-store' })).text());

  // Découpe `jobs:` en blocs { name, lines } : une clé à 2 espaces d'indentation ouvre un job, jusqu'à la clé suivante.
  function jobsOf(text) {
    const lines = text.split('\n');
    const start = lines.findIndex(line => /^jobs:\s*$/.test(line));
    if (start < 0) return [];
    const jobs = [];
    for (let i = start + 1; i < lines.length; i++) {
      const open = lines[i].match(/^ {2}([A-Za-z0-9_-]+):\s*$/);
      if (open) jobs.push({ name: open[1], lines: [] });
      else if (jobs.length) jobs[jobs.length - 1].lines.push(lines[i]);
    }
    return jobs.map(job => Object.assign(job, { text: job.lines.join('\n') }));
  }
  const scalar = (job, key) => { const hit = job.lines.map(line => line.match(new RegExp('^ {4}' + key + ':\\s*(.+?)\\s*$'))).find(Boolean); return hit ? hit[1] : null; };

  describe('Mise en ligne : prod n\'avance que sur CI verte (.github/workflows/tests.yml, E3)', function () {
    it('le workflow a un job « publier » en plus des jobs de test', async function () {
      const jobs = jobsOf(await load());
      assertTrue(jobs.length >= 3, `au moins trois jobs (${jobs.map(job => job.name).join(', ')})`);
      assertTrue(jobs.some(job => job.name === 'publier'), 'job « publier »');
      assertTrue(jobs.some(job => job.name === 'headless-suite') && jobs.some(job => job.name === 'parcours'), 'les deux jobs de test d\'origine sont là');
    });

    it('« publier » attend TOUS les autres jobs (une étape de test ajoutée plus tard doit aussi être verte avant la mise en ligne)', async function () {
      const jobs = jobsOf(await load());
      const publier = jobs.find(job => job.name === 'publier');
      const needs = (scalar(publier, 'needs') || '').replace(/[\[\]\s]/g, '').split(',').filter(Boolean);
      const others = jobs.filter(job => job.name !== 'publier').map(job => job.name).sort();
      assertDeepEqual(needs.slice().sort(), others, 'needs de « publier » = tous les autres jobs');
      assertFalse(/always\(\)|failure\(\)|cancelled\(\)|!\s*success/.test(publier.text), 'jamais de condition qui s\'exécute malgré un job rouge ou annulé');
    });

    it('« publier » ne tourne que pour un push sur main (jamais une pull request, une autre branche ou un lancement manuel)', async function () {
      const publier = jobsOf(await load()).find(job => job.name === 'publier');
      const condition = scalar(publier, 'if') || '';
      assertIncludes(condition, "github.event_name == 'push'");
      assertIncludes(condition, "github.ref == 'refs/heads/main'");
      assertFalse(/\|\|/.test(condition), 'aucune alternative « ou » qui ouvrirait un autre cas');
    });

    it('seul « publier » pousse, et il pousse le commit TESTÉ ($GITHUB_SHA) sur prod, jamais de force, jamais main', async function () {
      const jobs = jobsOf(await load());
      jobs.filter(job => job.name !== 'publier').forEach(job => assertFalse(/git push|gh api[^\n]*-X (POST|PUT|PATCH|DELETE)/.test(job.text), `« ${job.name} » ne pousse ni n'écrit rien`));
      const publier = jobs.find(job => job.name === 'publier');
      const pushes = publier.text.split('\n').filter(line => /git push/.test(line) && !/^\s*#/.test(line));
      assertEqual(pushes.length, 1, 'une seule commande git push');
      assertIncludes(pushes[0], 'refs/heads/prod');
      assertTrue(/"\$tested:refs\/heads\/prod"/.test(pushes[0]) && /tested="\$GITHUB_SHA"/.test(publier.text), 'le commit poussé est celui que le workflow a testé');
      assertFalse(/--force|--force-with-lease|\s-f\s|\+refs|\+\$/.test(pushes[0]), 'aucune poussée forcée : prod ne fait qu\'avancer');
      assertFalse(/refs\/heads\/main/.test(pushes[0]), 'jamais de poussée sur main');
    });

    it('« publier » ne recule jamais et refuse un historique qui a divergé (une CI plus lente finie après une plus récente ne ramène pas prod en arrière)', async function () {
      const publier = jobsOf(await load()).find(job => job.name === 'publier');
      assertTrue(/merge-base --is-ancestor "\$tested" "\$online"/.test(publier.text), 'déjà plus avancée : on ne fait rien');
      assertTrue(/merge-base --is-ancestor "\$online" "\$tested"/.test(publier.text), 'prod doit être un ancêtre du commit testé');
      assertTrue(/exit 1/.test(publier.text) && /::error::/.test(publier.text), 'historique divergent : échec bruyant');
      assertTrue(/concurrency:\s*\n\s+group: mise-en-ligne-prod\s*\n\s+cancel-in-progress: false/.test(publier.text), 'deux mises en ligne ne se chevauchent pas, aucune n\'est annulée en route');
      assertTrue(/fetch-depth: 0/.test(publier.text), 'l\'historique complet est là pour comparer prod et le commit testé');
    });

    it('les droits d\'écriture ne sont donnés qu\'à « publier » : les jobs de test restent en lecture seule', async function () {
      const jobs = jobsOf(await load());
      jobs.filter(job => job.name !== 'publier').forEach(job => assertFalse(/write/.test(job.text.replace(/^\s*#.*$/gm, '')), `« ${job.name} » n'a aucun droit d'écriture`));
      const publier = jobs.find(job => job.name === 'publier');
      assertTrue(/contents:\s*write/.test(publier.text), 'publier peut pousser');
      assertDeepEqual((await load()).split('\n').filter(line => /^permissions:/.test(line)), [], 'aucun droit d\'écriture global au workflow');
    });

    it('le document explique le réglage à faire une fois (Pages → branche prod) et comment revenir en arrière', async function () {
      const doc = await (await fetch('../docs/publication.md', { cache: 'no-store' })).text();
      ['Settings', 'Pages', 'prod', 'main', 'revert', 'tests.yml'].forEach(word => assertIncludes(doc, word, 'docs/publication.md'));
    });
  });
}());
