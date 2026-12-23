/**
 * Non-regression suite : un bouton se vise et se lit (audit d'interface du 23/12/2026, lot 2, « zones de clic »).
 *
 * Relevé hors Finance et hors Annuaire : 15 sortes de boutons sous 24 px, dont la barre « Relu / Signature / Signé » des conventions (27 × 14 px, on lisait « R… Signat… Sig… ») alors qu'un clic y écrit tout de suite
 * dans Grist. Ici, les VRAIES feuilles de style :
 *   1. la zone qui répond à la souris fait 24 px au moins, même quand le dessin reste plus petit ; la mesure est celle du parcours (`__smallTargets`, règle `cible`), éprouvée sur un bouton trop petit ;
 *   2. les trois mots de la barre de signature sont entiers, à chaque étape et de 1 000 à 1 366 px, et la carte ne grandit pas ;
 *   3. un bouton des Instances a la taille, la graisse et la couleur que sa classe écrit : `.in-root button{font:inherit;color:inherit}` battait toute classe seule, 26 sortes de bouton s'affichaient en 13 px maigre et noir ;
 *   4. le bleu plein ne sert qu'à l'action principale : « choisi » est une pilule blanche ou bleu pâle à texte bleu, partout hors des anciennes pages Finance ;
 *   5. un bouton à texte fait 24, 26 (dans une barre d'onglets), 30 ou 36 px de haut, rien d'autre.
 */
