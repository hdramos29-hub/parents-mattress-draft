// The live "In stock now" list and the sanitized wording switch.
// Reads /api/stock. With nothing in stock (or the list cannot be read) the section stays hidden,
// so the page never shows a made-up mattress. Scripts off: the section stays hidden too.
(function () {
  var section = document.getElementById('in-stock');
  var list = document.getElementById('stock-list');
  if (!section || !list) return;

  var SIZE_ORDER = ['Cal King', 'King', 'Queen', 'Full', 'Twin XL', 'Twin'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var PREVIEW_KEY = 'lmfl-preview-stock'; // written by stock.html in practice mode only

  function el(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  }
  function usd(n) { return '$' + Number(n).toLocaleString('en-US'); }
  function day(iso) {
    var p = String(iso || '').split('-');
    return p.length === 3 ? MONTHS[+p[1] - 1] + ' ' + (+p[2]) : '';
  }
  // the maker's name for the link: "Saatva", or the site name for "Other"
  function makerName(it) {
    if (it.brand && it.brand !== 'Other') return it.brand;
    try { return new URL(it.makerUrl).hostname.replace(/^www\./, ''); } catch (e) { return 'the maker'; }
  }
  // "Saatva Classic" already names the brand; "Other" models are shown as typed
  function title(it) { return it.model || it.brand; }
  function shortName(it) {
    return it.brand && it.brand !== 'Other' ? it.brand : (it.model || 'mattress');
  }

  function applyClean(on) {
    var a = document.querySelectorAll('[data-clean="on"]'), b = document.querySelectorAll('[data-clean="off"]'), i;
    for (i = 0; i < a.length; i++) a[i].hidden = !on;
    for (i = 0; i < b.length; i++) b[i].hidden = on;
  }

  function row(it) {
    var li = el('li', 'q-row' + (it.photo ? ' has-photo' : ''));

    if (it.photo) {
      var fig = el('figure', 'q-photo');
      var img = el('img');
      img.src = it.photo; img.loading = 'lazy'; img.decoding = 'async';
      img.width = 1200; img.height = 900;
      img.alt = it.size + ' ' + title(it) + ' on our floor';
      fig.appendChild(img); li.appendChild(fig);
    }

    var head = el('div', 'q-head');
    var name = el('div', 'q-name', title(it));
    name.appendChild(el('small', null, it.size));
    head.appendChild(name);
    if (it.note) head.appendChild(el('p', 'q-note', it.note));
    li.appendChild(head);

    var pair = el('div', 'q-pair' + (it.makerPrice ? '' : ' solo'));
    if (it.makerPrice) {
      var maker = el(it.makerUrl ? 'a' : 'div', 'q-maker');
      if (it.makerUrl) {
        maker.href = it.makerUrl; maker.target = '_blank'; maker.rel = 'noopener';
        maker.setAttribute('aria-label', "Maker's list price " + usd(it.makerPrice) + ' at ' + makerName(it) + ', checked ' + day(it.makerCheckedAt) + ". Opens the maker's page.");
      }
      var k = el('span', 'q-k');
      var fresh = it.makerVerifiedAt && (Date.now() - Date.parse(it.makerVerifiedAt)) < 864e5;
      if (fresh) { var dot = el('span', 'pulse'); dot.setAttribute('aria-hidden', 'true'); k.appendChild(dot); }
      k.appendChild(document.createTextNode("Maker's list price at "));
      var s = el('span', 's', makerName(it));
      k.appendChild(s);
      if (it.makerUrl) { var ext = el('span', 'ext', '↗'); ext.setAttribute('aria-hidden', 'true'); s.appendChild(ext); }
      maker.appendChild(k);
      maker.appendChild(el('span', 'q-v', usd(it.makerPrice)));
      if (it.makerCheckedAt) maker.appendChild(el('span', 'q-date', 'checked ' + day(it.makerCheckedAt)));
      pair.appendChild(maker);
      var arrow = el('span', 'arrow'); arrow.setAttribute('aria-hidden', 'true');
      pair.appendChild(arrow);
    }
    var here = el('div', 'q-here');
    here.appendChild(el('span', 'q-k', 'Our price'));
    here.appendChild(el('span', 'q-v', usd(it.ourPrice)));
    pair.appendChild(here);
    li.appendChild(pair);

    var ask = el('a', 'btn btn-quiet q-ask', 'Text about this ' + it.size + ' ' + shortName(it));
    var msg = 'Hi, is the ' + it.size + ' ' + title(it) + ' (' + usd(it.ourPrice) + ') still available?';
    ask.href = window.smsLink ? window.smsLink(msg) : 'sms:';
    li.appendChild(ask);
    return li;
  }

  function show(data) {
    var settings = (data && data.settings) || {};
    applyClean(settings.sanitized !== false);

    var items = ((data && data.items) || []).filter(function (i) { return i && i.status === 'active' && i.ourPrice; });
    var more = document.getElementById('hero-more');
    if (!items.length) { section.hidden = true; return; }

    items.sort(function (a, b) {
      return SIZE_ORDER.indexOf(a.size) - SIZE_ORDER.indexOf(b.size) || a.ourPrice - b.ourPrice;
    });
    list.textContent = '';
    for (var i = 0; i < items.length; i++) list.appendChild(row(items[i]));
    section.hidden = false;
    if (more) { more.href = '#in-stock'; more.textContent = 'See what is in stock now'; }
    if (window.watchPairs) window.watchPairs();
  }

  function fromPreview() {
    try { return JSON.parse(localStorage.getItem(PREVIEW_KEY) || 'null'); } catch (e) { return null; }
  }

  fetch('/api/stock', { headers: { Accept: 'application/json' } })
    .then(function (r) {
      if (!r.ok || !/json/.test(r.headers.get('content-type') || '')) throw new Error('no api');
      return r.json();
    })
    .then(show, function () { show(fromPreview()); }); // no API here (file or plain static preview): use practice data if any
})();
