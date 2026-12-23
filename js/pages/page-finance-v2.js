/**
 * Page « Finance V2 » (23/12/2026) : la nouvelle page Finance, à côté de l'actuelle, qui ne change pas.
 *
 * Antoine, 23/12/2026, sur la maquette interactive : « ok pour la maquette, pour être non destructif, peux-tu me créer un onglet en haut financeV2 sans toucher à l'autre ? comme ça j'ai le temps de bien
 * tester en profondeur cette nouvelle interface sans perdre l'autre. Les données sont connectées des deux côtés proprement. »
 *
 *  - MÊMES données : les tables et l'envoi que la page Finance a lus (`DashboardPage.state`, relus après chaque écriture), les fonctions du Contrôle de gestion (finance-v2-logic.js). Aucun calcul de montant ici.
 *  - RÉGLAGES à part : financeur, exercices, négatifs, filtres sont ceux de cette page (`Preferences_Widget.Finance_V2`, un texte JSON par personne) ; ils ne touchent jamais à ceux de l'autre, et
 *    inversement. La colonne n'est créée qu'au premier réglage changé : ouvrir la page n'écrit rien.
 *  - ÉCRITURES : celles qui existent déjà (« Prendre UB Invest » et le rangement des OPE par l'import : un lot annulable ; le projet parent par ParentCheckUI ; le type par CoreWrite, Ctrl+Z).
 *    « Signaler » n'écrit rien : un message à copier.
 *
 * QUATRE onglets sur la même rangée que les filtres (23/12/2026, maquette validée) : Dashboard (ce fichier), Structure (page-finance-v2-structure.js : l'arbre de Grist et celui d'UB Invest côte à côte), Import UB Invest (page-finance-v2-import.js : quatre listes, l'envoi, le BO), Notes (le plan
 * d'engagement et le RH de la page Finance : mêmes tables, même code, finance-notes).
 *
 * L'écran se lit en trois temps (docs/ui-guidelines.md) : l'en-tête du tableau est la chaîne d'un euro, avec ses totaux et un compteur par maillon (où) ; une ligne par OPE sous son programme (lequel) ;
 * « À faire » à droite, une chose par ligne (quoi). La ligne s'ouvre sur place : exercices, financements, l'OPE.
 */