(function () {
  'use strict';

  const SHEETS = ['css/fonts.css', 'style.css', 'kanban.css', 'css/theme.css', 'css/creation-projet.css', 'css/administratif.css', 'css/date-input.css', 'css/duplicates.css', 'css/installation.css', 'css/instances.css', 'css/access.css'];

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

  describe('Instances — un bouton a l\'allure que sa classe écrit', function () {
    // Les classes posées sur un bouton par la page, et ce que css/instances.css écrit pour elles dans des règles d'UNE classe (la dernière gagne) : les seules qu'un socle trop fort peut battre.
    async function declared(prop) {
      const css = await (await fetch('../css/instances.css', { cache: 'no-store' })).text(), js = await (await fetch('../js/pages/page-instances.js', { cache: 'no-store' })).text();
      const buttons = new Set(Array.from(js.matchAll(/<button[^>]*?class="([a-z][\w -]*)/g)).flatMap(hit => hit[1].trim().split(/\s+/))), out = new Map();
      Array.from(css.matchAll(/^((?:\.in-[\w-]+,)*\.in-[\w-]+)\{([^}]*)\}/gm)).forEach(([, list, body]) => { const value = (new RegExp(`(?:^|;)${prop}:([^;]+)`).exec(body) || [])[1]; if (value) list.split(',').map(sel => sel.slice(4)).filter(name => buttons.has(name)).forEach(name => out.set(name, value)); });
      return out;
    }
    const drawn = (names, prop) => inFrame(1100, `<div class="in-root">${names.map(name => `<button type="button" class="in-${name}">${name}</button>`).join('')}</div>`, (doc, win) => Array.from(doc.querySelectorAll('button')).map(button => win.getComputedStyle(button).getPropertyValue(prop)));

    ['font-weight', 'font-size'].forEach(prop => it(`${prop} : ce que chaque classe écrit est ce qui s'affiche`, async function () {
      const wanted = await declared(prop), names = Array.from(wanted.keys());
      assertTrue(['inst-badge', 'chip', 'sel', 'pillbtn'].every(name => names.includes(name)), `classes lues : ${names.join(', ')}`);
      const got = await drawn(names, prop);
      assertDeepEqual(names.filter((name, i) => got[i] !== wanted.get(name)).map(name => `${name} : ${wanted.get(name)} écrit, ${got[names.indexOf(name)]} affiché`), []);
    }));

    it('un texte écrit en blanc s\'affiche en blanc', async function () {
      const names = Array.from((await declared('color')).entries()).filter(([, value]) => value === '#fff').map(([name]) => name);
      assertTrue(names.includes('pillbtn'), `classes lues : ${names.join(', ')}`);
      assertDeepEqual((await drawn(names, 'color')).map((colour, i) => `${names[i]} ${colour}`).filter(line => !/rgb\(255, 255, 255\)$/.test(line)), []);
    });
  });

  describe('Un seul langage de boutons, hors des anciennes pages Finance', function () {
    // Toutes les règles des feuilles de style de ces pages : { sel, body }.
    const PAGES = ['style.css', 'kanban.css', 'css/administratif.css', 'css/installation.css', 'css/todo.css', 'css/instances.css', 'css/creation-projet.css', 'css/access.css', 'css/duplicates.css', 'css/finance-v2.css'];
    const rules = async () => (await Promise.all(PAGES.map(async href => { const css = (await (await fetch(`../${href}`, { cache: 'no-store' })).text()).replace(/\/\*[\s\S]*?\*\//g, ''); return Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g)).flatMap(([, list, body]) => list.split(/,(?![^(]*\))/).map(sel => ({ href, sel: sel.trim(), body }))); }))).flat();
    // Exceptions, chacune avec sa raison.
    const BLUE_OK = {
      '.cp-chip.active': 'fenêtres : refaites avec leur gabarit unique (maquette du 23/12/2026, réponse attendue)', '.cp-seg button[aria-pressed="true"]': 'fenêtres : idem', '.cp-dot.active': 'fenêtres : idem',
      '.admin-partner-segs[data-level="1"] .is-on': 'étape « Relu » faite, pas un choix', '.fv-ck[aria-pressed="true"] i': 'case à cocher : la case, pas le bouton',
      '.in-togg.in-on .in-box': 'case d\'un interrupteur : la case, pas le bouton',
      '.in-grow .in-dispo .in-ib.in-on': 'créneau d\'un invité : bleu = présence prévue (14/12/2026)',
      '.in-grow .in-seg-prevu button.in-on.in-ok': 'réponse d\'un invité : bleu = présence prévue (14/12/2026)',
      '.in-chip.in-current .in-chip-n': 'numéro de l\'étape en cours, pas l\'étape choisie'
    };

    const OLD_FINANCE = /^:is\(#view-dashboard|^#view-(?:import|controle|ope)|^\.subnav-fin /; // inchangées tant que la Finance V2 ne les remplace pas
    it('« choisi » n\'est jamais écrit sur un fond bleu plein', async function () {
      const chosen = /\.(?:is-on|is-active|is-selected|in-on|in-sel-on|in-current|active)(?![\w-])|aria-(?:checked|selected|pressed)="?true|inst-badge/, blue = /background(?:-color)?:\s*(?:var\(--accent(?:-h|-hover)?[,)]|var\(--bg-2f6fed|#2f6fed|#2558c4)/i;
      const all = await rules(), hits = all.filter(rule => chosen.test(rule.sel) && blue.test(rule.body) && !/::|:hover/.test(rule.sel) && !OLD_FINANCE.test(rule.sel)).map(rule => rule.sel);
      assertTrue(all.length > 1500, `${all.length} règles lues`);
      assertDeepEqual(hits.filter(sel => !BLUE_OK[sel]), [], 'bleu plein pour dire « choisi » : prendre --accent-soft et --accent-hover-ink');
    });

    it('un bouton à texte fait 24, 26, 30 ou 36 px de haut', async function () {
      const html = '<div class="in-root"><button class="in-inst-badge">a</button><button class="in-inst-opt">a</button><button class="in-sel">a</button><button class="in-tp">a</button><button class="in-chip">a</button><button class="in-tchip">a</button><button class="in-pillbtn">a</button><span class="in-seg"><button>a</button></span></div>'
        + '<button class="btn">a</button><button class="admin-tab">a</button><button class="admin-advance-btn">a</button><div class="mode-rows"><button class="admin-advance-btn">a</button></div><button class="admin-pop-btn">a</button><button class="admin-transmit-btn">a</button><button class="admin-file-name">a</button><button class="install-lieu-btn">a</button><button class="kanban-lane-btn">a</button><button class="kanban-restore-chip">a</button><button class="access-badge">6</button>';
      const heights = await inFrame(1100, html, doc => Array.from(doc.querySelectorAll('button')).map(button => `${button.className || 'in-seg'} ${button.getBoundingClientRect().height}`));
      assertDeepEqual(heights.filter(line => !/ (24|26|30|36)$/.test(line)), [], 'hauteurs hors des quatre tailles');
    });
  });
})();
