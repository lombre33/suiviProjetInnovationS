/**
 * Non-regression suite: accessibilité relevée par l'audit Gw audit (axe F, RGAA 3.2 contrastes, 9.1 titres, 11.9 intitulés de boutons).
 *  - les couleurs de texte de la barre de navigation, du sous-statut des cartes et des pastilles vertes atteignent 4,5:1 (WCAG AA) sur leur fond ;
 *  - toute page de départ garde un titre h2 avant les titres h3 des colonnes du Kanban (aucun saut de niveau depuis le h1) ;
 *  - un bouton sans texte visible porte un nom (title ou aria-label) dans index.html.
 */
(function () {
  'use strict';

  const read = async url => { const r = await fetch(url + '?a11y=' + Date.now()); if (!r.ok) throw new Error(`${url} : HTTP ${r.status}`); return r.text(); };
  const luminance = hex => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  // Jeton de couleur de :root, en #rrggbb (une écriture #rgb est développée).
  const token = (css, name) => {
    const m = new RegExp(`--${name}\\s*:\\s*#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\\b`).exec(css);
    if (!m) throw new Error(`jeton --${name} introuvable`);
    return '#' + (m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1]);
  };
  const ruleOf = (css, selector) => { const m = new RegExp(`(?:^|\\n|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css); return m ? m[1] : ''; };

  describe('Accessibilité — contrastes de texte (WCAG AA, 4,5:1)', () => {
    it('le texte « muted » (barre de navigation, libellés) atteint 4,5:1 sur le fond du bandeau, le blanc et le fond de page', async () => {
      const css = await read('../style.css');
      const muted = token(css, 'text-muted');
      ['surface-sunken', 'surface', 'bg'].forEach(bg => {
        const r = ratio(muted, token(css, bg));
        assertTrue(r >= 4.5, `--text-muted ${muted} sur --${bg} ${token(css, bg)} : ${r.toFixed(2)}:1`);
      });
    });

    it('le texte vert de la pastille « Archivée » atteint 4,5:1 sur son fond vert clair ; « Convention » (un repère de type, plus un « validé » : audit M7) est grise et lisible aussi', async () => {
      const css = await read('../style.css');
      const r = ratio(token(css, 'success-text'), token(css, 'success-soft'));
      assertTrue(r >= 4.5, `--success-text sur --success-soft : ${r.toFixed(2)}:1`);
      const convention = ruleOf(await read('../kanban.css'), '.convention-badge');
      assertIncludes(convention, 'color:var(--text-muted)');
      assertIncludes(convention, 'background:var(--surface-sunken)');
      const rc = ratio(token(css, 'text-muted'), token(css, 'surface-sunken'));
      assertTrue(rc >= 4.5, `--text-muted sur --surface-sunken : ${rc.toFixed(2)}:1`);
      assertIncludes(await read('../css/administratif.css'), '.admin-done-badge {');
      const admin = ruleOf(await read('../css/administratif.css'), '.admin-done-badge');
      assertIncludes(admin, 'color:var(--success-text)');
    });

    it('les textes du Kanban (sous-statut d\'une carte, « Aucun projet », colonnes masquées) n\'utilisent plus le gris « faint » (2,6:1 sur blanc)', async () => {
      const kanban = await read('../kanban.css');
      ['.project-substatus', '.kanban-empty', '.kanban-hidden-label'].forEach(selector => {
        assertFalse(ruleOf(kanban, selector).includes('--text-faint'), `${selector} utilise --text-faint`);
      });
    });
  });

  describe('Accessibilité — structure de index.html', () => {
    it('la vue Projets commence par un titre h2 (masqué) : les titres h3 des colonnes ne sautent plus de niveau depuis le h1', async () => {
      const doc = new DOMParser().parseFromString(await read('../index.html'), 'text/html');
      const view = doc.getElementById('view-projects');
      const first = view.firstElementChild;
      assertEqual(first.tagName, 'H2');
      assertTrue(first.classList.contains('visually-hidden'), 'le titre doit rester invisible (aucune hauteur de plus)');
    });

    it('un bouton sans texte visible porte un nom (title ou aria-label)', async () => {
      const doc = new DOMParser().parseFromString(await read('../index.html'), 'text/html');
      const unnamed = Array.from(doc.querySelectorAll('button')).filter(button => {
        const clone = button.cloneNode(true);
        clone.querySelectorAll('svg, [aria-hidden="true"]').forEach(node => node.remove());
        return !clone.textContent.trim() && !button.getAttribute('aria-label') && !button.getAttribute('title') && !button.getAttribute('aria-labelledby');
      });
      assertEqual(unnamed.length, 0, 'boutons sans nom : ' + unnamed.map(b => b.id || b.className).join(', '));
    });
  });
})();