(function (global) {
  'use strict';

  const L = global.DashboardLogic, F = global.FinanceV2Logic, IMP = global.FinanceV2Import, STR = global.FinanceV2Structure;
  const TABS = [['dash', 'Dashboard'], ['struct', 'Structure'], ['import', 'Import UB Invest'], ['notes', 'Notes']];
  const VIEW_ID = 'view-finance-v2', PREFS_TABLE = 'Preferences_Widget', PREFS_COLUMN = { id: 'Finance_V2', type: 'Text' };
  const FIN = { inn: 'InnovationS', idex: 'Idex', both: 'Les deux' };
  const LONG_LIST = 10; // à partir de dix choix, un champ de recherche (règle du 15/12/2026)

  const $ = id => document.getElementById(id);
  const esc = value => CoreUtils.escapeHtml(value === null || value === undefined ? '' : String(value));
  const table = name => (global.CoreState && CoreState.getTable(name)) || [];
  const eur = value => L.eur(value);
  const plain = value => (value === null || value === undefined ? '—' : L.eur(value).replace(/\s€$/, ''));
  const plural = (n, one, many) => `${n} ${n > 1 ? many || `${one}s` : one}`;

  const fresh = () => ({ tab: 'dash', status: 'idle', error: '', settings: F.defaults(), prefsRead: false, toFix: null, open: new Set(), step: '', row: '', pop: '', popQ: '', toast: null, model: null });
  const state = fresh();
  const visible = () => { const view = $(VIEW_ID); return !!view && !view.classList.contains('hidden'); };

  // --- Données ----------------------------------------------------------------------------------------------------------------------
  // Les tables et l'envoi, tels que la page Finance les a lus : jamais une deuxième lecture, jamais une copie.
  function raw() {
    const P = global.DashboardPage.state;
    return { projets: table('Projets'), programmes: table('Programmes'), lignes: table('Lignes_OPE'), depenses: P.expenses, grands: P.grands, refNames: P.refNames, exportRaw: P.exportRaw, noOpeRaw: P.noOpeRaw };
  }
  // Au démarrage, les tables du Kanban arrivent avant les autres : tant que tout n'est pas lu, la page le dit au lieu d'annoncer « aucun montant ».
  const tablesRead = () => !(global.SuiviApp && global.SuiviApp.isDataComplete) || global.SuiviApp.isDataComplete();
  const compute = () => { const m = state.model = F.build(raw(), state.settings, { step: state.step }); m.sources = sourcesOf(m.ctx, m.years || []); return m; };
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function load(force) {
    const P = global.DashboardPage;
    if (state.status !== 'ready') { state.status = 'loading'; render(); }
    try {
      if (!P) throw new Error('la page Finance n\'est pas chargée');
      await readPreferences();
      await P.loadExpenses(!!force);
      for (let i = 0; i < 100 && P.state.expensesState === 'loading'; i += 1) await pause(100); // Finance lit déjà : on attend la fin de sa lecture
      if (P.state.expensesState === 'error') throw new Error(P.state.expensesError || 'dépenses illisibles');
      state.status = 'ready'; state.error = '';
    } catch (err) { state.status = 'error'; state.error = err.message || String(err); }
    render();
  }

  // --- Réglages retenus par personne --------------------------------------------------------------------------------------------------
  async function readPreferences() {
    if (state.prefsRead || !global.CoreGrist || !CoreGrist.gristInstance) return;
    state.prefsRead = true;
    try {
      const row = CoreUtils.findCachedPrefsRow(await CoreGrist.getTable(PREFS_TABLE, { shared: true }));
      if (row && row[PREFS_COLUMN.id]) state.settings = F.clean(row[PREFS_COLUMN.id]);
    } catch (err) { console.warn('Réglages de Finance V2 non lus :', err.message); }
  }
  async function savePreferences() {
    saveSoon.cancel();
    if (!global.CoreGrist || !CoreGrist.gristInstance) return;
    try {
      await CoreGrist.ensureColumns(PREFS_TABLE, [PREFS_COLUMN]);
      const found = await CoreUtils.ensurePrefsRow(await CoreGrist.getTable(PREFS_TABLE, { shared: true }), PREFS_TABLE);
      if (found.id != null) await CoreGrist.gristInstance.docApi.applyUserActions([['UpdateRecord', PREFS_TABLE, found.id, { [PREFS_COLUMN.id]: JSON.stringify(state.settings) }]]);
    } catch (err) { console.warn('Réglages de Finance V2 non enregistrés :', err.message); }
  }
  const saveSoon = CoreUtils.debounce(() => savePreferences(), 600);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveSoon.flush(); });
  function set(change) { Object.assign(state.settings, change); saveSoon(); render(); }

  // --- Dessin : la rangée de réglages ---------------------------------------------------------------------------------------------------
  const DOWN = '<svg viewBox="0 0 16 16" width="10" height="10" aria-hidden="true"><path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const CHEV = '<svg class="fv-cv" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const yearsLabel = () => {
    const years = state.settings.years;
    if (!years.length) return 'Tous les exercices';
    const run = years.every((year, i) => !i || year === years[i - 1] + 1);
    return years.length === 1 ? String(years[0]) : (run ? `${years[0]} à ${years[years.length - 1]}` : (years.length > 3 ? plural(years.length, 'exercice') : years.join(', ')));
  };
  const filterCount = () => { const S = state.settings; return S.prog.length + S.statut.length + S.type.length + (S.neg ? 1 : 0) + (S.group === 'axe' ? 1 : 0); };
  const popButton = (kind, label, on) => `<button type="button" class="fv-ctl${on ? ' is-on' : ''}" data-fv-pop="${kind}" aria-haspopup="true" aria-expanded="${state.pop === kind}">${esc(label)}${DOWN}</button>`;
  function barHtml() {
    const n = filterCount();
    return `<label class="visually-hidden" for="fv-q">Chercher un projet ou une OPE</label><input id="fv-q" class="fv-search" type="search" placeholder="Projet, N° OPE, programme…" autocomplete="off" value="${esc(state.settings.q)}">`
      + `<span class="fv-ctls" id="fv-ctls">${popButton('fin', FIN[state.settings.fin] === FIN.both ? 'InnovationS et Idex' : FIN[state.settings.fin], state.settings.fin !== 'inn')}${state.tab === 'dash' ? popButton('years', yearsLabel() + (state.settings.bo ? ' · BO' : ''), state.settings.years.length > 0 || state.settings.bo) : ''}${popButton('filters', `Filtres${n ? ` · ${n}` : ''}`, n > 0)}</span>`;
  }
  // Les trois onglets, à gauche de la même rangée. Le nombre de l'import = ses lignes « À régler », dans le filtre ; il arrive juste après le tableau (jamais une attente de plus pour l'afficher).
  const tabsHtml = () => TABS.map(([key, label]) => `<button type="button" role="tab" data-fv-tab="${key}" aria-selected="${state.tab === key}">${label}${key === 'import' && state.toFix ? `<span class="fv-n" title="${esc(`${plural(state.toFix, 'ligne')} à régler dans le dernier envoi`)}">${state.toFix}</span>` : ''}</button>`).join('');
  let counting = 0;
  function countSoon() {
    clearTimeout(counting);
    counting = setTimeout(() => {
      if (!visible() || state.status !== 'ready' || !state.model) return;
      const n = IMP.countOf(state.model);
      if (n !== state.toFix) { state.toFix = n; const host = $('fv-tabs'); if (host) { const focus = keepFocus(); host.innerHTML = tabsHtml(); focus(); } }
    }, 0);
  }
  const chip = (attrs, label, on, title) => `<button type="button" class="fv-chip" ${attrs}${on === undefined ? '' : ` aria-pressed="${!!on}"`}${title ? ` title="${esc(title)}"` : ''}>${esc(label)}</button>`;
  // Un choix d'un menu : une case, son nom entier, rien d'autre (Antoine, 23/12/2026, sur les trente pastilles de « Filtres » : « ça c'est très mauvais »). `one` : un seul choix possible (rond).
  const TICK = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const check = (attrs, label, on, note, one) => `<button type="button" class="fv-ck${one ? ' is-one' : ''}" ${attrs} aria-pressed="${!!on}"><i>${one ? '' : TICK}</i><span>${esc(label)}${note ? `<small>${esc(note)}</small>` : ''}</span></button>`;
  const list = (key, values) => values.map(value => check(`data-fv-toggle="${key}" data-value="${esc(value)}"`, value, state.settings[key].includes(value))).join('');
  function popHtml(kind) {
    if (kind.startsWith('pick:')) return IMP.popHtml();
    const S = state.settings, choices = (state.model && state.model.choices) || { prog: [], statut: [], type: [] };
    if (kind === 'fin') return Object.keys(FIN).map(key => check(`data-fv-fin="${key}"`, FIN[key], S.fin === key, '', true)).join('');
    if (kind === 'years') return `${check('data-fv-year="all"', 'Tous les exercices', !S.years.length, '', true)}<div class="fv-cks is-years">${global.CoreYears.list().map(year => check(`data-fv-year="${year}"`, String(year), S.years.includes(year))).join('')}</div><div class="fv-popf">${check('data-fv-bo', 'Détail BO', S.bo, boNote())}</div>`;
    if (kind === 'why:inst' || kind === 'why:att') return bridgeHtml(kind.slice(4));
    const long = choices.prog.length >= LONG_LIST;
    return `<div class="fv-two-cols"><section><h3>Programme</h3>${long ? `<input id="fv-popq" class="fv-search" type="search" placeholder="Chercher un programme…" aria-label="Chercher un programme" autocomplete="off" value="${esc(state.popQ)}">` : ''}<div id="fv-popl" class="fv-cks is-long">${popProgrammes()}</div></section>`
      + `<section><h3>Statut du projet</h3><div class="fv-cks">${list('statut', choices.statut)}</div><h3>Type d'OPE</h3><div class="fv-cks is-duo">${list('type', choices.type)}</div>`
      + `<h3>Affichage</h3><div class="fv-cks">${state.tab === 'dash' ? check('data-fv-group', 'Grouper par axe', S.group === 'axe') : ''}${check('data-fv-neg', 'Afficher les négatifs', S.neg, 'Recettes d\'autres programmes')}</div></section></div>`;
  }
  // Ce que « Détail BO » montre, et s'il a de quoi le montrer : une colonne de « — » se comprend avant d'être allumée.
  function boNote() {
    const ctx = state.model && state.model.ctx, has = ctx && ctx.bo && ctx.bo.size > 0;
    if (!has) return 'Aucune dépense dans l\'Import BO';
    if (state.settings.years.length && !ctx.boYears) return 'Rien pour ces exercices dans l\'Import BO';
    return `Engagé et payé par exercice${ctx.boDate ? `, au ${F.frDate(ctx.boDate)}` : ''}`;
  }
  // D'où vient la différence entre deux maillons (Antoine, 23/12/2026) : une ligne par cause, la somme fait la différence ; chaque cause montre ses lignes.
  const signed = value => `${value < 0 ? '−' : '+'}${plain(Math.abs(value))}`;
  function bridgeHtml(step) {
    const b = F.bridge(state.model.rows, step), name = { g: 'Projet, fiche Grist', att: 'Attribué, UB Invest', inst: 'Installé, UB Invest' }, tr = (label, n, amount, cls) => `<tr${cls ? ' class="is-tot"' : ''}><th scope="row">${label}</th><td>${n}</td><td><span>${esc(amount)}</span></td></tr>`;
    return `<h3>D'où vient l'écart</h3><table class="fv-mini"><tbody>${tr(name[F.BRIDGE[step].from], plural(state.model.rows.length, 'ligne'), plain(b.from), true)}`
      + `${b.causes.map(cause => tr(cause.key ? `<button type="button" class="fv-lk" data-fv-step="${step}:${cause.key}" title="Montrer ces lignes">${esc(cause.label)}</button>` : esc(cause.label), cause.n || '', signed(cause.delta))).join('')}${tr(name[step], '', plain(b.to), true)}</tbody></table>`;
  }
  function popProgrammes() {
    const every = (state.model && state.model.choices.prog) || [], q = L.fold(state.popQ), found = every.filter(name => !q || state.settings.prog.includes(name) || L.fold(name).includes(q));
    return found.length ? list('prog', found) : '<p class="fv-mu">Aucun programme ne correspond.</p>';
  }
  // Ce qui est filtré se lit au-dessus du tableau, et se retire d'un clic.
  const STEP_NAME = { att: 'Attribué : à voir', inst: 'Installé : à voir', ae: 'Engagé : à voir', cp: 'Payé : à voir', 'late-ae': 'Engagé : retards', 'late-cp': 'Payé : retards', all: 'Tout ce qui coince' };
  const stepName = step => STEP_NAME[step] || (F.BRIDGE[step.split(':')[0]].causes.find(([key]) => key === step.split(':')[1]) || ['', ''])[1];
  function activeHtml(m) {
    const S = state.settings, out = [], off = (key, value, label) => out.push(chip(`data-fv-off="${key}" data-value="${esc(value)}"`, `${label} ✕`, undefined, 'Retirer ce filtre'));
    if (state.step && state.tab === 'dash') off('step', '', `${stepName(state.step)}, ${plural(m.rows.length, 'ligne')} sur ${m.scoped.length}`);
    S.prog.forEach(value => off('prog', value, value)); S.statut.forEach(value => off('statut', value, value)); S.type.forEach(value => off('type', value, `Type ${value}`));
    if (S.neg) off('neg', '', 'Négatifs affichés');
    if (S.group === 'axe' && state.tab === 'dash') off('group', '', 'Groupé par axe');
    return out.length ? `<div class="fv-act">${out.join('')}<button type="button" class="fv-lk" data-fv-clear>Tout effacer</button></div>` : '';
  }

  // --- Dessin : le tableau, dont l'en-tête est la chaîne ----------------------------------------------------------------------------------
  const STEPS = [['g', 'Projet', 'fiche Grist'], ['att', 'Attribué', 'UB Invest'], ['inst', 'Installé', 'UB Invest, OPE'], ['ae', 'Engagé', 'AE, OPE'], ['cp', 'Payé', 'CP, OPE']];
  const stepsNow = () => { const keys = F.stepsOf(state.settings); return STEPS.filter(([key]) => keys.includes(key)); };
  // D'où vient chaque chiffre, au survol (Antoine, 23/12/2026 : « la V2 ne précise plus la source de la donnée, peut-être au survol ? ») : la source, sa date, la colonne lue, les exercices.
  // Une seule fonction pour les en-têtes et les cellules du Dashboard et de Structure : une colonne neuve sans source fait échouer le test général.
  const dayOf = seconds => { if (!seconds) return ''; const d = new Date(seconds * 1000), two = n => String(n).padStart(2, '0'); return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} à ${two(d.getHours())}:${two(d.getMinutes())}`; };
  function sourcesOf(ctx, years) {
    const P = global.DashboardPage.state, read = L.exportReading(P.importRows, P.importLots), day = read ? dayOf(read.date) : '', part = years.length > 0, only = years.join(', ');
    const ub = `Source : UB Invest, ${day ? `envoi du ${day}` : 'dernier envoi'}`, bo = `Source : Import BO${ctx.boDate ? `, données au ${F.frDate(ctx.boDate)}` : ''}`, every = 'Tous les exercices', some = `${years.length > 1 ? 'Exercices' : 'Exercice'} ${only}`;
    return {
      g: `Source : Grist, fiche de chaque projet\nBudget saisi, toutes masses\n${part ? some : every}`,
      ligne: 'Source : Grist, ligne OPE\nMontant attribué écrit par le dernier import\nTous les exercices',
      att: `${ub}\n${part ? 'Part de ces exercices dans chaque financement' : 'Montant de chaque financement'}\n${part ? some : every}`,
      inst: `${ub}\n« Montant total » de chaque OPE, lu tel quel\n${every}`,
      ae: part ? `${bo}\nEngagements (AE) de chaque OPE\n${some}` : `${ub}\nEngagé (AE) de chaque OPE\n${every}`,
      cp: part ? `${bo}\nPaiements (CP) de chaque OPE\n${some}` : `${ub}\nPayé (CP) de chaque OPE\n${every}`,
      rate: `${ub}\nEngagé et payé divisés par l'attribué total, réattributions comprises\n${every}`,
      bo: `${bo}\nEngagé et payé de chaque OPE, par exercice`
    };
  }
  const DASH = title => `<span class="fv-mu"${title ? ` title="${esc(title)}"` : ''}>—</span>`;
  const rateHtml = (rate, tag) => {
    if (!rate || !(rate.att > 0)) return DASH('Rien d\'attribué, ou rien de reçu');
    const one = (value, word) => `<span class="${L.exceeds(value, rate.att) ? 'fv-wr' : ''}" title="${esc(`${word} : ${eur(value)} sur ${eur(rate.att)} attribués, tous exercices`)}">${esc(L.pctText(value, rate.att))}</span>`;
    return `<span class="fv-rate${tag ? ` ${tag}` : ''}">${one(rate.ae, 'Engagé')}${one(rate.cp, 'Payé')}</span>`;
  };
  // Sous chaque maillon : combien de cellules orange dans sa colonne, et combien de retards (gris). Une vue par exercice ne compare rien : pas de compteur, « À faire » reste.
  function flagHtml(m, step) {
    if (m.years.length) return '';
    const one = (key, grey) => {
      const n = m.counts[key];
      if (!n) return '';
      const names = Array.from(new Set(m.rows.filter(row => F.inStep(row, key)).flatMap(row => [row.issue].concat(row.also)).filter(issue => (grey ? issue.grey : issue.step === key)).map(issue => issue.label)));
      return `<button type="button" class="fv-flag${grey ? ' is-grey' : ''}" data-fv-step="${key}" aria-pressed="${state.step === key}" title="${esc(`Montrer ces lignes : ${names.join(', ')}`)}">${plural(n, grey ? 'retard' : 'écart')}</button>`;
    };
    const flags = one(step, false) + one(`late-${step}`, true);
    // Un compteur est cliqué : la ligne ne parle que des lignes montrées, le bouton « Montrer » et la croix du filtre ramènent aux autres. Engagé et payé : un avancement, jamais « le même montant », donc jamais de coche.
    if (state.step || !F.BRIDGE[step] || m.totals.shown[step] === null) return flags;
    // Une coche = le même montant que le maillon d'avant, ligne par ligne (Antoine, 23/12/2026). Sinon l'écart est dit, avec d'où il vient.
    const gap = F.bridge(m.rows, step);
    if (gap.causes.length) return flags + (flags && step === 'att' ? '' : `<button type="button" class="fv-flag is-grey" data-fv-pop="why:${step}" aria-haspopup="true" aria-expanded="${state.pop === `why:${step}`}" title="D'où vient cet écart avec ${step === 'inst' ? 'l\'attribué' : 'les fiches'}">${esc(signed(gap.delta))}</button>`);
    return flags || `<span class="fv-ok is-ok" title="${step === 'inst' ? 'Chaque OPE est installée du montant attribué' : 'Chaque fiche porte le montant attribué'}">✓</span>`;
  }
  function headHtml(m) {
    const T = m.totals, part = m.years.length > 0, base = Math.max(T.shown.att || 0, part ? Math.max(T.shown.inst || 0, ...(state.settings.bo ? [T.shown.ae || 0, T.shown.cp || 0] : [])) : 0, 1), width = value => Math.min(100, Math.max(0, (value || 0) / base * 100)).toFixed(1);
    const every = m.groups.length > 0 && m.groups.every(group => state.open.has(group.name));
    const when = m.years.length === 1 ? String(m.years[0]) : `${m.years.length} ans`, source = (key, label) => (!part ? label : ({ g: `fiche, ${when}`, att: `UB Invest, ${when}`, inst: 'tous exercices', ae: 'AE, Import BO', cp: 'CP, Import BO' }[key] || label));
    const cell = ([key, label, from]) => `<th scope="col" title="${esc(m.sources[key])}"><span class="fv-st">${label}</span><span class="fv-src">${esc(source(key, from))}</span><span class="fv-amt">${esc(part && !T.shown[key] && (key === 'g' || key === 'att') ? '—' : plain(T.shown[key]))}</span><span class="fv-bar" aria-hidden="true"><i style="width:${width(T.shown[key])}%"></i></span>${key === 'g' ? '' : flagHtml(m, key)}</th>`;
    const duo = T.rate ? [T.rate.ae, T.rate.cp].map(value => Math.min(100, value / T.rate.att * 100).toFixed(1)) : [0, 0], all = m.todo;
    return `<tr class="fv-chain"><th scope="col"><span class="fv-st">${plural(m.groups.length, state.settings.group === 'axe' ? 'axe' : 'programme')}</span><span class="fv-src">une ligne par OPE</span><button type="button" class="fv-lk fv-fold" data-fv-fold>${every ? 'Tout replier' : 'Tout déplier'}</button></th>${stepsNow().map(cell).join('')}`
      + `<th scope="col" title="${esc(m.sources.rate)}"><span class="fv-st">Engagé · Payé</span><span class="fv-src">${part ? 'tous exercices' : '÷ attribué total'}</span><span class="fv-amt">${rateHtml(T.rate)}</span><span class="fv-bar is-duo" aria-hidden="true"><i class="is-ae" style="width:${duo[0]}%"></i><i style="width:${duo[1]}%"></i></span></th>`
      + `<th scope="col"><span class="fv-st">À faire</span><span class="fv-src">${part ? 'tous exercices' : `sur ${plural(m.scoped.length, 'ligne')}`}</span><span class="fv-amt">${state.step ? m.rows.length : all}</span><span class="fv-bar is-none" aria-hidden="true"></span>`
      + `${all ? `<button type="button" class="fv-flag is-grey" data-fv-step="all" aria-pressed="${state.step === 'all'}" title="Les lignes où quelque chose coince">${state.step === 'all' ? 'Tout réafficher' : 'Montrer'}</button>` : (m.scoped.some(row => row.missing.length) ? '' : '<span class="fv-ok is-ok">✓</span>')}</th></tr>`;
  }
  function groupHtml(group) {
    const T = group.totals, open = isOpen(group.name);
    const words = [T.moi && `<span class="fv-wr">${T.moi} à régler</span>`, T.autre && `<span class="${T.orange ? 'fv-wr' : 'fv-mu'}">${T.autre} à signaler</span>`, T.suivi && `<span class="fv-mu">${plural(T.suivi, 'retard')}</span>`].filter(Boolean).join('<span class="fv-mu"> · </span>') || (T.missing ? `<span class="fv-mu" title="Des montants qu'UB Invest n'a pas envoyés : rien à comparer">${T.missing} pas reçu${T.missing > 1 ? 's' : ''}</span>` : '<span class="fv-ok is-ok">✓</span>');
    return `<tr class="fv-g"><td><button type="button" class="fv-tg" data-fv-group-name="${esc(group.name)}" aria-expanded="${open}">${CHEV}<span class="fv-gn">${esc(group.name)}</span><span class="fv-mu">${group.rows.length}</span></button></td>${stepsNow().map(([key]) => `<td title="${esc(state.model.sources[key])}">${T.shown[key] === null || (T.part && !T.shown[key] && (key === 'g' || key === 'att')) ? DASH() : esc(plain(T.shown[key]))}</td>`).join('')}<td>${rateHtml(T.rate)}</td><td>${words}</td></tr>`;
  }
  const isOpen = name => !!(state.step || state.settings.q.trim() || state.open.has(name));
  // Une cellule : son montant ; orange si c'est lui qui coince (jamais sur une vue par exercice, qui ne compare rien) ; « pas reçu » si UB Invest ne l'a pas envoyé ; « — » si la ligne n'en attend pas.
  const NONE = { g: 'Aucun projet de Grist sur cette OPE', att: 'Rien d\'attribué dans le dernier envoi', inst: 'Pas d\'OPE, donc pas d\'installé', ae: 'Pas d\'OPE, donc rien d\'engagé', cp: 'Pas d\'OPE, donc rien de payé' };
  function cellHtml(row, key, part) {
    const value = row.shown[key], bad = !part && row.off.includes(key);
    if (bad) return `<span class="fv-dif">${esc(plain(value))}</span>`;
    if (part && (key === 'ae' || key === 'cp') && value === null && !row.unit.bare && !row.unit.noLine) return '<span class="fv-mu" title="L\'Import BO n\'a rien pour ces exercices">pas reçu</span>';
    if (part && !value && (key === 'g' || key === 'att')) return DASH('Rien d\'attribué sur ces exercices');
    if (value === null && row.missing.includes(key)) return missingHtml(row, key);
    if (value === null) return DASH(row.gone ? row.issue.label : NONE[key]);
    return `<span${value ? '' : ' class="fv-mu"'}>${esc(plain(value))}</span>`;
  }
  function missingHtml(row, key) {
    const unit = row.offs[0] || row.unit; // des OPE pas encore dans Grist sur la ligne d'un projet : la cause d'un montant pas reçu est la leur
    if (key === 'inst' && unit.instState === 'divergent') return `<span class="fv-mu" title="${esc(`UB Invest donne plusieurs montants pour cette OPE${unit.instValues && unit.instValues.length ? ` : ${unit.instValues.map(eur).join(', ')}` : ''}. Aucun n'est choisi.`)}">plusieurs</span>`;
    if (key === 'inst') return `<span class="fv-mu" title="${esc(global.ControlGestionPage.instWhyText(unit))}">pas reçu</span>`; // la cause et le geste, avec les mots du Contrôle
    return `<span class="fv-mu" title="${esc(`${{ inst: 'Le montant total de l\'OPE', ae: 'L\'engagé', cp: 'Le payé' }[key]} n'est pas dans le dernier envoi d'UB Invest`)}">pas reçu</span>`;
  }
  function rowHtml(row, part) {
    const open = state.row === row.id, unit = row.unit;
    const sub = [row.codes.length ? row.codes.map(code => `<span>${esc(code)}</span>`).join(' + ') : (row.bares.length ? `<span${unit.bare ? '' : ' title="Financement rapproché du projet par son nom exact"'}>Sans N° OPE</span>` : 'Sans OPE'), row.type && row.type !== 'Projet' ? esc(row.type) : '', row.financeur && L.bailleurClass(row.financeur) !== 'inn' ? esc(row.financeur) : ''].filter(Boolean).join(' · ');
    const project = row.projects[0];
    return `<tr class="fv-r${open ? ' is-open' : ''}" data-fv-row="${esc(row.id)}"><td><button type="button" class="fv-nb" data-fv-toggle-row aria-expanded="${open}" title="${esc(row.titles || row.name)}"><span class="fv-nl"><span class="fv-nm"${project ? ` data-fv-project="${esc(project.id)}"` : ''}>${esc(row.name)}</span>${row.more ? `<span class="fv-more" title="${esc(row.projects.map(item => item.label).join(', '))}">+${row.more}</span>` : ''}</span><span class="fv-op">${sub}</span></button></td>`
      + `${stepsNow().map(([key]) => `<td title="${esc(state.model.sources[key])}">${cellHtml(row, key, part)}</td>`).join('')}<td>${row.known ? rateHtml({ ae: row.values.ae, cp: row.values.cp, att: row.values.att }) : DASH()}</td><td><div class="fv-do">${doHtml(row)}</div></td></tr>${open ? detailHtml(row) : ''}`;
  }
  const button = (attrs, label, title, cls) => `<button type="button" class="fv-b${cls ? ` ${cls}` : ''}" ${attrs}${title ? ` title="${esc(title)}"` : ''}>${esc(label)}</button>`;
  // Une seule chose par ligne : un bouton qui écrit, ou un constat et le message à copier, ou un retard.
  function doHtml(row) {
    const issue = row.issue;
    if (!issue) return row.missing.length ? `<span class="fv-mu" title="${esc(row.missing.includes('inst') ? global.ControlGestionPage.instWhyText(row.offs[0] || row.unit) : row.quiet)}">${row.missing.includes('inst') ? 'Installé' : 'Consommé'} pas reçu</span>` : `<span class="fv-ok is-ok" title="${esc(row.quiet)}">✓</span>`;
    if (issue.who === 'suivi') return `<span class="fv-mu" title="${esc(issue.why)}">${esc(issue.label)}</span>`;
    if (issue.key === 'ligne') return `<span class="fv-two"><span class="fv-wr" title="${esc(issue.why)}">${esc(issue.label)}</span>${takeButton(row)}</span>`;
    const said = `<span class="${issue.grey ? 'fv-mu' : 'fv-wr'}" title="${esc([issue].concat(row.also).map(item => item.why).join('\n'))}">${esc(issue.label)}${row.also.length ? ` +${row.also.length}` : ''}</span>`;
    return said + actsHtml(row);
  }
  // Les gestes d'une ligne, sans son constat : l'onglet Structure les reprend sous sa ligne, où le constat est déjà dit.
  function actsHtml(row) {
    const issue = row.issue;
    if (!issue) return '';
    if (issue.who === 'autre') return mailButton(row);
    if (issue.key === 'ligne') return takeButton(row);
    if (issue.key === 'rang') return button('data-fv-rangs', 'Remettre en ordre', 'Range les OPE du projet sans trou, l\'OPE 1 d\'abord ; le budget saisi reste où il est. Un lot annulable.');
    if (issue.key === 'sans-parent' && state.tab !== 'dash') return parentActs(row); // seul le Dashboard a une ligne qui s'ouvre sur ces gestes : ailleurs, ils sont là tout de suite
    if (issue.key === 'sans-parent') return state.row === row.id ? '' : button('data-fv-toggle-row', 'Régler', 'Choisir ou créer le projet parent');
    return state.tab === 'import' ? button('data-fv-lots', 'Aller à l\'import', 'Ouvre la page Import UB Invest', 'is-quiet') : button('data-fv-import', 'Dans l\'import', 'Ouvre cette ligne dans l\'onglet Import UB Invest', 'is-quiet');
  }
  const parentActs = row => (global.ParentCheckUI ? global.ParentCheckUI.actionsHtml(global.ParentCheckUI.firstOf(row.projects.map(project => project.id)), 'fv-b') : '');
  const takeButton = row => button('data-fv-take', CoreLabels.takeUb(eur(row.issue.value)), 'Met la ligne OPE de Grist à jour avec le dernier envoi d\'UB Invest (attribué, engagé, payé, disponible). Le budget de la fiche ne bouge pas. Un lot annulable.');
  const mailButton = row => button('data-fv-mail', 'Signaler', 'Prépare un message à copier. Rien n\'est envoyé.', 'is-quiet');

  // --- Dessin : la ligne qui s'ouvre -----------------------------------------------------------------------------------------------------------
  function detailHtml(row) {
    const issue = row.issue, unit = row.unit, Y = F.yearsOf(row), funds = F.fundsOf(row, state.model.ctx);
    const acts = !issue ? '' : (issue.key === 'sans-parent' ? parentActs(row) : (issue.key === 'bare' ? mailButton(row) : ''));
    const why = issue ? `<div class="fv-why"><span>${esc(issue.why)}</span>${acts}</div>${row.also.map(item => `<div class="fv-why"><span><b>${esc(item.label)}</b> · ${esc(item.why)}</span></div>`).join('')}` : '';
    const line = (label, values, cls) => `<tr${cls ? ` class="${cls}"` : ''}><th scope="row">${esc(label)}</th>${values.map(value => `<td>${value === undefined ? '' : (value === null ? '—' : `<span>${esc(plain(value))}</span>`)}</td>`).join('')}</tr>`;
    // « Détail BO » éteint : l'attribué par exercice seul ; allumé : l'engagé et le payé de l'Import BO à côté, et le total de l'OPE chez UB Invest dessous (deux sources, deux lignes).
    const bo = state.settings.bo, own = Y.years.filter(item => bo || item.att), cols = (att, ae, cp) => (bo ? [att, ae, cp] : [att]);
    const years = own.length || Y.rest ? `<table class="fv-mini"><thead><tr><th scope="col">Exercice</th><th scope="col" title="${esc(sourcesOf(state.model.ctx, []).att)}">Attribué</th>${bo ? ['Engagé, BO', 'Payé, BO'].map(name => `<th scope="col" title="${esc(state.model.sources.bo)}">${name}</th>`).join('') : ''}</tr></thead><tbody>${own.map(item => line(item.year, cols(item.att || null, item.ae, item.cp))).join('')}`
      + `${Y.rest ? line('Non réparti', cols(Y.rest, null, null)) : ''}${line('Total', cols(row.values.att, Y.bo.ae, Y.bo.cp), 'is-tot')}${bo && row.known ? line('OPE, UB Invest', [undefined, row.values.ae, row.values.cp], 'is-tot') : ''}</tbody></table>` : '<p class="fv-mu">Rien reçu pour cette ligne.</p>';
    const fund = funds.length ? `<table class="fv-mini"><tbody>${funds.map(item => `<tr><th scope="row">${esc(item.label)}<span class="fv-mu">${esc([item.date ? F.frDate(item.date) : '', item.who && L.bailleurClass(item.who) !== 'inn' ? item.who : ''].filter(Boolean).map(text => ` · ${text}`).join(''))}</span></th><td><span>${esc(plain(item.amount))}</span></td></tr>`).join('')}</tbody></table>` : '<p class="fv-mu">Aucun financement dans le dernier envoi.</p>';
    const shares = row.projects.length ? `<h4>${row.projects.length > 1 ? 'Ses projets, fiche Grist' : 'Son projet, fiche Grist'}</h4><table class="fv-mini"><tbody>${row.projects.map(project => `<tr><th scope="row"><button type="button" class="fv-lk" data-fv-open="${esc(project.id)}" title="${esc(`Ouvre la fiche : ${project.titre || project.acronyme}`)}">${esc(project.label)}</button></th><td><span>${esc(plain((unit.projects.find(item => item.id === project.id) || {}).amount))}</span></td></tr>`).join('')}</tbody></table>` : '';
    return `<tr class="fv-d"><td colspan="${stepsNow().length + 3}">${why}<div class="fv-cols"><section><h4>Par exercice</h4>${years}</section><section><h4>Financements d'UB Invest</h4>${fund}${shares}</section><section><h4>L'OPE</h4>${opeHtml(row)}</section></div></td></tr>`;
  }
  function opeHtml(row) {
    const unit = row.unit, ctx = state.model.ctx;
    const ub = global.CoreUbLink ? global.CoreUbLink.projectLinkHtml(global.CoreUbLink.fromLines(ctx.lines.concat(row.bares.length ? global.DashboardPage.state.noOpeRaw || [] : []).filter(line => (row.bares.length ? row.bares.some(item => Number(line.id) === Number(item.exportId)) : row.keys.includes(L.opeKey(line.N_OPE))))), 'fv-lk') : '';
    const lines = unit.lineIds.map(id => ctx.ligneById.get(Number(id))).filter(Boolean);
    if (!lines.length) return `<p class="fv-mu">${row.offs.length ? 'Pas encore dans Grist : à importer.' : (row.bares.length ? 'Pas encore d\'OPE pour ce financement.' : 'Aucune ligne OPE reliée.')}</p>${ub}`;
    return lines.map(line => {
      const type = global.OpeType ? global.OpeType.typeOf(line) : '', code = CoreUtils.opeLabel ? CoreUtils.opeLabel(line) : line.N_OPE;
      const to = type === 'Reversement' && global.OpeReversement ? global.OpeReversement.targetsOf(line.id).map(item => item.name).filter(Boolean) : [];
      return `<div class="fv-ope" data-fv-line="${esc(line.id)}"><div class="fv-seg" role="group" aria-label="${esc(`Type de ${code}`)}">${F.TYPES.map(name => `<button type="button" data-fv-type="${name}" aria-pressed="${type === name}">${name}</button>`).join('')}</div>`
        + `<dl class="fv-kv">${row.start || row.end ? `<dt>Dates</dt><dd>${esc([row.start, row.end].map(day => (day ? F.frDate(day) : '…')).join(' → '))}</dd>` : ''}${type === 'Reversement' ? `<dt>Reversé à</dt><dd>${to.length ? esc(to.join(', ')) : '<span class="fv-wr">à choisir</span>'}</dd>` : ''}</dl>`
        + `<div class="fv-links"><button type="button" class="fv-lk" data-fv-ope title="${esc(`Ouvre la ligne ${code} : partenaire du reversement, installation, dates`)}">Ligne OPE</button>${ub}</div></div>`;
    }).join('');
  }

  // --- Dessin : la page --------------------------------------------------------------------------------------------------------------------------
  const emptyHtml = (title, text, action) => `<div class="fv-empty"><b>${esc(title)}</b><p>${esc(text)}</p>${action}</div>`;
  function bodyHtml() {
    if (state.status === 'error') return `<div class="fv-empty" role="alert"><b>Lecture impossible</b><p>${esc(state.error)}</p><button type="button" class="fv-b" data-fv-reload>Réessayer</button></div>`;
    if (state.status !== 'ready' || !tablesRead()) return '<p class="fv-empty" role="status">Lecture des données…</p>';
    if (state.tab === 'notes') return '<div class="fv-notes" id="fv-notes"><div id="fv-plan-root"></div><div id="fv-rh-root"></div></div>';
    const m = compute();
    countSoon();
    if (state.tab === 'import') return `${activeHtml(m)}${m.available ? IMP.html(m) : emptyHtml('Aucun montant d\'UB Invest', 'Le premier import se prépare sur la page Import UB Invest.', button('data-fv-lots', 'Aller à l\'import'))}`;
    if (!m.available) return emptyHtml('Aucun montant d\'UB Invest', 'Ils arrivent dans Grist avec le premier import.', button('data-fv-goimport', 'Aller à l\'import'));
    if (state.tab === 'struct') return activeHtml(m) + STR.html(m);
    if (!m.scoped.length) return activeHtml(m) + emptyHtml('Aucune OPE ici', state.settings.q.trim() ? `Rien ne correspond à « ${state.settings.q.trim()} » avec ces filtres.` : 'Aucune ligne ne correspond à ces filtres.', button('data-fv-clear', 'Effacer les filtres'));
    const part = m.years.length > 0;
    return `${activeHtml(m)}<div class="fv-card"><table class="fv-table" aria-label="La chaîne d'un euro, par programme et par OPE"><colgroup><col class="fv-c0"><col span="${stepsNow().length}" class="fv-c1"><col class="fv-c2"><col class="fv-c3"></colgroup><thead>${headHtml(m)}</thead>`
      + `<tbody>${m.groups.map(group => groupHtml(group) + (isOpen(group.name) ? group.rows.map(row => rowHtml(row, part)).join('') : '')).join('')}</tbody></table></div>`
      + (part ? `<p class="fv-note">L'attribué est celui des exercices choisis, pas celui du financement dépensé.${state.settings.bo ? ` Engagé et payé : ${esc(m.ctx.boDate ? `Import BO, données au ${F.frDate(m.ctx.boDate)}` : 'Import BO')}.` : ''} Installé, taux et « À faire » : tous exercices.</p>` : '');
  }
  function render() {
    const root = $('fv-root');
    if (!root || (!visible() && state.status !== 'ready')) return;
    const notes = state.tab === 'notes' && state.status === 'ready';
    if (notes && $('fv-notes')) return; // les notes gardent leur texte en cours : elles se redessinent elles-mêmes
    IMP.release();
    if (!$('fv-bar')) root.innerHTML = '<div class="fv-bar-row"><div class="fv-seg fv-tabs" id="fv-tabs" role="tablist" aria-label="Finance V2"></div><div class="fv-filters" id="fv-bar" role="search" aria-label="Filtres de Finance V2"></div></div><div id="fv-pop" class="fv-pop" role="dialog" aria-label="Réglages" hidden></div><div id="fv-body"></div><div id="fv-toast"></div>';
    const focus = keepFocus();
    $('fv-body').innerHTML = bodyHtml();
    // Le champ de recherche reste en place pendant la frappe : seuls les boutons à sa droite se redessinent.
    if (!$('fv-q')) $('fv-bar').innerHTML = barHtml();
    else { const next = document.createElement('div'); next.innerHTML = barHtml(); $('fv-ctls').replaceWith(next.querySelector('#fv-ctls')); if (document.activeElement !== $('fv-q')) $('fv-q').value = state.settings.q; }
    $('fv-tabs').innerHTML = tabsHtml(); $('fv-bar').hidden = state.tab === 'notes';
    drawPop(); drawToast(); focus();
    if (notes) openNotes(); else if (state.tab === 'import' || state.tab === 'struct') IMP.mount();
  }
  // Les notes : le plan d'engagement et le RH de la page Finance (mêmes tables, même enregistrement), côte à côte. L'exercice choisi ici reste ici.
  let notesPages = null;
  function openNotes() {
    if (!notesPages) {
      const isShown = () => visible() && state.tab === 'notes', create = global.FinanceNotesPages.create;
      notesPages = [
        create({ key: 'plan', id: 'fv-plan', view: VIEW_ID, root: 'fv-plan-root', title: 'Plan d\'engagement', heading: 'Plan d\'engagement', byYear: true, compact: true, isShown, year: { read: () => state.settings.planYear || null, save: year => { state.settings.planYear = year; saveSoon(); } }, fieldHelp: 'Texte libre, un par année, pour InnovationS, partagé avec toute l\'équipe.' }),
        create({ key: 'rh', id: 'fv-rh', view: VIEW_ID, root: 'fv-rh-root', title: 'RH', heading: 'RH', byYear: false, compact: true, isShown, fieldHelp: 'Texte libre, pour InnovationS, partagé avec toute l\'équipe.' })
      ];
    }
    notesPages.forEach(page => page.show());
  }
  // Après un redessin, le focus revient sur le même bouton : la page se parcourt au clavier sans repartir du début.
  function keepFocus() {
    const el = document.activeElement, root = $('fv-root');
    if (!el || !root.contains(el) || el.id === 'fv-q') return () => {};
    const attrs = Array.from(el.attributes).filter(attr => /^data-(fv-|value)/.test(attr.name)), holder = el.closest('[data-fv-item]') || el.closest('[data-fv-row]'), holderAttr = holder && holder.dataset.fvItem ? 'data-fv-item' : 'data-fv-row', inPop = !!el.closest('#fv-pop');
    if (el.id === 'fv-popq') { const at = el.selectionStart; return () => { const again = $('fv-popq'); if (again && again !== document.activeElement) { again.focus(); again.setSelectionRange(at, at); } }; }
    if (!attrs.length) return () => {};
    const inner = attrs.map(attr => `[${attr.name}="${CSS.escape(attr.value)}"]`).join('');
    return () => { const scope = inPop ? $('fv-pop') : root, again = scope.querySelector(`${holder ? `[${holderAttr}="${CSS.escape(holder.getAttribute(holderAttr))}"] ` : ''}${inner}`); if (again && again !== document.activeElement) again.focus({ preventScroll: true }); };
  }
  const openerOf = kind => document.querySelector(`#fv-root [data-fv-pop="${CSS.escape(kind)}"]`);
  function drawPop() {
    const pop = $('fv-pop'), opener = state.pop && openerOf(state.pop);
    pop.hidden = !opener;
    if (!opener) return;
    pop.innerHTML = popHtml(state.pop); pop.classList.toggle('is-wide', state.pop === 'filters'); pop.classList.toggle('is-pick', state.pop.startsWith('pick:'));
    const at = opener.getBoundingClientRect(), root = $('fv-root').getBoundingClientRect();
    pop.style.top = `${at.bottom - root.top + 6}px`;
    pop.style.left = `${Math.max(0, Math.min(at.left - root.left, root.width - pop.offsetWidth))}px`;
  }
  function closePop(focus) {
    if (!state.pop) return false;
    const opener = openerOf(state.pop);
    state.pop = ''; state.popQ = ''; $('fv-pop').hidden = true;
    if (opener) { opener.setAttribute('aria-expanded', 'false'); if (focus) opener.focus(); }
    return true;
  }
  // Le retour d'un geste : ce qui est écrit, ou la raison exacte du refus (elle reste jusqu'à ce qu'on la ferme).
  let toastTimer = 0;
  function drawToast() {
    const host = $('fv-toast'), toast = state.toast;
    if (host) host.innerHTML = toast ? `<div class="pc-toast${toast.failed ? ' is-bad' : ''}" role="${toast.failed ? 'alert' : 'status'}"><span>${esc(toast.text)}</span>${toast.act ? button('data-fv-again', toast.act.label) : ''}${button('data-fv-untoast', 'Fermer', '', 'is-quiet')}</div>` : '';
  }
  // `act` : { label, run }, le bouton du message (« Réessayer », « Annuler », « Relire »).
  function say(text, failed, act) {
    state.toast = { text, failed: !!failed, act: act || null };
    clearTimeout(toastTimer);
    if (!failed) toastTimer = setTimeout(() => { state.toast = null; drawToast(); }, 14000);
    drawToast();
  }

  // --- Écritures : un clic, une écriture, un message ------------------------------------------------------------------------------------------------
  let writing = false;
  // `run` rend { ok, message }. Le bouton dit qu'il écrit ; un échec donne la raison exacte et « Réessayer ».
  async function write(run, target, busy) {
    if (writing) return;
    writing = true;
    const label = target && target.textContent;
    if (target) { CoreUtils.greyOut(target, 'Écriture en cours'); target.textContent = busy || 'Écriture…'; }
    let outcome;
    try { outcome = await run(); } catch (err) { outcome = { ok: false, message: CoreUtils.failureReason(err, { what: 'écriture dans Grist' }) }; }
    writing = false;
    if (target && target.isConnected) { CoreUtils.greyOut(target, ''); target.textContent = label; }
    if (outcome.ok) say(plainMessage(outcome.message), false, outcome.go || (outcome.lot ? { label: 'Annuler', run: () => write(() => IH().undoLotNow(outcome.lot)) } : null));
    else say(`✕ Non écrit : ${outcome.message}`, true, outcome.final ? null : { label: 'Réessayer', run: () => write(run) });
    render();
  }
  const IH = () => global.ImportHistoriquePage;
  // « (lot …, annulable dans l'import) » : ici, le bouton « Annuler » le dit et le fait.
  const plainMessage = message => String(message || '').replace(/\s*\(lot [^()]*annulable[^()]*\)/g, '');
  const importPage = method => { const page = global.ImportHistoriquePage; if (!page || typeof page[method] !== 'function') throw new Error('l\'import n\'est pas disponible ici'); return page; };
  async function setType(ligneId, type) {
    const line = table('Lignes_OPE').find(row => Number(row.id) === ligneId);
    if (!line) return { ok: false, message: 'cette ligne OPE n\'existe plus dans Grist.' };
    await CoreGrist.ensureColumns('Lignes_OPE', [global.CoreOpes.lineTypeColumn()]);
    const column = global.CoreOpes.lineTypeColumn().id;
    await global.CoreWrite.updateRow('Lignes_OPE', ligneId, { [column]: type }, { before: line });
    CoreState.setTable('Lignes_OPE', table('Lignes_OPE').map(row => (Number(row.id) === ligneId ? Object.assign({}, row, { [column]: type }) : row)));
    return { ok: true, message: `✓ ${CoreUtils.opeLabel ? CoreUtils.opeLabel(line) : line.N_OPE} : type ${type} (Ctrl+Z pour annuler).` };
  }
  function setTab(tab) { closePop(); state.tab = TABS.some(([key]) => key === tab) ? tab : 'dash'; render(); }
  // Ce que seul l'import sait écrire (créer la ligne OPE et la relier) : l'onglet Import de cette page, sur cette ligne.
  function goImport(row, node) { IMP.focusRow(row, node); setTab('import'); IMP.reveal(); }
  // Une ligne de l'import vue dans le Dashboard : son programme ouvert, sa ligne dépliée.
  function show(row) {
    if (!row) return;
    state.step = ''; state.row = row.id; state.open.add(state.settings.group === 'axe' ? row.axe : row.programme); setTab('dash');
    const line = document.querySelector(`#fv-root tr[data-fv-row="${CSS.escape(row.id)}"]`); if (line) line.scrollIntoView({ block: 'center' });
  }

  // « Signaler » : le message, prêt à copier. Rien n'est envoyé, rien n'est écrit.
  // Quand plusieurs personnes peuvent répondre (OPE absente de l'envoi : à rattacher, numéro à vérifier, fiche à relire), un choix au-dessus du message : le titre et la demande suivent.
  function openMessage(row, from) {
    const asks = row.issue.asks || [], modal = document.createElement('div');
    modal.className = 'cp-modal cp-person-modal fv-mail'; modal.id = 'fv-mail';
    modal.innerHTML = `<div class="cp-box" role="dialog" aria-modal="true" aria-labelledby="fv-mail-t"><div class="cp-head"><h2 id="fv-mail-t">Signaler à ${esc(row.issue.to)}</h2><button type="button" data-cp-close aria-label="Fermer">×</button></div>`
      + `<div class="cp-body">${asks.length ? `<div class="fv-chips fv-asks" role="group" aria-label="Ce qu'on demande">${asks.map((item, i) => chip(`data-fv-ask="${i}"`, item.short, i === 0)).join('')}</div>` : ''}<p class="fv-msg" id="fv-mail-m">${esc(F.messageOf(row))}</p></div><div class="cp-actions"><button type="button" class="fv-b is-quiet" data-cp-cancel>Fermer</button><button type="button" class="fv-b is-full" data-fv-copy>Copier le message</button></div></div>`;
    const close = () => { modal.remove(); const again = from && document.querySelector(`#fv-root [data-fv-row="${CSS.escape(row.id)}"] [data-fv-mail]`); if (again) again.focus({ preventScroll: true }); };
    modal.addEventListener('click', event => {
      const pick = event.target.closest('[data-fv-ask]');
      if (pick) {
        const item = asks[Number(pick.dataset.fvAsk)];
        modal.querySelectorAll('[data-fv-ask]').forEach(el => el.setAttribute('aria-pressed', String(el === pick)));
        $('fv-mail-t').textContent = `Signaler à ${item.to}`; $('fv-mail-m').textContent = F.messageOf(row, item);
        return;
      }
      if (event.target === modal || event.target.closest('[data-cp-close], [data-cp-cancel]')) { close(); return; }
      if (event.target.closest('[data-fv-copy]')) Promise.resolve(global.CoreCopy.copyText($('fv-mail-m').textContent)).then(ok => { if (ok) { close(); say('Message copié.'); } else { global.getSelection().selectAllChildren($('fv-mail-m')); say('Copie bloquée par le navigateur : le message est sélectionné, Ctrl+C le copie.', true); } });
    });
    document.body.appendChild(modal);
    modal.querySelector('[data-fv-copy]').focus();
  }

  // --- Événements ------------------------------------------------------------------------------------------------------------------------------------
  const flip = (values, value) => (values.includes(value) ? values.filter(item => item !== value) : values.concat(value));
  const clearAll = () => { state.step = ''; state.popQ = ''; const q = $('fv-q'); if (q) q.value = ''; set({ q: '', prog: [], statut: [], type: [], neg: false, group: 'prog', years: [] }); };
  const rowOf = el => { const holder = el.closest('[data-fv-row]') || (el.closest('.fv-d') || {}).previousElementSibling; return holder && state.model ? (state.model.scoped || state.model.rows).find(row => row.id === holder.dataset.fvRow) || null : null; };
  const toggleRow = row => { state.row = state.row === row.id ? '' : row.id; render(); };
  // Un attribut = un geste. Rien ici ne connaît la forme du tableau.
  const ACTIONS = {
    'data-fv-pop': el => { const kind = el.dataset.fvPop, was = state.pop; closePop(); if (was !== kind) { state.pop = kind; el.setAttribute('aria-expanded', 'true'); drawPop(); if (kind.startsWith('pick:') && $('fv-popq')) $('fv-popq').focus(); } },
    'data-fv-fin': el => { const fin = el.dataset.fvFin; closePop(true); set({ fin }); },
    'data-fv-year': el => { const year = el.dataset.fvYear; set({ years: year === 'all' ? [] : F.clean({ years: flip(state.settings.years, Number(year)) }).years }); },
    'data-fv-bo': () => set({ bo: !state.settings.bo }),
    'data-fv-toggle': el => { const key = el.dataset.fvToggle; set({ [key]: flip(state.settings[key], el.dataset.value) }); },
    'data-fv-group': () => set({ group: state.settings.group === 'axe' ? 'prog' : 'axe' }),
    'data-fv-neg': () => set({ neg: !state.settings.neg }),
    'data-fv-off': el => { const key = el.dataset.fvOff; if (key === 'step') { state.step = ''; render(); } else if (key === 'neg') set({ neg: false }); else if (key === 'group') set({ group: 'prog' }); else set({ [key]: state.settings[key].filter(item => item !== el.dataset.value) }); },
    'data-fv-clear': clearAll,
    'data-fv-step': el => { const step = el.dataset.fvStep; closePop(); state.step = state.step === step ? '' : step; state.row = ''; render(); },
    'data-fv-fold': () => { const names = state.model.groups.map(group => group.name), every = names.every(name => state.open.has(name)); state.open = new Set(every ? [] : names); if (every) { state.row = ''; if (state.step) state.step = ''; } render(); },
    'data-fv-group-name': el => { const name = el.dataset.fvGroupName; if (state.open.has(name)) state.open.delete(name); else state.open.add(name); render(); },
    'data-fv-toggle-row': el => { const row = rowOf(el); if (row) toggleRow(row); },
    'data-fv-take': el => { const ids = rowOf(el).unit.lineIds; write(() => importPage('takeLigneAmountsNow').takeLigneAmountsNow(ids), el, 'Mise à jour…'); },
    'data-fv-rangs': el => { const ids = rowOf(el).projects.map(project => Number(project.id)); write(() => importPage('fixRangsNow').fixRangsNow(ids), el, 'Rangement…'); },
    'data-fv-type': el => { const id = Number(el.closest('[data-fv-line]').dataset.fvLine), type = el.dataset.fvType; if (el.getAttribute('aria-pressed') !== 'true') write(() => setType(id, type)); },
    'data-fv-tab': el => setTab(el.dataset.fvTab),
    'data-fv-import': el => goImport(rowOf(el)),
    'data-fv-goimport': () => goImport(null),
    'data-fv-mail': el => openMessage(rowOf(el), el),
    'data-fv-open': el => { const row = table('Projets').find(item => String(item.id) === el.dataset.fvOpen); if (row && global.ProjectModal) global.ProjectModal.open(row, { tab: 'budget' }); },
    'data-fv-ope': el => { if (typeof global.openEditOpeModal === 'function') global.openEditOpeModal(Number(el.closest('[data-fv-line]').dataset.fvLine), () => render()); },
    'data-fv-reload': () => load(true),
    'data-fv-again': () => { const run = state.toast && state.toast.act && state.toast.act.run; state.toast = null; drawToast(); if (run) run(); },
    'data-fv-untoast': () => { state.toast = null; clearTimeout(toastTimer); drawToast(); }
  };
  const shared = { state, render, sourcesOf, write, say, button, doHtml: row => doHtml(row), actsHtml: row => actsHtml(row), setTab: tab => setTab(tab), rowOf, show, closePop: () => closePop(), goImport: (row, node) => goImport(row, node) };
  IMP.install(shared); STR.install(shared);
  Object.assign(ACTIONS, IMP.actions, STR.actions);
  const SELECTOR = Object.keys(ACTIONS).map(name => `[${name}]`).join(',');
  function onClick(event) {
    const el = event.target.closest(SELECTOR);
    if (el) { if (!el.disabled) ACTIONS[Object.keys(ACTIONS).find(name => el.hasAttribute(name))](el); return; }
    if (event.target.closest('button, a, input, .pc-acts') || String(global.getSelection())) return; // un texte qu'on vient de sélectionner n'est pas un clic sur la ligne
    const line = event.target.closest('tr[data-fv-srow]'), more = line && line.querySelector('[data-fv-stoggle]'); // onglet Structure : la ligne montre ses financements
    if (line) { if (more) STR.actions['data-fv-stoggle'](more); return; }
    const tr = event.target.closest('tr[data-fv-row]');
    if (tr) { const row = rowOf(tr); if (row) toggleRow(row); }
  }
  function onInput(event) {
    if (event.target.id === 'fv-q') { state.settings.q = event.target.value; state.step = ''; saveSoon(); render(); }
    if (event.target.id === 'fv-popq') { state.popQ = event.target.value; $('fv-popl').innerHTML = state.pop.startsWith('pick:') ? IMP.pickList() : popProgrammes(); }
  }
  function init() {
    const view = $(VIEW_ID);
    if (!view || view.dataset.fvWired) return;
    view.dataset.fvWired = '1';
    view.addEventListener('click', onClick); view.addEventListener('input', onInput); view.addEventListener('change', IMP.onChange);
    // Un clic ailleurs et Échap ferment le menu ouvert, où que soit le clic (règle du 10/12/2026).
    document.addEventListener('click', event => { if (state.pop && !event.target.closest('#fv-pop, #fv-root [data-fv-pop]')) closePop(); }, true);
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !event.defaultPrevented && closePop(true)) event.preventDefault(); });
    global.addEventListener('resize', () => { if (state.pop) drawPop(); });
    // La page lit à l'instant où elle apparaît, quel que soit le chemin (barre, nouvel onglet, flèches ‹ ›) ; cachée, elle ne lit rien.
    new MutationObserver(() => { if (visible()) load(false); else { closePop(); IMP.release(); } }).observe(view, { attributes: true, attributeFilter: ['class'] });
    if (visible()) load(false);
  }
  // Une écriture ou un enregistrement, ici ou ailleurs : l'application a relu les tables et l'envoi, le tableau se refait dessus.
  global.addEventListener('tables-refreshed', () => { if (visible() && state.status === 'ready') render(); });

  async function open() {
    if (global.SuiviApp && typeof global.SuiviApp.showView === 'function') global.SuiviApp.showView(VIEW_ID);
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.view === VIEW_ID));
    await load(false);
  }
  function resetState() { saveSoon.cancel(); clearTimeout(toastTimer); IMP.resetState(); STR.resetState(); if (notesPages) notesPages.forEach(page => page.resetState()); Object.assign(state, fresh()); const root = $('fv-root'); if (root) root.innerHTML = ''; }

  global.renderFinanceV2 = () => { if (visible() && state.status === 'ready') render(); };
  global.FinanceV2Page = { open, load, render, resetState, state, savePreferences, init };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(window);
