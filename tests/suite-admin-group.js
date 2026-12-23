/**
 * Non-regression suite : Administratif regroupé (js/core/admin-group.js, 23/12/2026) — une entrée dans l'en-tête, et dans la barre des trois pages « Notifications | Conventions | Installation »
 * puis « Équipe | Moi ». Règle testée depuis CHACUNE des trois pages et pour CHAQUE bouton, jamais pour un seul trajet ; la navigation n'écrit rien dans Grist.
 */
(function () {
  'use strict';
  const G = () => window.AdminGroup, app = () => window.SuiviApp, byId = id => document.getElementById(id);
  const ADMIN = 'view-administratif', INSTALL = 'view-installation-fonds', MINE = 'view-todo';
  const visible = () => Array.from(document.querySelectorAll('.view')).filter(view => !view.classList.contains('hidden')).map(view => view.id);
  const header = () => Array.from(document.querySelectorAll('.nav-btn.active')).map(btn => btn.dataset.view);
  const entry = () => document.querySelector(`.nav-btn[data-view="${ADMIN}"]`);
  const button = goal => document.querySelector(`.view:not(.hidden) [data-group-go="${goal}"]`);
  const stage = () => { const view = byId(visible()[0]), on = view.querySelector('[role="tab"][aria-selected="true"]'); return on.textContent.trim(); };
  const who = () => button('team').parentElement.querySelector('[aria-pressed="true"]').textContent.trim();
  const place = () => `${visible().join()} · ${stage()} · ${who()}`;
  // Le trajet d'une personne vers chacune des six cases (étape × équipe ou moi).
  const STAGES = { notif: 'Notifications', conv: 'Conventions', install: 'Installation' };
  const placeOf = (kind, mine) => `${mine ? MINE : kind === 'install' ? INSTALL : ADMIN} · ${STAGES[kind]} · ${mine ? 'Moi' : 'Équipe'}`;
  function stageButton(kind) { return Array.from(byId(visible()[0]).querySelectorAll('[role="tab"]')).find(tab => tab.textContent.trim() === STAGES[kind]); }

  async function withPages(run) {
    const saved = Array.from(document.querySelectorAll('.view')).map(view => [view, view.className]), active = Array.from(document.querySelectorAll('.nav-btn')).map(btn => btn.classList.contains('active'));
    window.__mockSetTable('Preferences_Widget', { id: [1], Email_utilisateur: [''] });
    Object.entries(await window.CoreGrist.loadAllTables()).forEach(([name, data]) => window.CoreState.setTable(name, data));
    await app().initializeApp(); // branche l'en-tête (une seule fois, quel que soit l'ordre des suites)
    window.CoreUtils.storageRemove(G().MEMORY);
    app().goToView(ADMIN); window.renderAdministratif(); window.renderInstallation(); window.renderTodo();
    document.querySelector('[data-admin-tab="notif"]').click(); document.querySelector('[data-todo-tab="notif"]').click();
    try { await run(); }
    finally { saved.forEach(([view, name]) => { view.className = name; }); document.querySelectorAll('.nav-btn').forEach((btn, i) => btn.classList.toggle('active', active[i])); window.CoreUtils.storageRemove(G().MEMORY); app().resetLastView(); }
  }

  describe('Administratif regroupé (une entrée, trois étapes, Équipe ou Moi)', function () {
    it('la vraie page : plus d\'entrée « Installation » ni « To Do » dans l\'en-tête, et la même rangée, dans le même ordre, en tête des trois barres', async function () {
      const doc = new DOMParser().parseFromString(await (await fetch('../index.html', { cache: 'no-store' })).text(), 'text/html');
      const names = Array.from(doc.querySelectorAll('.nav .nav-btn')).map(el => el.dataset.view);
      assertFalse(names.includes(INSTALL) || names.includes(MINE)); assertTrue(names.includes(ADMIN));
      G().VIEWS.forEach(id => {
        const bar = doc.querySelector(`#${id} .project-filters`), groups = Array.from(bar.children).slice(0, 2);
        assertDeepEqual(groups.map(group => Array.from(group.querySelectorAll('button')).map(el => el.textContent.trim())), [['Notifications', 'Conventions', 'Installation'], ['Équipe', 'Moi']], id);
        assertDeepEqual(groups.map(group => group.querySelectorAll('.is-active').length), [1, 1], `${id} : un seul en cours par rangée`);
      });
    });

    it('depuis chacune des six cases, chaque bouton mène à la bonne : l\'étape reste quand on change d\'équipe à moi, l\'équipe reste quand on change d\'étape ; l\'en-tête reste sur Administratif', async function () {
      await withPages(async () => {
        const cases = Object.keys(STAGES).flatMap(kind => [[kind, false], [kind, true]]);
        const goTo = (kind, mine) => { button(mine ? 'mine' : 'team').click(); stageButton(kind).click(); };
        for (const [kind, mine] of cases) {
          for (const next of Object.keys(STAGES)) { goTo(kind, mine); assertEqual(place(), placeOf(kind, mine)); stageButton(next).click(); assertEqual(place(), placeOf(next, mine), `${placeOf(kind, mine)} → ${next}`); assertDeepEqual(header(), [ADMIN]); }
          for (const other of [true, false]) { goTo(kind, mine); button(other ? 'mine' : 'team').click(); assertEqual(place(), placeOf(kind, other), `${placeOf(kind, mine)} → ${other ? 'Moi' : 'Équipe'}`); assertDeepEqual(header(), [ADMIN]); }
        }
      });
    });

    it('l\'en-tête ramène à la dernière page du groupe, et y rester ne change rien ; rien n\'est écrit dans Grist', async function () {
      await withPages(async () => {
        const writes = () => window.__TEST_CALLS__.filter(call => ['AddRecord', 'UpdateRecord', 'RemoveRecord', 'BulkUpdateRecord'].includes(call.type) && call.table !== 'Preferences_Widget').length, before = writes();
        for (const goal of [INSTALL, MINE, ADMIN]) {
          app().goToView(goal); app().goToView('view-projects'); await wait(0);
          G().remember(goal);
          assertDeepEqual(header(), ['view-projects']);
          entry().click(); assertDeepEqual(visible(), [goal], goal); assertDeepEqual(header(), [ADMIN]);
          entry().click(); assertDeepEqual(visible(), [goal], 'déjà dedans : on y reste');
        }
        assertEqual(writes(), before);
      });
    });

    it('nouvel onglet : chaque bouton dit la page et l\'onglet où il mène, et ce sont ceux du clic simple', async function () {
      await withPages(async () => {
        for (const id of G().VIEWS) for (const goal of ['notif', 'conv', 'install', 'team', 'mine']) {
          app().goToView(id);
          const el = button(goal); if (!el) continue;
          const target = window.NewTab.targetOf(el); assertTrue(!!target, `${id} ${goal}`); assertTrue(el.matches(window.NewTab.controlSelector()));
          el.click();
          assertDeepEqual(visible(), [target.view], `${id} ${goal}`);
          Object.entries(target.tabs).forEach(([attr, value]) => assertEqual(byId(target.view).querySelector(`[${attr}="${value}"]`).getAttribute('aria-selected'), 'true', `${id} ${goal}`));
        }
      });
    });

    it('de 1 000 à 1 366 px, les trois barres et celle de Projets tiennent sur une ligne, filtre posé et alerte comprise : rien ne sort, « Programme », « Instance » et chaque bouton se lisent en entier', async function () {
      const doc = new DOMParser().parseFromString(await (await fetch('../index.html', { cache: 'no-store' })).text(), 'text/html');
      const bars = ['view-projects', ...G().VIEWS].map(id => { const bar = doc.querySelector(`#${id} .project-filters`); bar.querySelectorAll('.filter-reset').forEach(el => { el.hidden = false; }); bar.querySelectorAll('.install-lieu-count').forEach(el => { el.textContent = '188'; }); return `<section id="${id}" class="view">${bar.outerHTML.replace(/<\/div>$/, '<button type="button" class="access-flag"><svg width="16" height="16"></svg></button></div>')}</section>`; });
      const sheets = ['css/fonts.css', 'style.css', 'kanban.css', 'css/administratif.css', 'css/installation.css', 'css/todo.css', 'css/access.css'];
      const frame = document.createElement('iframe'); frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:absolute;left:0;top:0;width:1280px;height:500px;border:0;visibility:hidden;pointer-events:none';
      frame.srcdoc = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">${sheets.map(href => `<link rel="stylesheet" href="../${href}">`).join('')}</head><body><div id="main-container" class="container">${bars.join('')}</div></body></html>`;
      document.body.appendChild(frame);
      try {
        await new Promise(resolve => { frame.addEventListener('load', resolve, { once: true }); });
        const inner = frame.contentDocument, pen = inner.createElement('canvas').getContext('2d');
        await Promise.all([500, 700].map(weight => inner.fonts.load(`${weight} 13px Manrope`))); await inner.fonts.ready;
        for (let width = 1000; width <= 1366; width += 6) {
          frame.style.width = `${width}px`;
          inner.querySelectorAll('.project-filters').forEach(bar => {
            const box = bar.getBoundingClientRect(), where = `${width} px, ${bar.parentElement.id}`, parts = Array.from(bar.children).filter(el => el.getClientRects().length);
            assertTrue(box.height <= 62, `${where} : ${Math.round(box.height)} px de haut`);
            assertTrue(parts.every(el => el.getBoundingClientRect().right <= box.right - 8), `${where} : un élément sort de la barre`);
            bar.querySelectorAll('.filter-combo input').forEach(field => { const css = frame.contentWindow.getComputedStyle(field); pen.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`; assertTrue(pen.measureText(field.placeholder).width <= field.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight), `${where} : « ${field.placeholder} » coupé`); });
            bar.querySelectorAll('.admin-tab').forEach(tab => assertTrue(tab.scrollWidth <= tab.clientWidth + 1 && tab.getBoundingClientRect().height <= 32, `${where} : « ${tab.textContent} »`));
          });
        }
      } finally { frame.remove(); }
    });

    it('un projet invité depuis sa fiche (« Où en est-il ») et la flèche « précédent » ouvrent la page demandée, pas la dernière du groupe', async function () {
      await withPages(async () => {
        G().remember(MINE); app().goToView('view-projects');
        window.ProjectFocus.open('conv', 10); assertDeepEqual(visible(), [ADMIN]); assertDeepEqual(header(), [ADMIN]);
        G().remember(MINE); app().goToView('view-projects');
        window.ProjectFocus.open('install', 10); assertDeepEqual(visible(), [INSTALL]);
        window.ProjectFocus.clear();
      });
    });
  });
})();
