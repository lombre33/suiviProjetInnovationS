/**
 * Liens et courriers sans danger — audit du 15/12/2026, constat M13 (lot 4, 17/12/2026).
 *
 * Trois règles qui n'étaient pas les mêmes d'une page à l'autre :
 *  1. un lien venu de Grist (saisi à la main ou écrit directement dans la table) ne s'ouvre que s'il est http(s) : UNE fonction pour toutes les pages (CoreUtils.normalizeLink / safeLink) ;
 *  2. le HTML d'un courrier (modèle de Publipostage+) est nettoyé par LISTE BLANCHE de balises et d'attributs, pas par une liste de balises à retirer ;
 *  3. un message qui dit quoi faire a son bouton (zéro impasse) : la ligne « Installé pas reçu » du Contrôle a « Ouvrir l'import » (testé dans suite-controle-gestion.js).
 * Les pages Administratif et Instances sont testées dans leurs suites (suite-administratif*.js, suite-instances-complements.js).
 */
(function () {
  'use strict';

  const U = () => window.CoreUtils;
  // Le HTML piégé est lu dans un document inerte (DOMParser) : rien ne se charge, rien ne s'exécute pendant le test.
  // La page de tests applique la vraie CSP, qui note volontairement les gestionnaires « en ligne » du HTML piégé : ces blocages attendus sont retirés
  // de la liste que la dernière suite vérifie (comme dans suite-visa-mail.js), par le dernier test du bloc.
  let cspMark = null;
  const inert = html => {
    if (cspMark === null && window.CoreCsp) cspMark = window.CoreCsp.violations().length;
    return new DOMParser().parseFromString('<!doctype html><body>' + html, 'text/html').body;
  };
  const clean = html => { const body = inert(html); window.VisaMail.sanitizeHtml(body); return body; };

  describe('Liens sûrs — une seule règle pour toutes les pages (CoreUtils.normalizeLink / safeLink)', function () {
    const accepted = [
      ['https://exemple.fr/dossier', 'https://exemple.fr/dossier'],
      ['http://exemple.fr', 'http://exemple.fr/'],
      ['  https://exemple.fr/a b  ', 'https://exemple.fr/a%20b'],
      ['exemple.fr/dossier', 'https://exemple.fr/dossier'],
      ['monserveur:8080/doc', 'https://monserveur:8080/doc'],
      ['HTTPS://EXEMPLE.FR', 'https://exemple.fr/']
    ];
    const refused = ['javascript:alert(1)', ' JaVa\tScript:alert(1)', 'java\nscript:alert(1)', 'vbscript:x', 'data:text/html,<script>alert(1)</script>', 'file:///etc/passwd', 'ftp://exemple.fr/x', 'blob:https://exemple.fr/uuid', 'mailto:a@b.fr', 'chrome://settings', 'about:blank', 'view-source:https://x.fr'];

    it('accepte http(s) (https:// ajouté à une adresse sans schéma, « hôte:port » n\'est pas un schéma)', function () {
      accepted.forEach(([raw, expected]) => {
        assertEqual(U().normalizeLink(raw).value, expected, 'normalizeLink ' + JSON.stringify(raw));
        assertEqual(U().safeLink(raw), expected, 'safeLink ' + JSON.stringify(raw));
      });
    });

    it('refuse tout autre schéma, avec une raison, et safeLink rend alors une chaîne vide (jamais un href, jamais un window.open)', function () {
      refused.forEach(raw => {
        const parsed = U().normalizeLink(raw);
        assertTrue(!!parsed.error && parsed.value === undefined, 'refusé : ' + JSON.stringify(raw) + ' → ' + JSON.stringify(parsed));
        assertEqual(U().safeLink(raw), '', 'safeLink vide : ' + JSON.stringify(raw));
      });
    });

    it('une valeur vide est permise (le lien est effacé), sans erreur', function () {
      [null, undefined, '', '   '].forEach(raw => assertDeepEqual(U().normalizeLink(raw), { value: '' }, JSON.stringify(raw)));
      assertEqual(U().safeLink(''), '');
    });

    it('la page Administratif utilise cette règle (plus de copie) : aucune expression régulière de schéma dans page-administratif.js', async function () {
      const text = await (await fetch('../js/pages/page-administratif.js', { cache: 'no-store' })).text();
      assertTrue(/CoreUtils\.normalizeLink/.test(text) && /CoreUtils\.safeLink/.test(text), 'Administratif délègue à CoreUtils');
      assertFalse(/\^\[a-z\]\[a-z0-9\+\.-\]\*:/.test(text), 'la règle n\'est plus recopiée dans la page');
    });
  });

  describe('Courrier — nettoyage du HTML d\'un modèle par liste blanche (VisaMail.sanitizeHtml)', function () {
    const ALLOWED_TAGS = new Set(['a', 'abbr', 'address', 'article', 'aside', 'b', 'bdi', 'bdo', 'big', 'blockquote', 'br', 'caption', 'center', 'cite', 'code', 'col', 'colgroup', 'dd', 'del', 'details', 'dfn', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'font', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'i', 'img', 'ins', 'kbd', 'li', 'main', 'mark', 'nav', 'ol', 'p', 'pre', 'q', 's', 'samp', 'section', 'small', 'span', 'strike', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'time', 'tr', 'tt', 'u', 'ul', 'var', 'wbr']);

    it('la mise en forme d\'un courrier est gardée : titres, gras, listes, tableau (colspan), classes, styles simples, attributs data-*', function () {
      const body = clean('<h1 class="t">Titre</h1><p style="text-align:center;color:#333"><strong>gras</strong> <em>i</em> <u>u</u> <s>s</s></p><ul><li>un</li></ul><ol start="3"><li data-x="1">deux</li></ol>'
        + '<table border="1"><tr><td colspan="2" style="width:50%">cellule</td></tr></table><blockquote>citation</blockquote><hr><span class="footnote-ref-marker" data-note-text="note">1</span>');
      ['h1.t', 'p strong', 'p em', 'p u', 'p s', 'ul li', 'ol[start="3"] li[data-x="1"]', 'table td[colspan="2"]', 'blockquote', 'hr', 'span.footnote-ref-marker[data-note-text="note"]'].forEach(sel => assertTrue(!!body.querySelector(sel), 'gardé : ' + sel));
      assertEqual(body.querySelector('p').getAttribute('style'), 'text-align:center;color:#333');
      assertEqual(body.querySelector('h1').textContent, 'Titre');
    });

    it('une balise hors liste est dépliée (son texte reste), jamais gardée ; les balises qui exécutent, chargent ou saisissent partent avec leur contenu', function () {
      const body = clean('<p>avant <inconnue-balise data-a="1">au milieu <b>gras</b></inconnue-balise> après</p>'
        + '<svg onload="x()"><script>y()</script><text>caché</text></svg><math><mi>m</mi></math><video src="https://exemple.fr/v.mp4">V</video><audio><source src="https://exemple.fr/a.mp3"></audio>'
        + '<textarea>zone</textarea><select><option>choix</option></select><button>bouton</button><input value="champ"><label>étiquette</label><canvas>c</canvas><dialog open>d</dialog>');
      assertEqual(body.querySelector('inconnue-balise'), null);
      assertIncludes(body.querySelector('p').textContent, 'avant au milieu gras après', 'le texte de la balise dépliée reste');
      assertEqual(body.querySelector('p b').textContent, 'gras', 'ses enfants gardés remontent');
      ['svg', 'math', 'video', 'audio', 'source', 'textarea', 'select', 'option', 'canvas', 'dialog', 'script', 'text', 'mi'].forEach(tag => assertEqual(body.querySelector(tag), null, tag + ' retiré'));
      assertFalse(/caché|zone|choix/.test(body.textContent), 'le contenu de ces balises n\'est pas gardé : ' + body.textContent);
      ['button', 'input', 'label'].forEach(tag => assertEqual(body.querySelector(tag), null, tag + ' déplié'));
      assertTrue(/bouton/.test(body.textContent) && /étiquette/.test(body.textContent), 'le texte d\'un bouton ou d\'une étiquette reste lisible');
    });

    it('tout attribut hors liste disparaît : gestionnaires on…, formaction, srcdoc, target, autofocus, contenteditable, name…', function () {
      const body = clean('<p onclick="x()" onmouseover="x()" autofocus tabindex="0" contenteditable="true" accesskey="k" name="n" srcdoc="<b>" formaction="https://exemple.fr" target="_blank" rel="opener" ping="https://exemple.fr" xlink:href="javascript:x()" is="x-y" slot="s" popover="auto" class="ok" id="m1" title="t" data-ok="1">T</p>');
      const names = Array.from(body.querySelector('p').attributes).map(a => a.name).sort();
      assertDeepEqual(names, ['class', 'data-ok', 'id', 'title'], 'seuls les attributs sûrs restent : ' + names.join(','));
    });

    it('un lien ne garde son adresse que si elle est http(s), mailto, tel ou une ancre ; le texte du lien reste toujours', function () {
      const body = clean('<a href="https://exemple.fr/a">1</a><a href="HTTP://exemple.fr">2</a><a href="mailto:a@b.fr">3</a><a href="tel:+33123456789">4</a><a href="#haut">5</a>'
        + '<a href="javascript:x()">6</a><a href=" Java\tScript:x()">7</a><a href="data:text/html;base64,AAAA">8</a><a href="//autre.exemple/x">9</a><a href="dossier/page.html">10</a><a href="file:///etc/passwd">11</a><a href="vbscript:x">12</a><a href="blob:https://exemple.fr/u">13</a>');
      const kept = Array.from(body.querySelectorAll('a')).map(a => (a.hasAttribute('href') ? a.textContent : null)).filter(Boolean);
      assertDeepEqual(kept, ['1', '2', '3', '4', '5'], 'liens gardés');
      assertEqual(body.querySelectorAll('a').length, 13, 'aucun lien n\'est supprimé : seul l\'adresse dangereuse part');
      assertEqual(body.querySelector('a[href^="https"]').getAttribute('href'), 'https://exemple.fr/a');
    });

    it('une image ne garde sa source que si elle est http(s) ou une image « data: » (png, jpeg, gif, webp, bmp, svg) ; href est refusé hors d\'un lien', function () {
      const body = clean('<img src="https://exemple.fr/a.png"><img src="data:image/png;base64,AAAA"><img src="data:image/jpeg;base64,AAAA"><img src="data:image/svg+xml;base64,AAAA">'
        + '<img src="javascript:x()"><img src="data:text/html;base64,AAAA"><img src="//autre.exemple/a.png"><img src="x.png"><img src="blob:https://exemple.fr/u"><img src="https://exemple.fr/b.png" srcset="javascript:x() 1x" onerror="x()"><span href="https://exemple.fr">h</span>');
      const srcs = Array.from(body.querySelectorAll('img')).map(img => img.getAttribute('src'));
      assertDeepEqual(srcs, ['https://exemple.fr/a.png', 'data:image/png;base64,AAAA', 'data:image/jpeg;base64,AAAA', 'data:image/svg+xml;base64,AAAA', null, null, null, null, null, 'https://exemple.fr/b.png']);
      assertFalse(body.querySelector('img[srcset]'), 'srcset retiré');
      assertFalse(body.querySelector('span[href]'), 'href hors d\'un lien retiré');
    });

    it('un style qui appelle une adresse ou un script est retiré en entier ; un style simple reste', function () {
      const body = clean('<p style="background:url(https://exemple.fr/x.png)">1</p><p style="width:expression(alert(1))">2</p><p style="background : URL (data:image/png;base64,AAAA)">3</p><p style="@import \'x.css\'">4</p><p style="behavior:url(x.htc)">5</p><p style="-moz-binding:url(x)">6</p><p style="color:red;font-size:12pt">7</p>');
      const styles = Array.from(body.querySelectorAll('p')).map(p => p.getAttribute('style'));
      assertDeepEqual(styles, [null, null, null, null, null, null, 'color:red;font-size:12pt']);
    });

    it('un style qui cache « url( » derrière un échappement CSS (\\75rl, \\000075rl, u\\72l) est retiré aussi : le filtre ne décode pas le CSS, il refuse la barre oblique inverse (contre-essai du 17/12/2026)', function () {
      const body = clean('<p style="background:\\75rl(https://exemple.fr/x.png)">1</p><p style="background:\\000075rl(https://exemple.fr/x.png)">2</p><p style="background:u\\72l(https://exemple.fr/x.png)">3</p><p style="width:expr\\65ssion(alert(1))">4</p><p style="color:red">5</p>');
      assertDeepEqual(Array.from(body.querySelectorAll('p')).map(p => p.getAttribute('style')), [null, null, null, null, 'color:red']);
    });

    it('balayage : quel que soit le HTML, il ne reste que des balises de la liste blanche, des attributs de la liste blanche ou data-*, et aucun gestionnaire', function () {
      const tags = ['a', 'abbr', 'acronym', 'address', 'applet', 'area', 'article', 'aside', 'audio', 'b', 'base', 'basefont', 'bdi', 'bdo', 'bgsound', 'big', 'blink', 'blockquote', 'body', 'br', 'button', 'canvas', 'caption', 'center', 'cite', 'code', 'col', 'colgroup', 'command', 'content', 'data', 'datalist', 'dd', 'del', 'details', 'dfn', 'dialog', 'dir', 'div', 'dl', 'dt', 'element', 'em', 'embed', 'fieldset', 'figcaption', 'figure', 'font', 'footer', 'form', 'frame', 'frameset', 'h1', 'h6', 'head', 'header', 'hgroup', 'hr', 'html', 'i', 'iframe', 'image', 'img', 'input', 'ins', 'isindex', 'kbd', 'keygen', 'label', 'legend', 'li', 'link', 'listing', 'main', 'map', 'mark', 'marquee', 'math', 'menu', 'menuitem', 'meta', 'meter', 'multicol', 'nav', 'nextid', 'nobr', 'noembed', 'noframes', 'noscript', 'object', 'ol', 'optgroup', 'option', 'output', 'p', 'param', 'picture', 'plaintext', 'portal', 'pre', 'progress', 'q', 'rb', 'rp', 'rt', 'rtc', 'ruby', 's', 'samp', 'script', 'search', 'section', 'select', 'slot', 'small', 'source', 'spacer', 'span', 'strike', 'strong', 'style', 'sub', 'summary', 'sup', 'svg', 'table', 'tbody', 'td', 'template', 'textarea', 'tfoot', 'th', 'thead', 'time', 'title', 'tr', 'track', 'tt', 'u', 'ul', 'var', 'video', 'wbr', 'xmp', 'x-custom'];
      const attrs = ' onclick="x()" onerror="x()" onload="x()" onfocus="x()" onanimationstart="x()" onpointerover="x()" style="color:red" href="javascript:x()" src="javascript:x()" action="javascript:x()" formaction="javascript:x()" srcdoc="x" background="https://exemple.fr/x" poster="https://exemple.fr/x" data="https://exemple.fr/x" ping="x" data-ok="1" ';
      const html = tags.map(tag => `<${tag}${attrs}>texte ${tag}</${tag}>`).join('');
      const body = clean(html);
      const left = Array.from(body.querySelectorAll('*'));
      assertTrue(left.length > 20, 'des éléments sûrs restent : ' + left.length);
      left.forEach(node => {
        const tag = node.tagName.toLowerCase();
        assertTrue(ALLOWED_TAGS.has(tag), 'balise hors liste blanche gardée : ' + tag);
        Array.from(node.attributes).forEach(attr => {
          assertFalse(/^on/i.test(attr.name), 'gestionnaire gardé : ' + attr.name + ' sur ' + tag);
          assertTrue(['style', 'data-ok', 'href', 'src'].includes(attr.name) || /^(class|id|title|lang|dir|align|valign|width|height|colspan|rowspan|border)$/.test(attr.name), 'attribut hors liste gardé : ' + attr.name + ' sur ' + tag);
          if (attr.name === 'href' || attr.name === 'src') assertFalse(/^javascript:/i.test(attr.value), attr.name + ' dangereux gardé sur ' + tag);
        });
      });
      assertEqual(body.querySelector('script, style, iframe, object, embed, form, svg, math'), null);
    });

    it('rien du HTML piégé ne s\'est exécuté ; les blocages de CSP provoqués exprès sont retirés de la liste des autres suites', async function () {
      await new Promise(resolve => setTimeout(resolve, 80));
      assertEqual(window.__pwned, undefined, 'un gestionnaire du HTML piégé a tourné');
      if (cspMark !== null && window.CoreCsp) window.CoreCsp.truncate(cspMark);
      cspMark = null;
    });
  });
})();
