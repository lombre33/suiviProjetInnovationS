/**
 * Non-regression suite GÉNÉRALE : le widget SUIT le thème de Grist (clair ou sombre), partout, et chaque texte reste lisible dans les deux — 15/12/2026.
 *
 * Contexte (Antoine, 15/12 11:28 : « le texte en blanc sur blanc et rouge, c'est le mode sombre. Le widget ne semble pas adapté au mode sombre, à corriger partout » puis « oui pour un vrai thème sombre ») :
 * l'API de widget de Grist pose `color-scheme: dark` et data-grist-appearance="dark" sur <html> quand l'utilisateur a le thème sombre. Le widget ne dessinait que du clair : des champs ou des
 * pastilles prenaient les couleurs sombres du navigateur sur des fonds clairs (blanc sur blanc). Désormais :
 *   - style.css : jetons de couleur du thème clair (:root) et du thème sombre (html[data-grist-appearance="dark"]) ; css/theme.css : alias de couleurs (--bg-xxxxxx, --fg-xxxxxx, --bd-xxxxxx), pastilles de
 *     statut du Dashboard (--st-…), jetons propres à chaque page, version sombre ;
 *   - une couleur de TEXTE colorée passe par un jeton « encre » (--accent-ink, --warning-ink… : la valeur claire est celle d'origine, la sombre est éclaircie pour rester lisible) ; un FOND coloré garde son jeton.
 *
 * Cette suite garde les règles qui rendent le thème durable :
 *   1. les couples de jetons (texte sur fond) respectent un contraste minimal dans les DEUX thèmes ;
 *   2. aucune couleur en dur dans une feuille de style ni dans le code des pages (hors liste fermée : texte blanc sur un fond coloré, ombres, voiles, feuille de papier) : une couleur neuve = un jeton ;
 *   3. tout alias de couleur utilisé existe dans les deux thèmes, tout alias clair a un sombre lisible ;
 *   4. les pastilles de statut du Dashboard viennent de jetons définis dans les deux thèmes ;
 *   5. des composants représentatifs rendus pour de vrai dans les deux thèmes (bulle, toast, boutons, compteurs, pastilles d'import) ont un texte lisible ;
 *   6. le thème est bien branché : index.html, ordre des feuilles, plus aucun `color-scheme: only light`.
 * Le garde-fou « tout le texte de chaque écran » est dans le parcours (tests/run-parcours.js --theme=sombre, règle « contraste »).
 */
