/**
 * Non-regression suite : un N° OPE, un montant ou un acronyme se copie en un geste, partout dans le widget (js/core/copy-value.js) — 10/12/2026.
 *
 * Antoine (10/12) : « j'ai besoin de pouvoir copier-coller facilement les numéros d'OPE, les montants et les acronymes, soit tu me laisses sélectionner à la souris, soit une très discrète icône de copie ».
 * Les références sont des boutons (un navigateur ne sélectionne pas leur texte) : une puce « copier » UNIQUE, partagée, apparaît à côté de la valeur survolée ; Ctrl+C en survolant copie aussi.
 *
 * Règle générale : la valeur est reconnue à ce qu'elle EST (un N° OPE, un montant exact, un bouton qui ouvre un projet), pas à la page qui l'affiche. Le balayage lit donc CHAQUE page, relève avec ses propres
 * critères (indépendants du module) tout N° OPE, montant exact et acronyme de projet affiché, et exige que chacun donne sa puce avec la bonne valeur ; il compte ce qu'il a vérifié (jamais un balayage vide).
 */
(function () {
  'use strict';

  const CC = () => window.CoreCopy;
  const visible = el => !!el && !el.closest('[hidden], .hidden, .cp-hidden');
  const over = el => el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: true }));
  const fake = html => { const box = document.createElement('div'); box.id = 'copy-test-box'; box.innerHTML = html; document.body.appendChild(box); return box; };
  // Remplace le presse-papiers : on lit ce qui serait copié, sans dépendre de l'autorisation du navigateur de test.
  const withClipboard = async fn => {
    const original = Object.getOwnPropertyDescriptor(window.navigator, 'clipboard');
    const written = [];
    Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: text => { written.push(text); return Promise.resolve(); } } });
    try { await fn(written); } finally { if (original) Object.defineProperty(window.navigator, 'clipboard', original); else delete window.navigator.clipboard; }
  };
  const dropBoxes = () => document.querySelectorAll('#copy-test-box').forEach(box => box.remove());
  const instant = async fn => { const before = CC().config.delay, grace = CC().config.grace; CC().config.delay = 0; try { await fn(); } finally { CC().config.delay = before; CC().config.grace = grace; CC().hide(); dropBoxes(); } };

  // Les critères du balayage : écrits ici, pas repris du module (un module qui se tromperait de règle ne se validerait pas lui-même).
  const OPE_RE = /^OPE-\d{4}-\d{3,4}$/;
  const AMOUNT_RE = /^[−-]?\d{1,3}(?:[\s  ]\d{3})*(?:,\d{1,2})?\s?€$|^[−-]?\d{1,3}(?:[\s  ]\d{3})+(?:,\d{1,2})?$/;
  const textOf = el => (el.textContent || '').replace(/[\s  ]+/g, ' ').trim();
  const expectedAmount = text => { const t = text.replace(/[\s  ]+/g, ' ').trim(); return (/^[−-]/.test(t) ? '-' : '') + t.replace(/[^\d,]/g, ''); };
  // Un bouton qui OUVRE la fiche d'un projet : un attribut `data-…project…` (hors glisser, actions de carte, identifiants) et un texte. Indépendant de la liste `PROJECT_REFS` du module : un bouton de projet d'une
  // page future, avec un attribut que le module ne connaît pas, est repéré ici et fait échouer le test jusqu'à ce que l'attribut soit ajouté à `PROJECT_REFS`.
  const NOT_A_REF = /drag|lastaction|visa|nextstep|comment|bud-|fd-|advance|project-id|projects$/;
  const isProjectOpener = el => el.tagName === 'BUTTON' && Array.from(el.attributes).some(a => /^data-[a-z-]*proj[a-z-]*$/.test(a.name) && !NOT_A_REF.test(a.name)) && !el.closest('.project-card');
  const expectedAcronym = el => {
    const root = (el.querySelector('.project-acronym') || el).cloneNode(true);
    root.querySelectorAll('small, .type-tag, svg, [aria-hidden="true"]').forEach(node => node.remove());
    // Certaines listes écrivent l'étiquette de type dans le bouton (« INNOVX · Prolongation ») : ce n'est pas l'acronyme.
    return textOf(root).replace(/ · [^·]+$/, '');
  };

  describe('Copier un N° OPE, un montant ou un acronyme — une puce partagée au survol, Ctrl+C en survolant', function () {
    it('reconnaît les montants exacts et les copie en nombre ; jamais un montant arrondi, une année, un compte ni un pourcentage', function () {
      const P = CC().parseAmount;
      assertEqual(P('25 200 €'), '25200', 'montant avec €');
      assertEqual(P('25 200 €'), '25200', 'espaces insécables');
      assertEqual(P('1 240 000 €'), '1240000', 'espaces fines insécables');
      assertEqual(P('−55 000'), '-55000', 'moins typographique, sans €');
      assertEqual(P('-55 000 €'), '-55000', 'trait d\'union');
      assertEqual(P('13 127 563,87 €'), '13127563,87', 'centimes');
      assertEqual(P('155 000'), '155000', 'colonne de montants sans €');
      assertEqual(P('+12 500'), '12500', 'plus');
      assertEqual(P('500 €'), '500', 'petit montant avec €');
      assertEqual(P('0 €'), '0', 'zéro avec €');
      ['1,2 M€', '850 k€', '2024', '35', '500', '12,5', '12,50', '87 %', '12 projets', '3 OPE', '01/12/2026', '2024-2026', 'OPE-2024-0609', '', '25 200 € sur 30 000 €', '1 2345'].forEach(text => assertEqual(P(text), null, `« ${text} » n'est pas un montant exact à copier`));
    });

    it('reconnaît un N° OPE, un acronyme de projet (sans l\'étiquette de type), data-copy ; ignore les champs de saisie et data-no-copy', function () {
      try {
      const box = fake(`
        <p><button id="a" type="button" class="x" data-cg-ope-open="4">OPE-2024-0609</button></p>
        <p><button id="b" type="button" data-cg-project="1">INNOVX</button></p>
        <p><button id="b2" type="button" data-open-project="1">INNOVX · Prolongation</button></p>
        <p><span id="c" data-copy="valeur à copier">texte quelconque</span></p>
        <p><span id="d" data-no-copy>12 000 €</span></p>
        <p data-no-copy><span id="e">OPE-2024-0001</span></p>
        <p><input id="f" value="12 000 €"></p>
        <p><span id="g">un texte de plus de quarante-huit caractères, avec 12 000 € dedans</span></p>
        <table><tbody><tr><td id="h" class="is-r">155 000</td><td id="i">35 projets</td></tr></tbody></table>`);
      const val = id => { const hit = CC().targetOf(box.querySelector('#' + id)); return hit ? `${hit.kind}:${hit.value}` : null; };
      assertEqual(val('a'), 'ope:OPE-2024-0609', 'N° OPE');
      assertEqual(val('b'), 'acronym:INNOVX', 'acronyme');
      assertEqual(val('b2'), 'acronym:INNOVX', 'l\'étiquette de type n\'est pas l\'acronyme');
      assertEqual(val('c'), 'custom:valeur à copier', 'data-copy');
      assertEqual(val('d'), null, 'data-no-copy');
      assertEqual(val('e'), null, 'data-no-copy sur un parent');
      assertEqual(val('f'), null, 'champ de saisie');
      assertEqual(val('g'), null, 'un montant noyé dans une phrase');
      assertEqual(val('h'), 'amount:155000', 'cellule de montant');
      assertEqual(val('i'), null, 'une autre cellule n\'a pas la valeur de sa voisine');
      // Le texte d'une cellule, survolé, donne la valeur de LA cellule, pas celle de la ligne : on ne remonte pas au-delà de la cellule.
      assertEqual(CC().targetOf(box.querySelector('#i')), null, 'on ne sort pas de la cellule');
      } finally { dropBoxes(); }
    });

    it('survol : la puce apparaît à côté de la valeur (un seul élément pour tout le widget), se retire quand on s\'en va, et clic = valeur exacte dans le presse-papiers', async function () {
      await instant(async () => withClipboard(async written => {
        const box = fake('<p><button id="a" type="button" data-cg-ope-open="4">OPE-2024-0609</button> et <span id="m">25 200 €</span></p>');
        assertEqual(document.querySelectorAll('.copy-chip').length, 0, 'rien au repos (la puce n\'existe pas avant le premier survol)');
        over(box.querySelector('#a'));
        assertTrue(CC().state().shown, 'la puce est là');
        assertEqual(CC().state().value, 'OPE-2024-0609', 'sa valeur');
        assertEqual(document.querySelectorAll('.copy-chip').length, 1, 'une seule puce');
        // Passer d'une valeur à l'autre déplace LA puce, n'en crée pas une deuxième.
        over(box.querySelector('#m'));
        assertEqual(CC().state().value, '25200', 'le montant survolé');
        assertEqual(document.querySelectorAll('.copy-chip').length, 1, 'toujours une seule puce');
        CC().state().chip.click(); await wait(20);
        assertDeepEqual(written, ['25200'], 'le montant exact est copié, en nombre');
        assertEqual(CC().state().label, 'Copié', 'la puce le dit');
        // La puce ne gêne pas le clic sur la valeur : le texte voisin ouvre toujours sa fiche (la puce est hors de lui).
        over(document.body);
        CC().config.grace = 0; over(document.body); await wait(30);
        assertFalse(CC().state().shown, 'la puce se retire quand le pointeur quitte la valeur');
      }));
    });

    it('la puce disparaît à l\'appui sur la valeur (elle ne reste pas au-dessus de la fiche qui s\'ouvre), au défilement et à une touche', async function () {
      await instant(async () => {
        const box = fake('<p><button id="a" type="button" data-cg-ope-open="4">OPE-2024-0609</button></p>');
        const a = box.querySelector('#a');
        over(a); assertTrue(CC().state().shown);
        a.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); assertFalse(CC().state().shown, 'appui sur la valeur');
        over(a); assertTrue(CC().state().shown);
        document.dispatchEvent(new Event('scroll', { bubbles: false })); assertFalse(CC().state().shown, 'défilement');
        over(a); assertTrue(CC().state().shown);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); assertFalse(CC().state().shown, 'Échap');
      });
    });

    it('Ctrl+C sur une valeur survolée, sans texte sélectionné, copie cette valeur ; un texte sélectionné ou un champ de saisie gardent la copie habituelle', async function () {
      await instant(async () => {
        const box = fake('<p><span id="m">−55 000</span> <span id="plain">du texte</span> <input id="inp" value="x"></p>');
        window.getSelection().removeAllRanges();
        const copyEvent = () => { const data = new DataTransfer(); const event = new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: data }); document.dispatchEvent(event); return { event, data }; };
        over(box.querySelector('#m'));
        let out = copyEvent();
        assertTrue(out.event.defaultPrevented, 'la copie est prise en charge');
        assertEqual(out.data.getData('text/plain'), '-55000', 'le montant survolé');
        // Du texte sélectionné à la souris : la copie est celle du navigateur, intacte.
        const range = document.createRange(); range.selectNodeContents(box.querySelector('#plain')); window.getSelection().removeAllRanges(); window.getSelection().addRange(range);
        out = copyEvent();
        assertFalse(out.event.defaultPrevented, 'une sélection n\'est pas remplacée');
        window.getSelection().removeAllRanges();
        // Rien de survolé : rien n'est pris en charge.
        CC().hide(); over(document.body); CC().config.grace = 0; over(document.body); await wait(30); CC().config.grace = 160;
        out = copyEvent();
        assertFalse(out.event.defaultPrevented, 'rien de survolé : copie habituelle');
      });
    });

    it('presse-papiers refusé : la valeur est sélectionnée et la puce dit « Ctrl+C pour copier » (jamais d\'impasse)', async function () {
      await instant(async () => {
        const original = Object.getOwnPropertyDescriptor(window.navigator, 'clipboard');
        Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('refusé')) } });
        const execOriginal = document.execCommand; document.execCommand = () => false;
        try {
          const box = fake('<p><span id="m">25 200 €</span></p>');
          over(box.querySelector('#m'));
          CC().state().chip.click(); await wait(30);
          assertEqual(CC().state().label, 'Ctrl+C pour copier', 'la puce dit quoi faire');
          assertEqual(String(window.getSelection()).trim(), '25 200 €', 'la valeur est sélectionnée, prête à copier');
        } finally {
          document.execCommand = execOriginal; window.getSelection().removeAllRanges();
          if (original) Object.defineProperty(window.navigator, 'clipboard', original); else delete window.navigator.clipboard;
        }
      });
    });

    // --- Le balayage de toutes les pages ---------------------------------------------------------------------------------
    const SWEEP_MIN = {
      'Contrôle de gestion · Montants': { ope: 2, amount: 10, acronym: 2 },
      'Contrôle de gestion · Structure': { ope: 3, amount: 3, acronym: 3 },
      'Dashboard': { ope: 0, amount: 3, acronym: 0 },
      'Import UB Invest': { ope: 1, amount: 3, acronym: 0 },
      'Administratif': { ope: 0, amount: 0, acronym: 3 },
      'OPE': { ope: 1, amount: 0, acronym: 0 }
    };
    const scenesNow = () => window.__pageScenes.SCENES;
    ['Contrôle de gestion · Montants', 'Contrôle de gestion · Structure', 'Dashboard', 'Import UB Invest', 'Administratif', 'OPE'].forEach(sceneName => {
      it(`${sceneName} : chaque N° OPE, montant exact et acronyme de projet affiché donne sa puce avec la bonne valeur`, async function () {
        const scene = scenesNow().find(item => item.name === sceneName);
        assertTrue(!!scene, `scène « ${sceneName} » connue (tests/suite-clic-exterieur.js)`);
        try {
          await scene.run();
          if (sceneName === 'Contrôle de gestion · Montants') { const all = document.querySelector('[data-cg-pgall]'); if (all) { all.click(); await wait(60); } }   // programmes repliés par défaut : on les déplie
          const view = Array.from(document.querySelectorAll('.view')).find(el => !el.classList.contains('hidden')) || document.body;
          const found = { ope: 0, amount: 0, acronym: 0 }, problems = [];
          const seen = new Set();
          const want = (el, kind, value) => {
            if (seen.has(el)) return; seen.add(el);
            found[kind] += 1;
            const hit = CC().targetOf(el);
            if (!hit) { problems.push(`${kind} « ${textOf(el).slice(0, 30)} » (${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ')[0] : ''}) : aucune puce`); return; }
            if (hit.value !== value) problems.push(`${kind} « ${textOf(el).slice(0, 30)} » : copierait « ${hit.value} » au lieu de « ${value} »`);
          };
          view.querySelectorAll('*').forEach(el => {
            if (!visible(el) || el.closest('input, textarea, select, svg, script, style, template, [data-no-copy]')) return;
            if (isProjectOpener(el)) { const label = expectedAcronym(el); if (label && label !== 'Sans acronyme') want(el, 'acronym', label); return; }
            if (el.childElementCount > 3) return;
            const text = textOf(el);
            if (!text || text.length > 40) return;
            if (OPE_RE.test(text)) return want(el, 'ope', text);
            if (AMOUNT_RE.test(text)) want(el, 'amount', expectedAmount(text));
          });
          const min = SWEEP_MIN[sceneName];
          Object.keys(min).forEach(kind => assertTrue(found[kind] >= min[kind], `${sceneName} : le balayage doit relever au moins ${min[kind]} ${kind} ; trouvé ${found[kind]} (jeu d'essai ou critère à revoir)`));
          assertEqual(problems.length, 0, `${problems.length} valeur(s) sans puce correcte, dont : ${problems.slice(0, 8).join(' | ')}`);
        } finally { window.__pageScenes.cleanUp(); }
      });
    });
  });
})();
