/** Ordre du jour imprimable (page Instances, demande d'Antoine du 08/12/2026) :
 * « Un bouton qui me sort un joli PDF en impression navigateur avec l'ODJ complet et les timings, les prénoms des gens en entier : juste heures, projet, type (validation,
 * discussion…), qui présente (nom complet), qui est invité. Ça peut être sur plusieurs lignes pour un seul point si ça dépasse. »
 *
 * Une feuille A4 en PAYSAGE (six colonnes lisibles, noms complets) : en-tête (instance, séance, date, horaire, lieu), puis un tableau, une ligne par point, ses sous-points juste dessous,
 * les points en option à part, sans horaire. Rien n'est coupé : une cellule qui déborde passe à la ligne ; aucune ligne n'est scindée entre deux pages et l'en-tête du tableau se répète.
 * Jamais de notes (internes), jamais de cellule vide : un tiret quand il n'y a rien (projet, présentateur, invités).
 *
 * Logique pure, sans DOM ni Grist : `buildSheet` met en forme (noms, horaires), `sheetHtml` écrit le document. L'ouverture de la fenêtre d'impression est dans page-instances.js.
 */
(function (global) {
  'use strict';

  const DASH = '—';
  const DOWS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const pad = n => String(n).padStart(2, '0');
  const hhmm = min => pad(Math.floor(min / 60)) + ':' + pad(min % 60);
  const esc = value => String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const clean = value => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  const dur = n => { const h = Math.floor(n / 60), m = n % 60; return !h ? m + ' min' : h + ' h' + (m ? ' ' + pad(m) : ''); };

  // « lundi 23 novembre 2026 » (jamais deux jours qui se suivent par fuseau : la date est lue comme un jour du calendrier).
  function longDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) return '';
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return DOWS[d.getUTCDay()] + ' ' + Number(m[3]) + (Number(m[3]) === 1 ? 'er' : '') + ' ' + MONTHS[Number(m[2]) - 1] + ' ' + m[1];
  }
  const cap = text => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text);

  // Entrée : { instanceName, num, date (ISO), startMin, lastEnd, salle, rows (les points dans l'ordre de passage, chacun avec `subRows`), personName(id), projectLabel(id),
  //            guestPerson(guestId) → id de la personne, natureLabel(nature), now (Date, pour « Édité le »), seanceEnd (fin de la séance, minutes) }.
  function buildSheet(input) {
    const nameOf = id => clean(input.personName(id)) || DASH;
    const people = ids => (ids || []).map(nameOf);
    const guestsOf = p => {
      const seen = {};
      return (p.invites || []).map(gid => input.guestPerson(gid)).filter(id => id != null && !seen[id] && (seen[id] = true)).map(nameOf).sort((a, b) => a.localeCompare(b, 'fr'));
    };
    const line = (row, kind) => {
      const p = row.p, timed = kind !== 'option';
      return {
        kind,
        start: timed ? hhmm(row.start) : '', end: timed && row.end > row.start ? hhmm(row.end) : '', duree: timed && row.end > row.start ? dur(row.end - row.start) : '',
        titre: clean(p.titre) || 'Sans titre',
        projets: (p.projets || []).map(id => clean(input.projectLabel(id)) || DASH),
        type: clean(input.natureLabel(p.nature)) || DASH,
        presentateurs: people(p.presentateurs),
        invites: guestsOf(p)
      };
    };
    const rows = [], options = [];
    (input.rows || []).forEach(row => {
      const bucket = row.option ? options : rows, kind = row.option ? 'option' : 'point';
      bucket.push(line(row, kind));
      (row.subRows || []).forEach(sub => bucket.push(line(sub, row.option ? 'option-sub' : 'sub')));
    });
    const startMin = Number(input.startMin) || 0, lastEnd = Number(input.lastEnd) || startMin;
    const endMin = input.seanceEnd != null ? Number(input.seanceEnd) : lastEnd;
    const date = longDate(input.date);
    const nPoints = rows.filter(r => r.kind === 'point').length + options.filter(r => r.kind === 'option').length, nOptions = options.filter(r => r.kind === 'option').length;
    return {
      title: 'Ordre du jour',
      instance: clean(input.instanceName) || DASH,
      seance: clean(input.num) ? 'séance n°' + clean(input.num) : 'séance',
      meta: [date ? cap(date) : 'Date à fixer', hhmm(startMin) + ' – ' + hhmm(endMin)].concat(clean(input.salle) ? [clean(input.salle)] : []),
      summary: nPoints + ' point' + (nPoints > 1 ? 's' : '') + (nOptions ? ' dont ' + nOptions + ' en option' : '') + ' · ' + dur(Math.max(0, lastEnd - startMin)) + ' · fin prévue à ' + hhmm(lastEnd),
      rows, options,
      issued: input.now instanceof Date ? pad(input.now.getDate()) + '/' + pad(input.now.getMonth() + 1) + '/' + input.now.getFullYear() : '',
      fileTitle: 'ODJ ' + (clean(input.instanceName) || 'instance') + (clean(input.num) ? ' n°' + clean(input.num) : '') + (/^\d{4}-\d{2}-\d{2}/.test(String(input.date || '')) ? ' - ' + String(input.date).slice(0, 10) : '')
    };
  }

  const names = list => (list.length ? '<ul class="names">' + list.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '<span class="none">' + DASH + '</span>');
  // Une ligne : Horaire · Type · Sujet · Projet · Présenté par · Invités (Antoine, 08/12/2026 : « heure, type, nom »). Le type colore aussi la barre de gauche de la ligne.
  function rowHtml(r) {
    const sub = r.kind === 'sub' || r.kind === 'option-sub', option = r.kind === 'option' || r.kind === 'option-sub';
    const time = option ? '<span class="none">' + DASH + '</span>'
      : '<b>' + esc(r.start) + '</b>' + (r.end ? '<span class="to">→ ' + esc(r.end) + '</span><span class="dur">' + esc(r.duree) + '</span>' : '');
    const nat = esc(r.type.toLowerCase());
    return '<tr class="' + (sub ? 'sub' : 'pt') + ' t-' + nat + '"><td class="time">' + time + '</td>'
      + '<td class="type"><span class="nat n-' + nat + '">' + esc(r.type) + '</span></td>'
      + '<td class="subj"><span class="ttl">' + esc(r.titre) + '</span></td>'
      + '<td class="proj">' + (r.projets.length ? r.projets.map(p => '<span class="pj">' + esc(p) + '</span>').join('') : '<span class="none">' + DASH + '</span>') + '</td>'
      + '<td class="pres">' + names(r.presentateurs) + '</td><td class="inv">' + names(r.invites) + '</td></tr>';
  }

  // Habillage : les couleurs de la page Instances (validation bleu, discussion violet, information gris), sobre à l'impression ; l'étiquette de type reste lisible en noir et blanc.
  const CSS = '@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}'
    + 'html{-webkit-print-color-adjust:exact;print-color-adjust:exact}'
    + 'body{margin:0;padding:12mm;font:9.5pt/1.4 "Helvetica Neue",Arial,"Liberation Sans",sans-serif;color:#1b2430;background:#fff}'
    + '@media print{body{padding:0}}'
    + '.head{display:flex;justify-content:space-between;align-items:flex-end;gap:16pt;padding-bottom:10pt;border-bottom:3pt solid #2f6fed}'
    + '.kicker{margin:0 0 3pt;font-size:8.5pt;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#2f6fed}'
    + 'h1{margin:0;font-size:22pt;line-height:1.1;letter-spacing:-.01em}h1 span{font-weight:500;color:#5d6779}'
    + '.meta{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:5pt;margin:0;padding:0;list-style:none}'
    + '.meta li{padding:3pt 10pt;border-radius:99pt;background:#eef1f6;font-size:10pt;font-weight:700;max-width:100%;overflow-wrap:anywhere}'
    + '.sum{margin:8pt 0 12pt;color:#5d6779;font-size:9.5pt}'
    + 'table{width:100%;border-collapse:collapse;table-layout:fixed}'
    + 'thead{display:table-header-group}'
    + 'th{padding:5pt;background:#f1f4f9;text-align:left;font-size:7.5pt;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#5d6779}'
    + 'th:first-child{border-radius:6pt 0 0 6pt;padding-left:9pt}th:last-child{border-radius:0 6pt 6pt 0}'
    + 'td{padding:8pt 5pt;border-bottom:.5pt solid #dfe4ec;vertical-align:top;overflow-wrap:anywhere}'
    + 'tr{break-inside:avoid;page-break-inside:avoid}'
    + 'th.c-time,td.time{width:23mm}th.c-type,td.type{width:30mm}th.c-subj{width:54mm}th.c-proj,td.proj{width:30mm}th.c-pres,td.pres{width:38mm}'
    + 'td.time{padding-left:9pt;border-left:3pt solid #c9d0db}tr.t-validation td.time{border-left-color:#2f6fed}tr.t-discussion td.time{border-left-color:#8a6bdc}'
    + 'td.time b{display:block;font-size:11pt;line-height:1.2}td.time .to,td.time .dur{display:block;color:#5d6779;font-size:8.5pt}'
    + '.ttl{font-weight:700;font-size:10.5pt}'
    + 'tr.sub td{border-bottom-style:dotted;background:#fafbfd}tr.sub td.subj{padding-left:20pt;position:relative}'
    + 'tr.sub td.subj::before{content:"";position:absolute;left:8pt;top:3pt;height:8pt;width:7pt;border-left:1pt solid #8b95a5;border-bottom:1pt solid #8b95a5}'
    + 'tr.sub .ttl{font-weight:600;font-size:9.5pt}tr.sub td.time b{font-size:9.5pt}'
    + '.nat{display:inline-block;max-width:100%;padding:1.5pt 6pt;border:.75pt solid #d3d9e3;border-radius:99pt;background:#eef1f6;color:#5d6779;font-weight:800;font-size:8pt;white-space:nowrap}'
    + '.nat.n-validation{background:#e8f0fe;border-color:#c7dbfd;color:#2558c4}.nat.n-discussion{background:#f0eafe;border-color:#d9ccf8;color:#5b3cc4}'
    + '.pj{display:inline-block;max-width:100%;overflow-wrap:break-word;margin:0 3pt 3pt 0;padding:1.5pt 7pt;border-radius:99pt;background:#e8f0fe;color:#2558c4;font-weight:700;font-size:8.5pt}'
    + 'ul.names{margin:0;padding:0;list-style:none;font-size:9pt;line-height:1.35}ul.names li{display:inline-block;max-width:100%}ul.names li:not(:last-child)::after{content:";\\00a0 ";white-space:pre}'
    + 'td.pres ul.names{font-weight:600}'
    + '.none{color:#a2abb9}'
    + 'tr.optgh td{padding:16pt 9pt 6pt;border-bottom:1pt solid #c9d0db;background:none;font-size:7.5pt;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#5d6779}'
    + '.foot{margin-top:14pt;padding-top:6pt;border-top:.5pt solid #dfe4ec;color:#8b95a5;font-size:8pt;text-align:right}';

  function sheetHtml(sheet) {
    const head = '<header class="head"><div><p class="kicker">' + esc(sheet.title) + '</p><h1>' + esc(sheet.instance) + ' <span>· ' + esc(sheet.seance) + '</span></h1></div>'
      + '<ul class="meta">' + sheet.meta.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></header><p class="sum">' + esc(sheet.summary) + '</p>';
    const cols = '<thead><tr><th class="c-time">Horaire</th><th class="c-type">Type</th><th class="c-subj">Sujet</th><th class="c-proj">Projet</th><th class="c-pres">Présenté par</th><th class="c-inv">Invités</th></tr></thead>';
    const body = sheet.rows.map(rowHtml).join('')
      + (sheet.options.length ? '<tr class="optgh"><td colspan="6">En option · sans horaire</td></tr>' + sheet.options.map(rowHtml).join('') : '');
    return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>' + esc(sheet.fileTitle) + '</title><style>' + CSS + '</style></head><body>' + head
      + '<table class="odj">' + cols + '<tbody>' + (body || '<tr><td colspan="6"><span class="none">' + DASH + ' Aucun point</span></td></tr>') + '</tbody></table>'
      + (sheet.issued ? '<p class="foot">Édité le ' + esc(sheet.issued) + '</p>' : '') + '</body></html>';
  }

  global.InstancesPrint = { buildSheet, sheetHtml, longDate, DASH };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.InstancesPrint;
})(typeof window !== 'undefined' ? window : globalThis);
