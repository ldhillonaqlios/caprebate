/**
 * ONE DROP FOR ALL THE FILES — served at /assets/claude-documents.js and named only by the filing page (filing-pages.ts).
 *
 * It matches each file to a line by its name, asks about one that matches nothing, and on Confirm sends each line's own
 * form, one after another: the same address and checks as pressing "File this one". A file over what Vercel takes in one
 * request goes in pieces first, as on every upload form (src/core/upload-pieces.ts). With no script the page still
 * works, one file at a time. It sets no HTML from anything: a file's name is only ever put in as text.
 */
import { PIECED_ABOVE } from '../../core/index.ts';

export const FILING_JS = `(function (root) {
  'use strict';
  var drop = document.getElementById('filing-drop');
  if (!drop || !root.fetch || !root.FormData || !Element.prototype.closest) return;
  function cbForm() { var m = document.querySelector('meta[name="cb-form"]'); return m ? (m.getAttribute('content') || '') : ''; }
  var ABOVE = ${String(PIECED_ABOVE)};
  var box = document.getElementById('filing-files'), ask = document.getElementById('filing-ask'), say = document.getElementById('filing-say'), go = document.getElementById('filing-confirm');
  var lines = Array.prototype.slice.call(document.querySelectorAll('form[data-filing-line]')).map(function (form) {
    return { form: form, name: form.getAttribute('data-file') || '', file: null, own: form.querySelector('input[type="file"]'), note: form.querySelector('[data-line-note]') };
  });
  var strays = [];
  drop.hidden = false;

  function same(n) { n = String(n).split(/[\\\\/]/).pop(); if (n.normalize) n = n.normalize('NFC'); return n.replace(/\\s+/g, ' ').trim().toLowerCase(); }
  function put(line, file, chosen) {
    line.file = file;
    line.form.elements['file_name'].value = file ? file.name : '';
    if (chosen) line.form.elements['other_name'].checked = true;
    line.own.required = !file;
    line.note.textContent = file ? 'Ready: ' + file.name : '';
  }

  lines.forEach(function (line) {
    line.own.addEventListener('change', function () { put(line, line.own.files[0] || null, false); draw(); });
    // "File this one" for a file that came from the one drop: it is not in the line's own box, so it is sent from here.
    line.form.addEventListener('submit', function (e) {
      if (!line.file || line.own.files.length > 0) return;
      e.preventDefault(); e.stopImmediatePropagation();
      run([line]);
    }, true);
  });

  box.addEventListener('change', function () {
    Array.prototype.forEach.call(box.files, function (file) {
      var hit = lines.filter(function (l) { return same(l.name) === same(file.name); })[0];
      if (hit) { hit.own.value = ''; put(hit, file, false); }
      else if (!strays.some(function (s) { return s.file.name === file.name && s.file.size === file.size; })) strays.push({ file: file, to: '' });
    });
    box.value = '';
    draw();
  });

  // The files no line is named for. Asked about, never guessed.
  function draw() {
    ask.textContent = '';
    strays.forEach(function (s, i) {
      var id = 'filing-stray-' + i;
      var label = document.createElement('label'); label.className = 'fl'; label.htmlFor = id;
      label.textContent = 'No document in the list is called ' + s.file.name + '. Which one is it?';
      var pick = document.createElement('select'); pick.className = 'fi'; pick.id = id;
      [['', 'Choose'], ['none', 'Do not file it']].concat(lines.map(function (l, n) { return [String(n), l.name]; })).forEach(function (o) {
        if (o[0] !== '' && o[0] !== 'none' && lines[Number(o[0])].file && s.to !== o[0]) return;
        var opt = document.createElement('option'); opt.value = o[0]; opt.textContent = o[1]; pick.appendChild(opt);
      });
      pick.value = s.to;
      pick.addEventListener('change', function () {
        var before = lines[Number(s.to)];
        if (s.to !== '' && s.to !== 'none' && before && before.file === s.file) { put(before, null, false); before.form.elements['other_name'].checked = false; }
        s.to = pick.value;
        if (s.to !== '' && s.to !== 'none') { lines[Number(s.to)].own.value = ''; put(lines[Number(s.to)], s.file, true); }
        draw();
        var again = document.getElementById(id); if (again) again.focus();
      });
      ask.appendChild(label); ask.appendChild(pick);
    });
    var ready = lines.filter(function (l) { return l.file; }).length;
    say.textContent = ready === 0 && strays.length === 0 ? '' : ready + ' of ' + lines.length + ' documents have their file.';
  }

  function busy(on) { Array.prototype.forEach.call(document.querySelectorAll('main button, main select, main input'), function (b) { b.disabled = on; }); }
  function answer(r) {
    if (r.status === 403) return { ok: false, why: 'You cannot file it there, or this page has been open too long. Open it again and try once more.' };
    return r.json().then(function (j) { return j; }, function () { return { ok: false, why: 'The website did not answer. Try again.' }; });
  }
  function must(a) { if (!a.ok) throw new Error(a.why); return a; }

  function pieces(file) {
    return root.fetch('/upload/pieces/start', { method: 'POST', credentials: 'same-origin',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-cb-form': cbForm() }, body: 'size=' + String(file.size) }).then(answer).then(must).then(function (s) {
      function next(n) {
        if (n >= s.pieces) return s.id;
        var from = n * s.piece_bytes;
        return root.fetch('/upload/pieces/' + encodeURIComponent(s.id) + '/' + String(n), { method: 'PUT', credentials: 'same-origin',
          headers: { 'content-type': 'application/octet-stream', 'x-cb-form': cbForm() }, body: file.slice(from, Math.min(file.size, from + s.piece_bytes)) })
          .then(answer).then(must).then(function () { return next(n + 1); });
      }
      return next(0);
    });
  }

  function send(line, body) {
    line.note.textContent = 'Sending. Keep this page open.';
    var big = line.file.size > ABOVE;
    return (big ? pieces(line.file) : Promise.resolve('')).then(function (id) {
      if (big) body.append('pieces', id); else body.append('file', line.file, line.file.name);
      return root.fetch(line.form.action, { method: 'POST', credentials: 'same-origin', headers: { accept: 'application/json', 'x-cb-form': cbForm() }, body: body });
    }).then(answer).then(must).then(function () { line.sent = true; line.note.textContent = 'Filed.'; return true; })
      .catch(function (e) { line.note.textContent = 'Not filed. ' + (e && e.message && e.name === 'Error' ? e.message : 'The website did not answer. Try again.'); return false; });
  }

  function run(chosen) {
    var gap = chosen.filter(function (l) { return !l.form.elements['place'].value || !l.form.elements['type_code'].value; })[0];
    if (gap) {
      say.textContent = 'Choose where ' + gap.name + ' goes, and what it is.';
      (gap.form.elements['place'].value ? gap.form.elements['type_code'] : gap.form.elements['place']).focus(); return;
    }
    // Read before anything is switched off: a form leaves out a box that is.
    var bodies = chosen.map(function (l) { var b = new FormData(l.form); b.delete('file'); return b; });
    busy(true);
    var bad = 0;
    chosen.reduce(function (p, l, i) {
      return p.then(function () { say.textContent = 'Filing ' + (i + 1) + ' of ' + chosen.length + '. Keep this page open.'; return send(l, bodies[i]).then(function (ok) { if (!ok) bad++; }); });
    }, Promise.resolve()).then(function () {
      if (bad === 0) { window.location.assign(window.location.pathname + '?done=filed'); return; }
      busy(false);
      lines = lines.filter(function (l) { if (l.sent) Array.prototype.forEach.call(l.form.elements, function (x) { x.disabled = true; }); return !l.sent; });
      strays = strays.filter(function (s) { return s.to === '' || s.to === 'none'; });
      draw();
      say.textContent = (bad === 1 ? 'One document was' : bad + ' documents were') + ' not filed. The reason is beside it below.';
    });
  }

  go.addEventListener('click', function () {
    if (strays.some(function (s) { return s.to === ''; })) { say.textContent = 'Say which document each extra file is, or choose "Do not file it".'; return; }
    var ready = lines.filter(function (l) { return l.file; });
    if (ready.length === 0) { say.textContent = 'Put the files in first.'; return; }
    run(ready);
  });
})(window);
`;
