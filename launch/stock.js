// Our stock: add a bed in three steps, mark it sold (with Undo), change a price, one settings switch.
// Talks to /api/stock. Where there is no API (a plain static preview or a file on the computer),
// it runs in practice mode and keeps everything in this browser only.
(function () {
  'use strict';
  var PIN_KEY = 'lmfl-pin';
  var PREVIEW_KEY = 'lmfl-preview-stock';
  var CAT = window.CATALOG || {}, SIZES = window.SIZES || [];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  var state = { pin: '', mode: 'api', items: [], settings: { sanitized: true }, draft: {}, editing: null };
  var $ = function (id) { return document.getElementById(id); };

  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function usd(n) { return '$' + Number(n).toLocaleString('en-US'); }
  function day(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? MONTHS[+p[1] - 1] + ' ' + (+p[2]) : ''; }
  function digits(v) { return String(v || '').replace(/[^0-9]/g, ''); }
  function today() { return new Date().toISOString().slice(0, 10); }
  function bedName(it) { return it.size + ' ' + (it.model || it.brand); }

  // ---------- screens ----------
  function go(name) {
    var screens = document.querySelectorAll('.screen');
    for (var i = 0; i < screens.length; i++) screens[i].hidden = screens[i].id !== 's-' + name;
    window.scrollTo(0, 0);
    if (name === 'home') renderHome();
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-go]');
    if (t) go(t.getAttribute('data-go'));
  });

  // ---------- talking to the website (or practice storage) ----------
  function readPractice() {
    try { return JSON.parse(localStorage.getItem(PREVIEW_KEY)) || { items: [], settings: { sanitized: true } }; }
    catch (e) { return { items: [], settings: { sanitized: true } }; }
  }
  function practice(body) {
    var d = readPractice(), now = new Date().toISOString();
    var it = d.items.filter(function (i) { return i.id === body.id; })[0];
    switch (body.action) {
      case 'add':
        d.items.unshift({ id: Math.random().toString(36).slice(2, 12), status: 'active', size: body.size, brand: body.brand, model: body.model,
          ourPrice: +body.ourPrice, makerPrice: body.makerPrice ? +body.makerPrice : null, makerUrl: body.makerUrl || null,
          makerCheckedAt: body.makerPrice ? today() : null, makerVerifiedAt: null, note: body.note || '', photo: body.photo || null, createdAt: now, soldAt: null });
        break;
      case 'sold': case 'unsold': if (it) { it.status = body.action === 'sold' ? 'sold' : 'active'; it.soldAt = body.action === 'sold' ? now : null; } break;
      case 'price':
        if (it) {
          it.ourPrice = +body.ourPrice;
          var m = body.makerPrice ? +body.makerPrice : null;
          if (m !== it.makerPrice) { it.makerPrice = m; it.makerCheckedAt = m ? today() : null; it.makerVerifiedAt = null; }
          it.note = body.note || '';
        }
        break;
      case 'settings': d.settings.sanitized = !!body.sanitized; break;
    }
    d.updatedAt = now;
    try { localStorage.setItem(PREVIEW_KEY, JSON.stringify(d)); }
    catch (e) { return Promise.reject(new Error('This phone is out of room for practice photos. Remove a practice bed and try again.')); }
    return Promise.resolve(d);
  }

  function send(body) {
    if (state.mode === 'practice') return practice(body).then(take);
    return fetch('/api/stock', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-family-pin': state.pin }, body: JSON.stringify(body) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (r.status === 401) { forgetPin(); throw new Error('That PIN is not right.'); }
          if (!r.ok) throw new Error(j.message || 'Could not save. Check the internet and try again.');
          return j;
        });
      }, function () { throw new Error('No internet right now. Try again in a moment.'); })
      .then(take);
  }
  function take(d) {
    if (d.items) state.items = d.items;
    if (d.settings) state.settings = d.settings;
    return d;
  }

  // Works out where we are: real website, practice, or not set up.
  function open(pin) {
    return fetch('/api/stock?all=1', { headers: { 'x-family-pin': pin, Accept: 'application/json' }, cache: 'no-store' })
      .then(function (r) {
        if (!/json/.test(r.headers.get('content-type') || '')) throw new Error('no-api');
        return r.json().then(function (j) { return { r: r, j: j }; });
      })
      .then(function (x) {
        if (x.r.status === 401) throw new Error('pin');
        if (x.j.storage === 'none') throw new Error('storage');
        state.mode = 'api'; state.pin = pin; take(x.j);
      }, function (e) {
        if (e.message === 'pin' || e.message === 'storage') throw e;
        state.mode = 'practice'; state.pin = pin; take(readPractice());
        $('practice').hidden = false;
      });
  }
  function forgetPin() { try { localStorage.removeItem(PIN_KEY); } catch (e) {} state.pin = ''; }

  // ---------- PIN ----------
  $('pin-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var pin = digits($('pin').value);
    $('pin-err').textContent = '';
    if (pin.length < 4) { $('pin-err').textContent = 'The PIN has at least 4 numbers.'; return; }
    open(pin).then(function () {
      try { localStorage.setItem(PIN_KEY, pin); } catch (e2) {}
      $('pin').value = '';
      go('home');
    }, function (err) {
      $('pin-err').textContent = err.message === 'storage'
        ? 'The website is not ready to save beds yet. Ask Hunter to finish the setup.'
        : 'That PIN is not right. Try again.';
    });
  });

  // ---------- home ----------
  var undoTimer;
  function toast(msg, undo) {
    $('toast-text').textContent = msg;
    $('toast').hidden = false;
    $('toast-undo').hidden = !undo;
    $('toast-undo').onclick = function () { hideToast(); if (undo) undo(); };
    clearTimeout(undoTimer);
    undoTimer = setTimeout(hideToast, 12000);
  }
  function hideToast() { $('toast').hidden = true; }

  function bedCard(it, sold) {
    var li = el('li', 'bed');
    var top = el('div', 'bed-top' + (it.photo ? '' : ' no-photo'));
    if (it.photo) { var img = el('img'); img.src = it.photo; img.alt = ''; top.appendChild(img); }
    var words = el('div');
    words.appendChild(el('p', 'bed-name', it.model || it.brand));
    words.appendChild(el('p', 'bed-size', it.size + (sold ? ', sold ' + day(String(it.soldAt).slice(0, 10)) : '')));
    words.appendChild(el('p', 'bed-price', usd(it.ourPrice)));
    top.appendChild(words);
    li.appendChild(top);

    var acts = el('div', 'bed-actions');
    if (sold) {
      var back = el('button', 'btn btn-quiet', 'Put back on website'); back.type = 'button';
      back.onclick = function () { busy(back, send({ action: 'unsold', id: it.id }).then(function () { renderHome(); toast(bedName(it) + ' is back on the website.'); })); };
      acts.appendChild(back);
    } else {
      var soldBtn = el('button', 'btn', 'Sold — take off site'); soldBtn.type = 'button';
      soldBtn.onclick = function () {
        busy(soldBtn, send({ action: 'sold', id: it.id }).then(function () {
          renderHome();
          toast(bedName(it) + ' is off the website.', function () {
            send({ action: 'unsold', id: it.id }).then(function () { renderHome(); toast(bedName(it) + ' is back on the website.'); }, showError);
          });
        }));
      };
      var edit = el('button', 'btn btn-quiet', 'Edit price'); edit.type = 'button';
      edit.onclick = function () { openEdit(it); };
      acts.appendChild(soldBtn); acts.appendChild(edit);
    }
    li.appendChild(acts);
    return li;
  }
  function busy(btn, p) {
    btn.disabled = true;
    p.then(function () { btn.disabled = false; }, function (e) { btn.disabled = false; showError(e); });
  }
  function showError(e) { toast(e.message || 'Something went wrong. Try again.'); }

  function renderHome() {
    var active = state.items.filter(function (i) { return i.status === 'active'; });
    var sold = state.items.filter(function (i) { return i.status === 'sold'; })
      .sort(function (a, b) { return String(b.soldAt).localeCompare(String(a.soldAt)); });
    $('count').textContent = active.length === 1 ? '1 bed' : active.length + ' beds';
    $('empty').hidden = active.length > 0;
    var ul = $('beds'); ul.textContent = '';
    active.forEach(function (it) { ul.appendChild(bedCard(it, false)); });
    var su = $('sold'); su.textContent = '';
    sold.forEach(function (it) { su.appendChild(bedCard(it, true)); });
    $('sold-wrap').hidden = !sold.length;
  }

  // ---------- add: step 1, brand ----------
  $('go-add').onclick = startAdd;
  $('add-another').onclick = startAdd;
  function startAdd() {
    state.draft = {};
    var box = $('brands'); box.textContent = '';
    Object.keys(CAT).forEach(function (b) {
      var btn = el('button', 'pick', b); btn.type = 'button';
      btn.onclick = function () { state.draft = { brand: b }; showModels(); };
      box.appendChild(btn);
    });
    go('brand');
  }

  // ---------- add: step 2, model and size ----------
  function showModels() {
    var d = state.draft, brand = CAT[d.brand] || { models: [] };
    var isOther = d.brand === 'Other';
    $('model-h').textContent = isOther ? 'What is it?' : 'Which ' + d.brand + '?';
    $('model-err').textContent = '';
    var box = $('models'); box.textContent = '';
    brand.models.forEach(function (m) {
      var btn = el('button', 'pick', m.name); btn.type = 'button';
      btn.setAttribute('aria-pressed', d.model === m.name ? 'true' : 'false');
      btn.onclick = function () {
        d.model = m.name; d.url = m.url; d.queen = m.queen || null;
        var all = box.querySelectorAll('.pick');
        for (var i = 0; i < all.length; i++) all[i].setAttribute('aria-pressed', all[i] === btn ? 'true' : 'false');
        $('model-err').textContent = '';
        if (d.size) toDetails(); else $('size-h').scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
      box.appendChild(btn);
    });
    var other = el('button', 'pick', isOther ? '' : 'Not listed here'); other.type = 'button';
    if (!isOther) {
      other.onclick = function () { state.draft = { brand: 'Other', typedBrand: d.brand }; showModels(); };
      box.appendChild(other);
    }
    $('other-model').hidden = !isOther;
    if (isOther) { $('other-name').value = d.typedBrand ? d.typedBrand + ' ' : ''; $('other-url').value = ''; }

    var sb = $('sizes'); sb.textContent = '';
    SIZES.forEach(function (s) {
      var btn = el('button', 'pick', s); btn.type = 'button';
      btn.setAttribute('aria-pressed', d.size === s ? 'true' : 'false');
      btn.onclick = function () {
        d.size = s;
        var all = sb.querySelectorAll('.pick');
        for (var i = 0; i < all.length; i++) all[i].setAttribute('aria-pressed', all[i] === btn ? 'true' : 'false');
        if (d.brand === 'Other') {
          var name = $('other-name').value.replace(/\s+/g, ' ').trim();
          if (!name) { $('model-err').textContent = 'Type the brand and model first.'; $('other-name').focus(); return; }
          d.model = name; d.url = $('other-url').value.trim(); d.queen = null; d.saveBrand = d.typedBrand || 'Other';
        }
        if (!d.model) { $('model-err').textContent = 'Now tap the model above.'; return; }
        toDetails();
      };
      sb.appendChild(btn);
    });
    go('model');
  }

  // ---------- add: step 3, price, note, photo ----------
  function makerHint(target, d, size, prefilled) {
    target.textContent = '';
    var site = d.brand !== 'Other' ? d.brand + '’s site' : 'the maker’s site';
    if (d.url) {
      var a = el('a', null, 'Check it on ' + site + ' ↗'); a.href = d.url; a.target = '_blank'; a.rel = 'noopener';
      target.appendChild(document.createTextNode(prefilled
        ? 'Filled in from ' + site + ' on ' + day(window.CATALOG_CHECKED) + '. '
        : 'Type the ' + size + ' price from ' + site + '. '));
      target.appendChild(a);
      target.appendChild(document.createTextNode(prefilled ? ' before you save.' : ' Leave it empty if you can’t find it.'));
    } else {
      target.textContent = 'Leave it empty if you don’t know it.';
    }
  }
  function toDetails() {
    var d = state.draft;
    $('details-h').textContent = d.size + ' ' + d.model;
    $('our').value = ''; $('note').value = ''; $('details-err').textContent = '';
    var pre = d.size === 'Queen' && d.queen;
    $('maker').value = pre ? String(d.queen) : '';
    makerHint($('maker-hint'), d, d.size, !!pre);
    setPhoto(null);
    go('details');
    setTimeout(function () { $('our').focus(); }, 50);
  }

  function setPhoto(dataUrl) {
    state.draft.photo = dataUrl || null;
    $('photo-preview').hidden = !dataUrl;
    if (dataUrl) $('photo-preview').src = dataUrl; else $('photo-preview').removeAttribute('src');
    $('photo-remove').hidden = !dataUrl;
    $('photo-label').textContent = dataUrl ? 'Take a different photo' : 'Take a photo';
    $('photo-hint').textContent = '';
  }
  $('photo-remove').onclick = function () { setPhoto(null); $('photo').value = ''; };
  $('photo').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f) return;
    $('photo-hint').textContent = 'Getting the photo ready…';
    shrink(f).then(setPhoto, function () { $('photo-hint').textContent = 'That photo did not work. Try taking it again.'; });
  });

  // Makes a phone photo small enough for the website: longest side 1400px, WebP (JPEG where WebP is not available), under ~450 KB.
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var max = 1400, w = img.naturalWidth, h = img.naturalHeight, tries = 0;
        function draw(scale, q) {
          var c = document.createElement('canvas');
          var s = Math.min(1, scale * max / Math.max(w, h));
          c.width = Math.round(w * s); c.height = Math.round(h * s);
          var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
          g.drawImage(img, 0, 0, c.width, c.height);
          var out = c.toDataURL('image/webp', q);
          if (out.indexOf('data:image/webp') !== 0) out = c.toDataURL('image/jpeg', q);
          if (out.length > 600000 && tries++ < 5) return draw(scale * 0.85, Math.max(0.6, q - 0.06));
          resolve(out);
        }
        draw(1, 0.8);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('photo')); };
      img.src = url;
    });
  }

  $('details-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var d = state.draft, our = digits($('our').value), maker = digits($('maker').value);
    $('details-err').textContent = '';
    if (!our) { $('details-err').textContent = 'Type your price.'; $('our').focus(); return; }
    var btn = $('save'); btn.disabled = true; btn.textContent = 'Putting it on the website…';
    send({ action: 'add', brand: d.saveBrand || d.brand, model: d.model, size: d.size, makerUrl: d.url || '', ourPrice: our, makerPrice: maker, note: $('note').value, photo: d.photo || null })
      .then(function () {
        $('done-say').textContent = d.size + ' ' + d.model + ', ' + usd(our) + '.' + (state.mode === 'practice' ? ' (Practice only.)' : ' Buyers can see it now.');
        go('done');
      }, function (err) { $('details-err').textContent = err.message; })
      .then(function () { btn.disabled = false; btn.textContent = 'Put on website'; });
  });

  // ---------- edit price ----------
  function openEdit(it) {
    state.editing = it;
    $('edit-h').textContent = bedName(it);
    $('edit-our').value = it.ourPrice || '';
    $('edit-maker').value = it.makerPrice || '';
    $('edit-note').value = it.note || '';
    $('edit-err').textContent = '';
    makerHint($('edit-hint'), { brand: it.brand, url: it.makerUrl }, it.size, false);
    go('edit');
  }
  $('edit-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var it = state.editing, our = digits($('edit-our').value);
    if (!our) { $('edit-err').textContent = 'Type your price.'; return; }
    send({ action: 'price', id: it.id, ourPrice: our, makerPrice: digits($('edit-maker').value), note: $('edit-note').value })
      .then(function () { go('home'); toast('Saved. The website shows ' + usd(our) + '.'); }, function (err) { $('edit-err').textContent = err.message; });
  });

  // ---------- settings ----------
  $('go-settings').onclick = function () {
    $('clean').setAttribute('aria-checked', state.settings.sanitized !== false ? 'true' : 'false');
    $('settings-err').textContent = '';
    go('settings');
  };
  $('clean').onclick = function () {
    var sw = this, on = sw.getAttribute('aria-checked') !== 'true';
    sw.setAttribute('aria-checked', on ? 'true' : 'false');
    send({ action: 'settings', sanitized: on }).then(function () {
      toast(on ? 'The website now says we sanitize with Sterifab.' : 'The website no longer mentions Sterifab.');
    }, function (err) { sw.setAttribute('aria-checked', on ? 'false' : 'true'); $('settings-err').textContent = err.message; });
  };
  $('forget').onclick = function () { forgetPin(); go('pin'); };

  // ---------- start ----------
  var saved = '';
  try { saved = localStorage.getItem(PIN_KEY) || ''; } catch (e) {}
  if (saved) open(saved).then(function () { go('home'); }, function () { forgetPin(); go('pin'); });
  else go('pin');
})();
