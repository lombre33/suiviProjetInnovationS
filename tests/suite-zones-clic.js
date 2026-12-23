/**
 * Non-regression suite : un bouton se vise et se lit (audit d'interface du 23/12/2026, lot 2, « zones de clic »).
 *
 * Relevé hors Finance et hors Annuaire : 15 sortes de boutons sous 24 px, dont la barre « Relu / Signature / Signé » des conventions (27 × 14 px, on lisait « R… Signat… Sig… ») alors qu'un clic y écrit tout de suite
 * dans Grist. Ici, les VRAIES feuilles de style :
 *   1. la zone qui répond à la souris fait 24 px au moins, même quand le dessin reste plus petit ; la mesure est celle du parcours (`__smallTargets`, règle `cible`), éprouvée sur un bouton trop petit ;
 *   2. les trois mots de la barre de signature sont entiers, à chaque étape et de 1 000 à 1 366 px, et la carte ne grandit pas ;
 *   3. un bouton des Instances à fond plein garde son texte blanc : `.in-root button{color:inherit}` est plus fort qu'une classe seule, le nom de l'instance choisie s'écrivait en noir sur le bleu.
 */
(function () {
  'use strict';

  const SHEETS = ['css/fonts.css', 'style.css', 'kanban.css', 'css/theme.css', 'css/creation-projet.css', 'css/administratif.css', 'css/date-input.css', 'css/duplicates.css', 'css/installation.css', 'css/instances.css'];

  // Un morceau de page dans une iframe à la largeur voulue, avec les vraies feuilles et la vraie police ; elle est au premier plan pour que `elementFromPoint` réponde.
  async function inFrame(width, html, run) {
    const frame = document.createElement('iframe');
    frame.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:640px;border:0;z-index:99999`;
    frame.srcdoc = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">${SHEETS.map(href => `<link rel="stylesheet" href="../${href}">`).join('')}<script src="parcours/audit-dom.js"></` + `script></head><body>${html}</body></html>`;
    document.body.appendChild(frame);
    try {
      await new Promise(resolve => { frame.addEventListener('load', resolve, { once: true }); });
      const doc = frame.contentDocument;
      await Promise.all([400, 700, 800].map(weight => doc.fonts.load(`${weight} 13px Manrope`)));
      await doc.fonts.ready;
      return await run(doc, frame.contentWindow);
    } finally { frame.remove(); }
  }

  describe('Zones de clic — 24 px au moins, mesurées sur ce qui répond à la souris', function () {
    const at = (x, y, html) => `<div style="position:absolute;left:${x}px;top:${y}px">${html}</div>`;

    it('la mesure voit un bouton trop petit, et une zone agrandie par un `::before` invisible', async function () {
      const small = await inFrame(900, '<style>.t{all:unset;font-size:10px;line-height:16px;position:relative;display:block;width:16px;height:16px;background:#ccc}.t.big::before{content:"";position:absolute;inset:-4px}</style>'
        + at(60, 60, '<button class="t">a</button>') + at(160, 60, '<button class="t big">b</button>'), (doc, win) => win.__smallTargets(doc, '').map(hit => `${hit.el.className} ${hit.w}×${hit.h}`));
      assertDeepEqual(small, ['t 16×16'], 'seul le bouton sans zone agrandie est relevé');
    });

    // Chaque bouton est dessiné par sa classe, tel que la page l'écrit.
    const ICON = '<svg width="12" height="12" viewBox="0 0 24 24"><path d="M4 4h16v16H4z"/></svg>';
    const ONES = {
      '« ? » d\'une aide': '<button type="button" class="help-icon" aria-label="Aide">?</button>',
      'croix d\'une référence': '<div class="cp-ref-has-value" style="position:relative;width:200px;height:36px"><button type="button" class="cp-ref-clear">×</button></div>',
      '« Modifier » du projet parent': '<div class="cp-parent-sum"><b>PRJ</b><button type="button">Modifier</button></div>',
      '« Aujourd\'hui » du calendrier': '<button type="button" class="dp-link">Aujourd\'hui</button>',
      'lien du mail de visa': '<button type="button" class="admin-pop-link">Mail de demande de visa</button>',
      'lien d\'un doublon': '<button type="button" class="dup-link">Annuler</button>',
      'pastille Convention d\'une installation': '<div><button type="button" class="install-chip install-chip-convention">Convention</button></div>',
      'nom du projet d\'une installation': '<div><button type="button" class="install-card-identity"><span class="install-acronym">PROJET</span></button></div>',
      'masquer un volet': '<div style="display:flex;width:10px"><button type="button" class="kanban-icon-btn">×</button></div>',
      'flèches d\'un point d\'ordre du jour': `<div class="in-root"><span class="in-updn"><button type="button" class="in-ibtn in-haut">${ICON}</button><button type="button" class="in-ibtn in-bas">${ICON}</button></span></div>`,
      'notes d\'un point': '<div class="in-root"><button type="button" class="in-notetog">n</button></div>',
      'sous-points': '<div class="in-root"><button type="button" class="in-subtog">1</button></div>',
      'tri des invités': '<div class="in-root"><button type="button" class="in-hsort">Personne</button></div>',
      'sous-points du récap': `<div class="in-root"><button type="button" class="in-rcsubt">1${ICON}</button></div>`,
      'programme d\'un point': '<div class="in-root"><div class="in-pprog in-open"><button type="button" class="in-addb in-pgadd">+</button></div></div>'
    };
    Object.entries(ONES).forEach(([name, html]) => it(`${name}`, async function () {
      const found = await inFrame(1100, at(120, 120, html), (doc, win) => ({ n: doc.querySelectorAll('button').length, shown: Array.from(doc.querySelectorAll('button')).every(b => { const r = b.getBoundingClientRect(), top = doc.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!top && b.contains(top); }), small: win.__smallTargets(doc, '').map(hit => `${hit.el.className || 'button'} : ${hit.w} × ${hit.h}`) }));
      assertTrue(found.n > 0 && found.shown, 'le bouton est affiché et répond en son centre (sinon la mesure ne prouverait rien)');
      assertDeepEqual(found.small, [], 'zones de moins de 24 px');
    }));
  });

  describe('Conventions — « Relu / Signature / Signé » en entier, sans agrandir la carte', function () {
    const by = acronym => window.CoreState.getTable('Projets').find(p => p.Acronyme === acronym);
    async function cardHtml(statuses) {
      const tables = await window.CoreGrist.loadAllTables();
      Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
      const project = by('CONVENTIX');
      [project.convention_statut_UB, project.convention_statut_partenaire_1, project.convention_statut_partenaire_2] = statuses;
      window.renderAdministratif();
      document.querySelector('[data-admin-tab="conv"]').click();
      const panel = () => Array.from(document.querySelectorAll('#admin-col-conv .admin-panel')).find(section => section.querySelector(`[data-comment-project="${project.id}"]`));
      const html = panel() && panel().querySelector(`[data-comment-project="${project.id}"]`).closest('.admin-card').outerHTML;
      document.querySelector('[data-admin-tab="notif"]').click();
      return html;
    }
    const STAGES = { 'rien de fait': ['Non relu', 'Non relu', 'Non relu'], 'relu': ['Relu', 'Non relu', 'Relu'], 'en signature': ['en cours de signature', 'Signé', 'Relu'], 'signé': ['Signé', 'Signé', 'Signé'] };
    Object.entries(STAGES).forEach(([name, statuses]) => it(`${name}, trois signataires : mots entiers, 24 px de haut, carte de 86 px, de 1 000 à 1 366 px`, async function () {
      const card = await cardHtml(statuses);
      assertTrue(!!card && /admin-partner-seg/.test(card), 'la carte est dessinée');
      for (const width of [1000, 1100, 1249, 1366]) {
        const m = await inFrame(width, `<div id="main-container" class="container"><section id="view-administratif" class="view"><div id="admin-col-conv"><div class="admin-panel mode-rows"><div class="admin-panel-body mode-rows">${card}</div></div></div></section></div>`, doc => {
          const segs = Array.from(doc.querySelectorAll('.admin-partner-seg')), box = doc.querySelector('.admin-card').getBoundingClientRect(), block = Array.from(doc.querySelectorAll('.admin-partner-segs, .admin-step')).map(el => el.getBoundingClientRect());
          const need = seg => { const range = doc.createRange(); range.selectNodeContents(seg); return range.getBoundingClientRect().width; };
          return { n: segs.length, cut: segs.filter(seg => need(seg) > seg.getBoundingClientRect().width + 0.5).map(seg => seg.textContent), low: segs.filter(seg => seg.getBoundingClientRect().height < 24).length, card: Math.round(box.height), out: block.filter(r => r.bottom > box.bottom || r.top < box.top || r.right > box.right).length };
        });
        assertEqual(m.n, 9, `${width} px : trois barres de trois mots`);
        assertDeepEqual(m.cut, [], `${width} px : mots coupés`);
        assertEqual(m.low, 0, `${width} px : barres de moins de 24 px`);
        assertTrue(m.card <= 86, `${width} px : la carte ne grandit pas (${m.card} px)`);
        assertEqual(m.out, 0, `${width} px : rien ne sort de la carte`);
      }
    }));
  });

  describe('Instances — un bouton à fond plein garde son texte blanc', function () {
    it('chaque classe de css/instances.css qui écrit en blanc, posée sur un bouton, s\'affiche vraiment en blanc', async function () {
      const css = await (await fetch('../css/instances.css', { cache: 'no-store' })).text(), js = await (await fetch('../js/pages/page-instances.js', { cache: 'no-store' })).text();
      const buttons = new Set(Array.from(js.matchAll(/<button[^>]*?class="([a-z][\w -]*)/g)).flatMap(hit => hit[1].trim().split(/\s+/)));
      // Les règles d'UNE classe (préfixée ou non par .in-root), les seules que `.in-root button` peut battre.
      const names = Array.from(css.matchAll(/^(?:\.in-root )?\.in-([\w-]+)\{[^}]*?(?:^|[;{])color:#fff/gm)).map(hit => hit[1]).filter(name => buttons.has(name));
      assertTrue(names.includes('inst-badge') && names.includes('pillbtn'), `classes lues : ${names.join(', ')}`);
      const colours = await inFrame(1100, `<div class="in-root">${names.map(name => `<button type="button" class="in-${name}">${name}</button>`).join('')}</div>`, (doc, win) => Array.from(doc.querySelectorAll('button')).map(button => `${button.className} ${win.getComputedStyle(button).color}`));
      assertDeepEqual(colours.filter(line => !/rgb\(255, 255, 255\)$/.test(line)), [], 'texte qui n\'est pas blanc');
    });
  });
})();