(function () {
  'use strict';

  const read = async path => (await fetch('../' + path + '?theme=' + Date.now())).text();
  const stripComments = css => css.replace(/\/\*[\s\S]*?\*\//g, match => match.replace(/[^\n]/g, ' '));

  // --- couleurs ---
  const hexToRgb = hex => { let h = hex.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
  const lum = ([r, g, b]) => { const [R, G, B] = [r, g, b].map(v => v / 255).map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))); return 0.2126 * R + 0.7152 * G + 0.0722 * B; };
  const ratio = (a, b) => { const [hi, lo] = [lum(hexToRgb(a)), lum(hexToRgb(b))].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const isHex = value => /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(String(value).trim());

  // Les jetons d'un bloc : « --nom: valeur; ».
  function tokensOf(css, selector) {
    const start = css.indexOf(selector + ' {');
    assertTrue(start >= 0, `bloc « ${selector} » introuvable`);
    const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
    const tokens = {};
    stripComments(body).replace(/--([\w-]+)\s*:\s*([^;]+);/g, (m, name, value) => { tokens[name] = value.trim(); return m; });
    return tokens;
  }
  const DARK = 'html[data-grist-appearance="dark"]';

  describe('Thème — contrastes des jetons de couleur de style.css, clair et sombre (15/12/2026)', function () {
    // [couleur du texte, [fonds], rapport minimal] : un texte courant ≥ 4,5:1 (WCAG AA), un texte discret ≥ 3:1.
    const PAIRS = [
      ['text', ['bg', 'surface', 'surface-sunken'], 7],
      ['text-muted', ['bg', 'surface', 'surface-sunken'], 4.5],
      ['text-faint', ['bg', 'surface', 'surface-sunken'], 3],
      ['accent-ink', ['bg', 'surface', 'surface-sunken', 'accent-soft'], 4.5],
      ['accent-hover-ink', ['bg', 'surface', 'surface-sunken', 'accent-soft'], 4.5],
      ['success-ink', ['surface', 'surface-sunken', 'success-soft'], 4.5],
      ['success-text', ['surface', 'surface-sunken', 'success-soft'], 4.5],
      ['warning-ink', ['surface', 'surface-sunken', 'warning-soft'], 4.5],
      ['danger-ink', ['surface', 'surface-sunken', 'danger-soft'], 4.5],
      ['inverse-fg', ['text'], 7],                   // le texte d'un toast ou d'une bulle d'aide sur son fond (--text)
      ['text', ['accent-soft', 'success-soft', 'warning-soft', 'danger-soft'], 7]
    ];
    // Un texte blanc sur un fond plein coloré (bouton principal, pastille, toast d'erreur).
    const WHITE_ON = [['accent', 4.5], ['accent-hover', 4.5], ['success', 4], ['warning', 4.5], ['danger', 4]];

    [['clair', ':root'], ['sombre', DARK]].forEach(([themeName, selector]) => {
      it(`thème ${themeName} : chaque couple texte / fond de style.css atteint son contraste minimal`, async function () {
        const css = await read('style.css');
        const tokens = tokensOf(css, selector);
        const light = tokensOf(css, ':root');
        const value = name => { const v = tokens[name] || light[name]; assertTrue(isHex(v), `jeton --${name} : « ${v} » n'est pas une couleur hexadécimale`); return v; };
        const bad = [];
        // Thème clair : les couleurs de la charte d'origine (bleu, vert, orange, rouge) restent INCHANGÉES ; leur plancher est 3,5:1 sur un fond teinté (le parcours exige 3:1 sur tout texte affiché).
        // Thème sombre : tout est dérivé pour atteindre le contraste cible.
        const floor = (fg, min) => (themeName === 'clair' && /-ink$|-text$/.test(fg) ? Math.min(min, 3.5) : min);
        PAIRS.forEach(([fg, bgs, min]) => bgs.forEach(bg => {
          const r = ratio(value(fg), value(bg));
          if (r < floor(fg, min)) bad.push(`--${fg} (${value(fg)}) sur --${bg} (${value(bg)}) = ${r.toFixed(2)}:1 < ${floor(fg, min)}`);
        }));
        WHITE_ON.forEach(([bg, min]) => { const r = ratio('#ffffff', value(bg)); if (r < min) bad.push(`blanc sur --${bg} (${value(bg)}) = ${r.toFixed(2)}:1 < ${min}`); });
        assertEqual(bad.length, 0, `${bad.length} couple(s) illisible(s) en thème ${themeName} :\n${bad.join('\n')}`);
      });
    });

    it('les deux thèmes définissent les mêmes jetons (un jeton clair sans sombre laisserait une couleur claire sur fond sombre)', async function () {
      const css = await read('style.css');
      const light = tokensOf(css, ':root'), dark = tokensOf(css, DARK);
      const SAME_IN_BOTH = ['radius-sm', 'radius-md', 'radius-lg', 'font']; // jetons de forme, pas de couleur
      const colorTokens = Object.keys(light).filter(name => isHex(light[name]) && !SAME_IN_BOTH.includes(name));
      const missing = colorTokens.filter(name => !(name in dark));
      assertEqual(missing.length, 0, `jetons de couleur sans valeur sombre : ${missing.join(', ')}`);
    });

    it('un jeton « encre » vaut sa couleur d\'origine en clair (rien ne change en thème clair) et est plus clair en sombre', async function () {
      const css = await read('style.css');
      const light = tokensOf(css, ':root'), dark = tokensOf(css, DARK);
      ['accent', 'accent-hover', 'success', 'warning', 'danger'].forEach(name => {
        assertEqual(light[name + '-ink'].toLowerCase(), light[name].toLowerCase(), `--${name}-ink doit valoir --${name} en thème clair`);
        assertTrue(lum(hexToRgb(dark[name + '-ink'])) > lum(hexToRgb(dark[name])) - 1e-9, `--${name}-ink est au moins aussi clair que le fond --${name} en thème sombre`);
      });
    });
  });

  // --- feuilles de style et code des pages ---
  const CSS_FILES = ['style.css', 'kanban.css', 'css/access.css', 'css/administratif.css', 'css/annuaire.css', 'css/controle-gestion.css', 'css/copy-value.css', 'css/creation-projet.css', 'css/dashboard.css',
    'css/date-input.css', 'css/duplicates.css', 'css/finance-notes.css', 'css/finance-v2.css', 'css/import-correspondances.css', 'css/import-historique.css', 'css/import-rattachements.css', 'css/import-recap.css',
    'css/import-sens-inverse.css', 'css/installation.css', 'css/instances.css', 'css/ope.css', 'css/parent-check.css', 'css/pdf-viewer.css', 'css/redaction.css', 'css/todo.css'];

  // Les seules couleurs qui peuvent rester « en dur » : (propriété, valeur) → sélecteurs autorisés ; null = partout.
  const PAPER = ['.cp-switch-track::after', '.cp-assign .cp-chip.active i', '.in-vpage', '.in-vframe', '.in-gframe', '.pdfv-page'];   // une pièce blanche (curseur, feuille A4, page PDF) reste blanche dans les deux thèmes
  const SCRIMS = ['.annu-scrim', '.cp-modal', '.db-scrim', '.dup-scrim', '.ih-modal-back', '.ih-toast.ih-strip-bottom', '.in-modal', '.pdfv-overlay', '.cg-shp-b'];   // voiles, toast sombre, ombre de défilement
  const AVATARS = ['.admin-avatar', '.annu-av', '.annu-pill'];   // couleur tournante hsl(var(--hue)) : version sombre dans css/theme.css
  const COLOR = /#[0-9a-fA-F]{3,8}\b|\brgba?\([^)]*\)|\bhsla?\([^)]*\)|\b(?:white|black|red|blue|green|gray|grey|orange|yellow|purple|pink)\b/;

  function rawColors(css, file) {
    const found = [];
    const body = stripComments(css);
    const re = /([^{}]+)\{([^{}]*)\}/g;
    let block;
    while ((block = re.exec(body))) {
      const selector = block[1].trim().replace(/\s+/g, ' ');
      block[2].split(';').forEach(declaration => {
        const at = declaration.indexOf(':');
        if (at < 0) return;
        const prop = declaration.slice(0, at).trim(), value = declaration.slice(at + 1).trim();
        if (prop.startsWith('--') || /shadow|filter/.test(prop)) return;                     // définitions de jetons (c'est leur rôle) ; ombres
        const withoutFallbacks = value.replace(/var\(--[\w-]+,\s*[^()]*(\([^()]*\))?[^()]*\)/g, 'var()');
        if (!COLOR.test(withoutFallbacks)) return;
        const sel = s => selector.split(',').map(x => x.trim()).every(x => s.some(p => x === p || x.startsWith(p + ':') || x.startsWith(p + ' ')));
        if (prop === 'color' && /^(#fff|#ffffff|white)$/i.test(value)) return;                // texte blanc sur un fond plein coloré
        if (/^background/.test(prop) && /^rgba\(255,\s*255,\s*255,/.test(value)) return;      // blanc translucide sur un fond plein coloré
        if (/^background/.test(prop) && /^(#fff|#ffffff)$/i.test(value) && sel(PAPER)) return;
        if (/^background/.test(prop) && sel(SCRIMS)) return;
        if (sel(AVATARS) && /hsl\(var\(--hue/.test(value)) return;
        found.push(`${file} · ${selector.slice(0, 60)} { ${prop}: ${value.slice(0, 70)} }`);
      });
    }
    return found;
  }

  describe('Thème — aucune couleur en dur dans les feuilles de style ni dans le code des pages (15/12/2026)', function () {
    it('toute couleur d\'une feuille de style passe par un jeton ou un alias de css/theme.css (hors texte blanc sur fond plein, ombres, voiles, feuilles blanches)', async function () {
      const bad = [];
      for (const file of CSS_FILES) bad.push(...rawColors(await read(file), file));
      assertEqual(bad.length, 0, `${bad.length} couleur(s) en dur : un thème sombre ne peut pas les adapter. Utiliser un jeton de style.css (--surface, --text, --accent-ink…), un alias (--bg-xxxxxx, --fg-xxxxxx, --bd-xxxxxx : le nom dit la valeur claire) ou en ajouter un dans css/theme.css (clair + sombre) :\n${bad.slice(0, 20).join('\n')}`);
    });

    // Un texte coloré prend l'« encre » du jeton (valeur claire d'origine, éclaircie en sombre) : le jeton plein est celui d'un FOND (un bleu de bouton, #2f6fed, ne se lit qu'à 3,4:1 sur fond sombre).
    const FILL_TOKENS = 'accent|accent-hover|success|warning|danger|accent-h|ok|viol|ih-new|ih-maybe|ih-bad|install-alert|prevu-no|prevu-h|primary|ih-warn';
    const textUsesFill = (css, file) => {
      const found = [];
      const re = new RegExp(`(?<![-\\w])color\\s*:\\s*[^;}]*var\\(--(?:${FILL_TOKENS})(?=[,)\\s])[^;}]*`, 'g');
      (stripComments(css).match(re) || []).forEach(declaration => found.push(`${file} · ${declaration.trim().slice(0, 90)}`));
      return found;
    };
    it('un texte coloré prend le jeton « encre » (--accent-ink, --warning-ink…), jamais le jeton plein d\'un fond', async function () {
      const bad = [];
      for (const file of CSS_FILES) bad.push(...textUsesFill(await read(file), file));
      assertEqual(bad.length, 0, `${bad.length} texte(s) coloré(s) avec un jeton de fond : en thème sombre ils se lisent mal. Utiliser le jeton -ink (ex. color:var(--accent-hover-ink)) :\n${bad.slice(0, 20).join('\n')}`);
      assertEqual(textUsesFill('.a { color:var(--accent-hover) } .b { color:var(--warning,#b45309) } .c { background:var(--accent); color:#fff }', 'x.css').length, 2, 'le détecteur voit un texte coloré avec un jeton de fond');
      assertEqual(textUsesFill('.a { color:var(--accent-hover-ink) } .b { border-color:var(--accent) } .c { color:var(--text-muted) }', 'x.css').length, 0, 'encre, bordure et jetons de texte : rien à dire');
    });

    it('le détecteur voit une couleur en dur (sinon la garde ne prouverait rien)', function () {
      assertEqual(rawColors('.x { color:#1d4fb8; background:#e8f0fe; border:1px solid #c7dbfd }', 'x.css').length, 3, 'trois couleurs en dur trouvées');
      assertEqual(rawColors('.x { color:var(--accent-ink,#2f6fed); background:var(--surface,#fff); box-shadow:0 1px 2px rgba(0,0,0,.2); --t:#fff }', 'x.css').length, 0, 'jetons, replis, ombres et définitions de jeton : rien à dire');
      assertEqual(rawColors('.toast { background:#1b2430; color:#fff }', 'x.css').length, 1, 'un fond foncé en dur est signalé même avec un texte blanc');
    });

    it('le code des pages ne pose aucune couleur en dur dans un style (hors feuilles de papier imprimées et la pastille blanche d\'un choix actif)', async function () {
      // Tous les scripts de index.html (un fichier neuf est balayé sans qu'il faille y penser).
      const html = await read('index.html');
      const FILES = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(m => m[1].split('?')[0]).filter(src => !/^https?:/.test(src) && /\.js$/.test(src));
      assertTrue(FILES.length > 40, `le balayage voit les scripts de index.html (${FILES.length})`);
      const PAPER_FILES = ['js/pages/instances-print.js', 'js/pages/page-instances.js'];   // feuilles A4 et PDF : du papier, blanc dans les deux thèmes
      const bad = [];
      for (const file of FILES) {
        const text = await fetch('../' + file + '?theme=' + Date.now()).then(r => (r.ok ? r.text() : ''));
        if (!text) continue;
        text.split('\n').forEach((line, i) => {
          if (PAPER_FILES.includes(file)) return;
          if (file === 'js/core/ub-link.js' && /d\.style\.cssText='position:fixed/.test(line)) return;   // le favori s'exécute sur le SITE d'UB Invest, pas dans le widget : aucun thème à suivre
          if (/style="background:#fff"/.test(line) && file === 'js/components/project-modal.js') return;   // le point blanc d'un choix actif (bouton bleu plein)
          if (/(?:^|[\s"';{])(?:color|background(?:-color)?|border(?:-color)?)\s*:\s*(?:#[0-9a-f]{3,8}\b|rgba?\()/i.test(line)) bad.push(`${file}:${i + 1} ${line.trim().slice(0, 100)}`);
        });
      }
      assertEqual(bad.length, 0, `${bad.length} couleur(s) en dur dans du JS :\n${bad.join('\n')}`);
    });
  });

  describe('Thème — css/theme.css : alias de couleurs, pastilles de statut, couleurs tournantes (15/12/2026)', function () {
    it('tout alias --bg-/--fg-/--bd-xxxxxx utilisé par une feuille est défini dans les deux thèmes, et son sombre est lisible', async function () {
      const theme = await read('css/theme.css');
      const light = tokensOf(theme, ':root'), dark = tokensOf(theme, DARK);
      const used = new Set();
      for (const file of CSS_FILES) (stripComments(await read(file)).match(/var\(--(?:bg|fg|bd)-[0-9a-f]{6}\b/g) || []).forEach(m => used.add(m.slice(6)));
      assertTrue(used.size > 50, `le balayage voit les alias utilisés (${used.size})`);
      const problems = [];
      used.forEach(name => {
        if (!isHex(light[name])) problems.push(`--${name} : pas de valeur claire`);
        else if (!isHex(dark[name])) problems.push(`--${name} : pas de valeur sombre`);
        else {
          const [kind, hex] = name.split('-');
          assertEqual(light[name].toLowerCase(), '#' + hex, `--${name} : la valeur claire est celle de son nom`);
          if (kind === 'bg' && lum(hexToRgb(light[name])) > 0.55 && lum(hexToRgb(dark[name])) > 0.2) problems.push(`--${name} : un fond clair (${light[name]}) reste trop clair en sombre (${dark[name]})`);
          if (kind === 'fg' && lum(hexToRgb(light[name])) < 0.25 && ratio(dark[name], '#1f2733') < 4.5) problems.push(`--${name} : un texte foncé (${light[name]}) n'est pas lisible en sombre (${dark[name]} sur #1f2733 = ${ratio(dark[name], '#1f2733').toFixed(1)}:1)`);
        }
      });
      assertEqual(problems.length, 0, problems.join('\n'));
    });

    it('les pastilles de statut du Dashboard viennent de jetons --st-… définis dans les deux thèmes, texte ≥ 4,5:1 sur leur fond', async function () {
      const theme = await read('css/theme.css');
      const light = tokensOf(theme, ':root'), dark = tokensOf(theme, DARK);
      const statuses = DashboardLogic.STATUS_FALLBACK.concat(['(statut inconnu)']);
      const problems = [];
      statuses.forEach(status => {
        const colors = DashboardLogic.statusColors(status);
        ['bg', 'fg', 'dot'].forEach(part => {
          assertTrue(/^var\(--st-[a-z-]+-(bg|ink|dot),#[0-9a-f]{6}\)$/i.test(colors[part]), `${status} · ${part} : « ${colors[part]} » doit venir d'un jeton --st-… (clair par repli), pas d'une couleur en dur`);
        });
        const name = key => /var\(--(st-[a-z-]+-(?:bg|ink|dot))/.exec(colors[key])[1];
        [['clair', light], ['sombre', dark]].forEach(([themeName, tokens]) => {
          ['bg', 'fg', 'dot'].forEach(part => { if (!isHex(tokens[name(part)])) problems.push(`${status} · ${themeName} : --${name(part)} non défini`); });
          if (isHex(tokens[name('bg')]) && isHex(tokens[name('fg')]) && ratio(tokens[name('fg')], tokens[name('bg')]) < 4.5) problems.push(`${status} · ${themeName} : texte ${tokens[name('fg')]} sur ${tokens[name('bg')]} = ${ratio(tokens[name('fg')], tokens[name('bg')]).toFixed(2)}:1`);
        });
        assertEqual(colors.bg.slice(colors.bg.lastIndexOf(',') + 1, -1).toLowerCase(), light[name('bg')].toLowerCase(), `${status} : le repli clair vaut le jeton clair`);
      });
      assertEqual(problems.length, 0, problems.join('\n'));
    });

    it('les couleurs tournantes (avatars, pastilles de personne : hsl(var(--hue))) ont leur version sombre dans css/theme.css', async function () {
      const theme = stripComments(await read('css/theme.css'));
      AVATARS.forEach(selector => assertTrue(new RegExp(`html\\[data-grist-appearance="dark"\\][^{]*${selector.replace('.', '\\.')}\\b[^{]*\\{[^}]*hsl\\(var\\(--hue`).test(theme), `${selector} : règle sombre manquante dans css/theme.css`));
    });
  });

  describe('Thème — le widget suit Grist : branchement, feuilles, composants rendus (15/12/2026)', function () {
    it('index.html annonce les deux thèmes, charge css/theme.css après style.css, et plus aucune feuille ne force le thème clair', async function () {
      const html = await read('index.html');
      assertTrue(/<meta name="color-scheme" content="light dark">/.test(html), 'meta color-scheme « light dark » : le navigateur peint ses champs, barres de défilement et listes dans le thème');
      const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m => m[1]);
      assertTrue(links.indexOf('css/theme.css') > links.indexOf('style.css') && links.includes('css/theme.css'), 'css/theme.css est chargé, après style.css');
      for (const file of CSS_FILES.concat(['css/theme.css'])) assertTrue(!/color-scheme\s*:\s*only\s+light/i.test(await read(file)), `${file} : « color-scheme: only light » ferait ignorer le thème de Grist`);
      const style = stripComments(await read('style.css'));
      assertTrue(/:root\s*\{[^}]*color-scheme\s*:\s*light/.test(style) && /html\[data-grist-appearance="dark"\]\s*\{[^}]*color-scheme\s*:\s*dark/.test(style), 'color-scheme suit le thème des deux côtés (style.css)');
    });

    it('chaque feuille de style de index.html fait partie de la liste balayée (une feuille neuve sans jeton ne passerait pas inaperçue)', async function () {
      const html = await read('index.html');
      const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m => m[1]).filter(href => !/^https?:/.test(href) && !/fonts\.css$/.test(href) && href !== 'css/theme.css');
      const unlisted = links.filter(href => !CSS_FILES.includes(href));
      assertEqual(unlisted.length, 0, `feuille(s) absente(s) de la garde « aucune couleur en dur » : ${unlisted.join(', ')} (l'ajouter à CSS_FILES de tests/suite-theme-sombre.js)`);
    });

    // Des composants de plusieurs feuilles, rendus pour de vrai (vraies feuilles de index.html), dans les deux thèmes : texte lisible sur le fond obtenu.
    const GRIST_DARK = on => {
      const root = document.documentElement;
      if (on) { root.style.setProperty('color-scheme', 'dark'); root.setAttribute('data-grist-appearance', 'dark'); root.setAttribute('data-grist-widget', 'true'); }
      else { root.style.removeProperty('color-scheme'); root.removeAttribute('data-grist-appearance'); root.removeAttribute('data-grist-widget'); }
    };
    const parse = css => { const m = /rgba?\(([^)]+)\)/.exec(css || ''); if (!m) return [0, 0, 0, 0]; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
    const over = (top, under) => { const a = top[3] + under[3] * (1 - top[3]); if (!a) return [0, 0, 0, 0]; return [0, 1, 2].map(i => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a).concat(a); };
    const lumRgb = ([r, g, b]) => lum([r, g, b]);
    const contrastOf = el => {
      const layers = [];
      for (let node = el; node && node.nodeType === 1; node = node.parentElement) layers.push(parse(getComputedStyle(node).backgroundColor));
      const dark = /dark/.test(getComputedStyle(document.documentElement).colorScheme || '');
      const back = layers.reduceRight((under, layer) => over(layer, under), dark ? [18, 18, 18, 1] : [255, 255, 255, 1]);
      const fore = over(parse(getComputedStyle(el).color), back);
      const [hi, lo] = [lumRgb(fore), lumRgb(back)].sort((a, b) => b - a);
      return (hi + 0.05) / (lo + 0.05);
    };
    async function withStyles(run) {
      const html = await read('index.html');
      const hrefs = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('link[rel="stylesheet"]')].map(l => l.getAttribute('href')).filter(h => !/^https?:/.test(h));
      const links = [];
      for (const href of hrefs) await new Promise(resolve => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '../' + href + '?theme=' + Date.now(); l.onload = l.onerror = resolve; document.head.appendChild(l); links.push(l); });
      try { await run(); } finally { links.forEach(l => l.remove()); }
    }
    // [portée (sélecteur de l'ancêtre qui porte les jetons de la page), balise, classes, texte]
    const SAMPLES = [
      [null, 'div', 'toast', 'Annulé : notification'],
      [null, 'div', 'help-tooltip-bubble', 'Consommé ÷ attribué'],
      [null, 'button', 'btn btn-primary', 'Enregistrer'],
      [null, 'button', 'btn btn-secondary', 'Annuler'],
      [null, 'span', 'kanban-count', '12'],
      [null, 'span', 'programme-badge', 'FARE'],
      [null, 'button', 'admin-advance-btn', 'Suivant →'],
      [null, 'span', 'annu-pill is-type', 'Porteur'],
      ['#view-controle-gestion', 'button', 'cg-reset', 'Tout déplier'],
      ['#view-controle-gestion', 'button', 'cg-act', 'Créer dans Grist'],
      ['#view-import-historique', 'span', 'ih-pill is-bad', 'À confirmer'],
      ['#view-import-historique', 'span', 'ih-pill is-add', 'Nouveau'],
      ['#view-import-historique', 'small', 'alt', 'UB Invest : Fab Lab'],
      ['#view-dashboard', 'div', 'db-tip', 'Détail'],
      ['#view-ope', 'div', 'opg-toast', 'Ligne supprimée']
    ];
    [['clair', false], ['sombre', true]].forEach(([themeName, dark]) => {
      it(`thème ${themeName} : des composants de toutes les feuilles, rendus pour de vrai, ont un texte lisible (≥ ${dark ? '4,5' : '3,5'}:1)`, async function () {
        await withStyles(async () => {
          GRIST_DARK(dark);
          const host = document.createElement('div');
          host.style.cssText = 'position:fixed;left:0;top:0;width:900px;padding:12px;background:var(--bg);z-index:1';
          document.body.appendChild(host);
          try {
            const bad = [];
            SAMPLES.forEach(([scope, tag, classes, text]) => {
              let parent = host;
              if (scope) { const wrap = document.createElement('div'); wrap.id = scope.slice(1); parent = wrap; host.appendChild(wrap); }
              const el = document.createElement(tag);
              el.className = classes; el.textContent = text; el.style.position = el.style.position || 'static';
              if (/toast|tooltip|db-tip/.test(classes)) el.style.cssText += ';position:static;display:block;transform:none';
              parent.appendChild(el);
              const r = contrastOf(el);
              if (r < (dark ? 4.5 : 3.5)) bad.push(`${scope || ''} .${classes.replace(/ /g, '.')} « ${text} » : ${getComputedStyle(el).color} sur fond = ${r.toFixed(2)}:1`);
            });
            assertEqual(bad.length, 0, `${bad.length} composant(s) illisible(s) en thème ${themeName} :\n${bad.join('\n')}`);
          } finally { host.remove(); GRIST_DARK(false); }
        });
      });
    });
  });
})();
