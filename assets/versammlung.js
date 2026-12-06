/* Bibelstudium-Ecke – Tab „Versammlung“: Tagestext und Zusammenkunft von wol.jw.org.
 * Übernommen und angepasst aus dem persönlichen Dashboard (Tab „Versammlung“).
 * Abruf wie dort über den Lesedienst r.jina.ai (wandelt die öffentliche wol.jw.org-Seite in Text um);
 * übertragen wird nur die öffentliche Adresse. Bibelstellen werden aus der lokalen Bibel angezeigt.
 */
(function () {
  'use strict';
  var root = document.documentElement.dataset.root || '';
  var $ = function (s) { return document.querySelector(s); };
  var PROXY = 'https://r.jina.ai/';
  var DAILY_TEXT_URL = 'https://wol.jw.org/de/wol/h/r10/lp-x';
  var MEETINGS_URL = 'https://wol.jw.org/de/wol/meetings/r10/lp-x';
  var B = window.BUECHER || [];               // [n, Name, Abk., gesprochen, Ordner, Kapitel]
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  /* ---------- Datum ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function todayKey(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  // ISO-Kalenderwoche samt ISO-Jahr (z. B. 30.12. kann schon zu KW 1 des Folgejahres gehören)
  function isoWeek(date) {
    var d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    var day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - day);
    var yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return { year: d.getUTCFullYear(), week: Math.ceil(((d - yearStart) / 864e5 + 1) / 7) };
  }

  /* ---------- Zwischenspeicher (öffentliche Inhalte, pro Tag/Woche) ---------- */
  function cacheGet(k) { try { return localStorage.getItem('bse.wol.' + k); } catch (e) { return null; } }
  function cacheSet(k, v) {
    try {
      Object.keys(localStorage).forEach(function (x) { if (x.indexOf('bse.wol.') === 0 && x.split('|')[0] === ('bse.wol.' + k).split('|')[0] && x !== 'bse.wol.' + k) localStorage.removeItem(x); });
      localStorage.setItem('bse.wol.' + k, v);
    } catch (e) { /* Speicher voll oder gesperrt – dann eben ohne Zwischenspeicher */ }
  }
  function fetchText(url, cacheKey, force) {
    if (!force && cacheKey) { var c = cacheGet(cacheKey); if (c) return Promise.resolve(c); }
    return fetch(PROXY + url).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(function (t) { if (cacheKey) cacheSet(cacheKey, t); return t; });
  }

  /* ---------- Markdown → HTML (wie im Dashboard) ---------- */
  function mdLinkToHtml(label, url) {
    var clean = label.replace(/[_*]/g, '').trim();
    if (url.indexOf('/wol/bc/') !== -1) return '<a href="' + esc(url) + '" class="scripture-ref">' + esc(clean) + '</a>';
    return esc(clean);
  }
  function inline(text) {
    // Markdown-Links zuerst in Platzhalter, damit esc() die Links nicht zerstört
    var links = [];
    text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\(([^)]*)\)/g, function (m, l, u) { links.push(mdLinkToHtml(l, u)); return '\u0000' + (links.length - 1) + '\u0000'; });
    text = esc(text)
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[\s(„])_(.+?)_(?=[\s.,;:!?)“]|$)/g, '$1<em>$2</em>')
      .replace(/_/g, '');
    // In der Vorlage folgt auf einen Link oft direkt Text („Lied 65und Gebet“) → Leerzeichen ergänzen
    text = text.replace(/\u0000(\d+)\u0000(?=(?:<strong>)?[A-Za-zÄÖÜäöüß(])/g, '\u0000$1\u0000 ')
      .replace(/<\/strong>(?=[(A-Za-zÄÖÜäöüß\u0000])/g, '</strong> ')
      .replace(/([;,])(?=\u0000)/g, '$1 ').replace(/\u0000(\d+)\u0000(?=\u0000)/g, '\u0000$1\u0000 ');
    return text.replace(/\u0000(\d+)\u0000/g, function (m, i) { return links[+i]; }).replace(/\s+/g, ' ').trim();
  }

  /* ---------- Tagestext ---------- */
  function parseDailyText(md) {
    var chunks = md.split(/\n##\s+/).slice(1), out = [];
    chunks.forEach(function (chunk) {
      var nl = chunk.indexOf('\n'); if (nl === -1) return;
      var header = chunk.slice(0, nl).trim();
      var dm = header.match(/,\s*(\d{1,2})\./); if (!dm) return;
      var paras = chunk.slice(nl + 1).split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(function (p) { return p && p.indexOf('[Täglich') !== 0; });
      if (paras.length < 2) return;
      var cm = paras[1].match(/\[([^\]]+)\]\(([^)]+)\)\s*$/), body = paras[1], citation = '';
      if (cm) { body = paras[1].slice(0, cm.index); citation = cm[1].replace(/_/g, '').trim(); }
      out.push({ day: +dm[1], header: header.replace(/(\d)\.(\D)/, '$1. $2'), theme: inline(paras[0]), body: inline(body), citation: citation });
    });
    return out;
  }
  function loadDailyText(force) {
    var wrap = $('#theoContent');
    wrap.innerHTML = '<div class="wol-state"><span class="spinner"></span>Tagestext wird geladen …</div>';
    fetchText(DAILY_TEXT_URL, 'tagestext|' + todayKey(), force).then(function (md) {
      var sections = parseDailyText(md);
      if (!sections.length) throw new Error('Keine Abschnitte');
      var today = new Date().getDate();
      var s = sections.filter(function (x) { return x.day === today; })[0] || sections[0];
      wrap.innerHTML = '<p class="theo-date">' + esc(s.header) + '</p>' +
        '<blockquote class="theo-theme">„' + s.theme.replace(/^„|“$/g, '') + '“</blockquote>' +
        '<div class="theo-body">' + s.body + '</div>' +
        '<p class="theo-source"><span>' + (s.citation ? 'Quelle: ' + esc(s.citation) : '') + '</span>' +
        '<a href="' + DAILY_TEXT_URL + '" target="_blank" rel="noopener noreferrer">auf wol.jw.org öffnen ↗</a></p>';
    }).catch(function () {
      wrap.innerHTML = '<div class="wol-state">Der Tagestext konnte nicht geladen werden (vielleicht keine Internetverbindung).<br><a href="' + DAILY_TEXT_URL + '" target="_blank" rel="noopener noreferrer">Direkt auf wol.jw.org öffnen ↗</a></div>';
    });
  }

  /* ---------- Zusammenkunft ---------- */
  function meetingMdToHtml(md) {
    var mi = md.indexOf('Markdown Content:');
    var lines = (mi !== -1 ? md.slice(mi + 17) : md).split('\n');
    var html = '', buf = [];
    function flush() { if (buf.length) { var t = buf.join(' ').trim(); if (t) html += '<p>' + t + '</p>'; buf = []; } }
    function structural(l) { return !l || /^Deine\s+Antwort(?:en)?$/.test(l) || /^Kein Video für diese Auswahl|^Beim Laden des Videos|^!\[|^\*\s*\*\s*\*$|^##\s+|^###\s+|^\*\s+|^\*\*\d+\.?\*\*/.test(l); }
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) { flush(); continue; }
      if (/^Deine\s+Antwort(?:en)?$/.test(line) || /^Kein Video für diese Auswahl|^Beim Laden des Videos/.test(line)) continue;
      var img = line.match(/^!\[[^\]]*\]\(([^)]*)\)$/);
      if (img) {
        flush();
        var cap = '', j = i + 1;
        while (j < lines.length && !lines[j].trim()) j++;
        if (j < lines.length && !structural(lines[j].trim())) { cap = inline(lines[j].trim()); i = j; }
        if (/^https:\/\//.test(img[1])) html += '<figure class="meet-figure"><img src="' + esc(img[1]) + '" loading="lazy" alt="">' + (cap ? '<figcaption>' + cap + '</figcaption>' : '') + '</figure>';
        continue;
      }
      if (/^\*\s*\*\s*\*$/.test(line)) { flush(); html += '<hr class="meet-hr">'; continue; }
      var h2 = line.match(/^##\s+(.+)$/); if (h2) { flush(); html += '<h3 class="meet-h">' + inline(h2[1]) + '</h3>'; continue; }
      var h3 = line.match(/^###\s+(.+)$/); if (h3) { flush(); html += '<h4 class="meet-h sub">' + inline(h3[1]) + '</h4>'; continue; }
      var bl = line.match(/^\*\s+(.+)$/);
      if (bl) { var bt = inline(bl[1]); if (bt === 'Schriftgröße') continue; flush(); html += '<p class="meet-bullet">' + bt + '</p>'; continue; }
      var q = line.match(/^\*\*(\d+(?:\s*[-–]\s*\d+)?)\.\*\*\s*(.*)$/); if (q) { flush(); html += '<div class="meet-question"><span>' + q[1] + '.</span> ' + inline(q[2]) + '</div>'; continue; }
      var pa = line.match(/^\*\*(\d+)\*\*\s*(.*)$/); if (pa) { flush(); html += '<p class="meet-para"><span class="meet-num">' + pa[1] + '</span>' + inline(pa[2]) + '</p>'; continue; }
      buf.push(inline(line));
    }
    flush();
    return html;
  }
  function extractDocUrl(indexMd, title) {
    var idx = indexMd.search(new RegExp('##\\s+' + title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    if (idx === -1) return null;
    var after = indexMd.slice(idx), next = after.slice(2).search(/\n##\s+/);
    var section = next === -1 ? after : after.slice(0, next + 2);
    var re = /\]\((https:\/\/wol\.jw\.org\/de\/wol\/d\/[^)]+)\)/g, m;
    while ((m = re.exec(section))) if (!/\/thumbnail$/.test(m[1])) return m[1];
    return null;
  }
  var meetingChoice = null;   // null = automatisch nach Wochentag
  function autoWatchtower() { var d = new Date().getDay(); return d === 5 || d === 6 || d === 0; } // Fr, Sa, So
  function loadMeeting(force) {
    var wrap = $('#meetingContent'), label = $('#meetingLabel');
    var wt = meetingChoice == null ? autoWatchtower() : meetingChoice === 'wt';
    var title = wt ? 'Wachtturm-Studium' : 'Leben und Dienst';
    label.textContent = 'Zusammenkunft · ' + title;
    document.querySelectorAll('[data-meeting]').forEach(function (b) { b.setAttribute('aria-pressed', String((b.dataset.meeting === 'wt') === wt)); });
    var w = isoWeek(new Date());
    wrap.innerHTML = '<div class="wol-state"><span class="spinner"></span>Inhalt der Zusammenkunft wird geladen …</div>';
    var indexUrl = MEETINGS_URL + '/' + w.year + '/' + w.week;
    fetchText(indexUrl, 'woche|' + w.year + '-' + w.week, force).then(function (indexMd) {
      var docUrl = extractDocUrl(indexMd, title);
      if (!docUrl) throw new Error('Kein Link');
      return fetchText(docUrl, (wt ? 'wt' : 'lud') + '|' + w.year + '-' + w.week, force).then(function (docMd) {
        var tm = docMd.match(/^Title:\s*(.+?)\s*(—.*)?$/m);
        wrap.innerHTML = '<p class="meet-subtitle">KW ' + w.week + ' · ' + w.year + ' · <a href="' + esc(docUrl) + '" target="_blank" rel="noopener noreferrer">auf wol.jw.org öffnen ↗</a></p>' +
          '<h2 class="meet-title">' + esc(tm ? tm[1].trim() : title) + '</h2><div class="meet-body">' + meetingMdToHtml(docMd) + '</div>';
      });
    }).catch(function () {
      wrap.innerHTML = '<div class="wol-state">Der Inhalt der Zusammenkunft konnte nicht geladen werden (vielleicht keine Internetverbindung).<br><a href="' + MEETINGS_URL + '" target="_blank" rel="noopener noreferrer">Direkt auf wol.jw.org öffnen ↗</a></div>';
    });
  }

  /* ---------- Bibelstellen: Verstext aus der lokalen Bibel ---------- */
  var STEMS = [null, ['1mo'], ['2mo'], ['3mo'], ['4mo'], ['5mo'], ['jos'], ['ri'], ['rut', 'ru'], ['1sa'], ['2sa'], ['1kö', '1koe'], ['2kö', '2koe'], ['1ch'], ['2ch'], ['esr'], ['ne'], ['est'], ['hi'],
    ['ps'], ['spr'], ['pred', 'pr'], ['hld', 'hoh'], ['jes'], ['jer'], ['kla'], ['hes'], ['da'], ['ho'], ['joe'], ['am'], ['ob'], ['jon'], ['mi'], ['na'], ['hab'], ['ze', 'zep'], ['hag'], ['sach'], ['mal'],
    ['mat'], ['mar'], ['luk'], ['joh'], ['apg'], ['rö', 'roe'], ['1ko'], ['2ko'], ['gal'], ['eph'], ['php', 'phi'], ['kol'], ['1th'], ['2th'], ['1ti'], ['2ti'], ['tit'], ['phm'], ['heb'], ['jak'], ['1pe'], ['2pe'], ['1jo'], ['2jo'], ['3jo'], ['jud'], ['off']];
  function verseList(s) {
    var out = [];
    s.split(',').forEach(function (p) {
      p = p.trim(); var r = p.match(/^(\d+)\s*[-–]\s*(\d+)$/);
      if (r) { for (var v = +r[1]; v <= +r[2]; v++) out.push(v); } else if (/^\d+$/.test(p)) out.push(+p);
    });
    return out;
  }
  function parseRef(label) {
    var m = label.toLowerCase().trim().match(/^(\d?\.?\s?[a-zäöüß]+)\.?\s*(\d+):([\d,\s\-–]+)/);
    if (!m) return null;
    var part = m[1].replace(/[.\s]/g, ''), verses = verseList(m[3]);
    if (!verses.length) return null;
    // längste passende Abkürzung zuerst (z. B. „pred“ vor „pr“, „joh“ vor „jo“)
    var best = null;
    for (var i = 1; i < STEMS.length; i++) STEMS[i].forEach(function (st) { if (part.indexOf(st) === 0 && (!best || st.length > best.len)) best = { n: i, len: st.length }; });
    return best ? { b: best.n, c: +m[2], verses: verses } : null;
  }
  var VIDX = null;
  function localVerses(b, c, verses) {
    if (!window.SUCHINDEX) return [];
    if (!VIDX) { VIDX = {}; window.SUCHINDEX.forEach(function (r) { VIDX[r[0] + '.' + r[1] + '.' + r[2]] = r[3]; }); }
    return verses.map(function (v) { return { v: v, t: VIDX[b + '.' + c + '.' + v] }; }).filter(function (x) { return x.t; });
  }
  var modal = $('#scriptureModal');
  function openRef(link) {
    var label = link.textContent, ref = parseRef(label);
    if (!ref) {
      // Folgeverweis ohne Buchnamen: Buch (und ggf. Kapitel) vom vorigen Verweis übernehmen.
      // „8“ → gleiches Kapitel; „55:9“ → gleiches Buch, neues Kapitel
      var pr = null, p = link.previousElementSibling;
      while (p && p.classList.contains('scripture-ref') && !pr) { pr = parseRef(p.textContent) || p._ref || null; if (!pr) p = p.previousElementSibling; }
      var t = label.trim(), cv = t.match(/^(\d+):([\d,\s\-–]+)$/);
      if (pr && cv) ref = { b: pr.b, c: +cv[1], verses: verseList(cv[2]) };
      else if (pr && /^[\d,\s\-–]+$/.test(t)) ref = { b: pr.b, c: pr.c, verses: verseList(t) };
      if (ref) link._ref = ref;   // für weitere Folgeverweise merken
    }
    var body = $('#scriptureModalBody'), title = $('#scriptureModalTitle');
    modal.hidden = false;
    // Ganze Kapitel ohne Versangabe, z. B. die Bibellesung „HESEKIEL 1-2“ → Kapitel in der lokalen Bibel
    var whole = !ref && label.toLowerCase().trim().match(/^(\d?\.?\s?[a-zäöüß]+)\.?\s+(\d+)(?:\s*[-–]\s*(\d+))?$/);
    if (whole) {
      var wp = whole[1].replace(/[.\s]/g, ''), wb = null;
      for (var i = 1; i < STEMS.length; i++) STEMS[i].forEach(function (st) { if (wp.indexOf(st) === 0 && (!wb || st.length > wb.len)) wb = { n: i, len: st.length }; });
      if (wb && B[wb.n - 1]) {
        var wbk = B[wb.n - 1], c1 = +whole[2], c2 = Math.min(+(whole[3] || whole[2]), wbk[5]);
        title.textContent = wbk[1] + ' ' + c1 + (c2 > c1 ? '–' + c2 : '');
        var btns = '';
        for (var c = c1; c <= c2; c++) btns += '<a class="btn primary" href="' + root + 'bibel/' + wbk[4] + '/' + c + '.html">' + esc(wbk[1]) + ' ' + c + ' lesen</a> ';
        body.innerHTML = '<p>Bibellesung dieser Woche – in der Bibel dieser Seite öffnen:</p><p class="modal-links">' + btns + '<a class="btn ghost" href="' + esc(link.href) + '" target="_blank" rel="noopener noreferrer">wol.jw.org ↗</a></p>';
        return;
      }
    }
    if (!ref || !B[ref.b - 1]) {
      title.textContent = label;
      body.innerHTML = '<div class="wol-state">Diese Stelle konnte nicht automatisch zugeordnet werden.<br><a href="' + esc(link.href) + '" target="_blank" rel="noopener noreferrer">Auf wol.jw.org öffnen ↗</a></div>';
      return;
    }
    var bk = B[ref.b - 1], vs = localVerses(ref.b, ref.c, ref.verses);
    title.textContent = bk[1] + ' ' + ref.c + ':' + label.replace(/^.*?:/, '').trim();
    body.innerHTML = (vs.length ? vs.map(function (x) { return '<p class="verse-line"><span class="vn">' + x.v + '</span>' + esc(x.t) + '</p>'; }).join('') : '<div class="wol-state">Vers nicht gefunden.</div>') +
      '<p class="modal-links"><a class="btn primary" href="' + root + 'bibel/' + bk[4] + '/' + ref.c + '.html#v' + ref.verses[0] + '">Im Kapitel lesen</a> <a class="btn ghost" href="' + esc(link.href) + '" target="_blank" rel="noopener noreferrer">wol.jw.org ↗</a></p>';
    $('[data-close-modal]').focus();
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest('.scripture-ref');
    if (a) { e.preventDefault(); openRef(a); return; }
    if (e.target === modal || e.target.closest('[data-close-modal]')) modal.hidden = true;
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') modal.hidden = true; });

  /* ---------- „Gelesen“-Häkchen (gilt nur für heute) ---------- */
  var readBox = $('#tagestextRead');
  function applyRead() {
    var v = false; try { v = localStorage.getItem('bse.tagestext.' + todayKey()) === '1'; } catch (e) { }
    readBox.checked = v; $('#theoContent').classList.toggle('read', v);
  }
  readBox.addEventListener('change', function () {
    try {
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf('bse.tagestext.') === 0 && k !== 'bse.tagestext.' + todayKey()) localStorage.removeItem(k); });
      localStorage.setItem('bse.tagestext.' + todayKey(), readBox.checked ? '1' : '0');
    } catch (e) { }
    $('#theoContent').classList.toggle('read', readBox.checked);
  });

  /* ---------- Steuerung ---------- */
  document.querySelectorAll('[data-meeting]').forEach(function (b) {
    b.addEventListener('click', function () { meetingChoice = b.dataset.meeting; loadMeeting(false); });
  });
  $('#theoRefresh').addEventListener('click', function () { loadDailyText(true); loadMeeting(true); });
  var day = todayKey();
  setInterval(function () {   // über Mitternacht offen gelassen: neuer Tag → neu laden
    if (todayKey() !== day) { day = todayKey(); meetingChoice = null; applyRead(); loadDailyText(false); loadMeeting(false); }
  }, 5 * 60 * 1000);
  applyRead();
  loadDailyText(false);
  loadMeeting(false);
})();
