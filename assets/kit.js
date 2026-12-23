/* Shared kit: theme choice (one per visitor, shared by every page on this domain), the top bar,
   and helpers that let canvas and Plotly demos follow the theme.
   Options, as data- attributes on the script tag:
     data-demo="Name"            last crumb in the bar
     data-code="https://..."     adds a Code link
     data-section, data-section-href   middle crumb (default: Demos, /#demos)
     data-max="1040px"           bar content width, to match the page
     data-wide                   bar spans the full window (for full-window apps)
     data-bar="off"              no bar (the page has its own theme buttons)
   Pages listen for the `ec-theme` event to redraw canvases; EC.color(name) reads a colour.
   Load synchronously in <head> so the saved theme applies before first paint. */
(function(){
  var root = document.documentElement, KEY = 'theme',
      me = document.currentScript, opt = (me && me.dataset) || {},
      mq = window.matchMedia('(prefers-color-scheme: dark)'),
      NAMES = ['bg','panel','ink','body','muted','faint','line','line2','grid','acc','acc2','hi',
               'ramp1','ramp2','ramp3','dim','blue','orange','green','amber','pink'];

  function stored(){ try{ var t = localStorage.getItem(KEY); return (t === 'light' || t === 'dark') ? t : 'auto'; }catch(e){ return 'auto'; } }
  function apply(v){ if (v === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', v); }
  apply(stored());

  function theme(){ return root.getAttribute('data-theme') || (mq.matches ? 'dark' : 'light'); }
  function snap(){ var cs = getComputedStyle(root), o = {}; NAMES.forEach(function(n){ o[n] = cs.getPropertyValue('--' + n).trim(); }); return o; }
  var now = null, nowTheme = null;
  function color(n){ if (!now){ now = snap(); nowTheme = theme(); } return (n in now) ? now[n] : getComputedStyle(root).getPropertyValue('--' + n).trim(); }

  // Tell the page the theme changed. detail.map maps each old colour to its new one.
  function changed(){
    var before = now || {}, t = theme();
    if (now && t === nowTheme) return;
    now = snap(); nowTheme = t;
    var map = {}; NAMES.forEach(function(n){ if (before[n] && before[n] !== now[n]) map[before[n].toLowerCase()] = now[n]; });
    document.dispatchEvent(new CustomEvent('ec-theme', {detail: {theme: t, map: map}}));
  }
  function render(){
    var s = stored();
    document.querySelectorAll('[data-theme-set]').forEach(function(b){ b.setAttribute('aria-pressed', b.getAttribute('data-theme-set') === s ? 'true' : 'false'); });
  }
  function set(v){
    color('bg');                                   // make sure the "before" colours are recorded
    try{ if (v === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); }catch(e){}
    apply(v); render(); changed();
  }
  if (mq.addEventListener) mq.addEventListener('change', changed);
  window.addEventListener('storage', function(e){ if (e.key === KEY){ color('bg'); apply(stored()); render(); changed(); } });

  // Swap colours inside any nested object (a Plotly layout or trace list), in place.
  function swap(o, map){
    if (!o || typeof o !== 'object') return;
    (Array.isArray(o) ? o.map(function(_, i){ return i; }) : Object.keys(o)).forEach(function(k){
      var v = o[k];
      if (typeof v === 'string'){ var r = map[v.toLowerCase()]; if (r) o[k] = r; }
      else if (v && typeof v === 'object' && !ArrayBuffer.isView(v)) swap(v, map);
    });
  }
  // Recolour every Plotly figure already on the page.
  function replot(map){
    if (!window.Plotly) return;
    document.querySelectorAll('.js-plotly-plot').forEach(function(gd){
      swap(gd.layout, map); swap(gd.data, map);
      try{ window.Plotly.react(gd, gd.data, gd.layout); }catch(e){}
    });
  }

  function esc(s){ return String(s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  function bar(){
    if (opt.bar === 'off' || document.querySelector('.ec-bar')) { render(); color('bg'); return; }
    var d = document.createElement('div');
    d.className = 'ec-bar' + (opt.wide !== undefined ? ' ec-wide' : '');
    d.innerHTML = '<div class="ec-in"><nav class="ec-crumbs" aria-label="Where this page sits">' +
      '<a href="/"><span class="ec-full">Emma Chickles</span><span class="ec-short">Home</span></a><span class="ec-sep ec-mid">&rsaquo;</span>' +
      '<a class="ec-mid" href="' + esc(opt.sectionHref || '/#demos') + '">' + esc(opt.section || 'Demos') + '</a>' +
      (opt.demo ? '<span class="ec-sep">&rsaquo;</span><b>' + esc(opt.demo) + '</b>' : '') + '</nav>' +
      (opt.code ? '<a class="ec-code" href="' + esc(opt.code) + '">Code</a>' : '') +
      '<div class="ec-theme" role="group" aria-label="Colour theme">' +
      '<button type="button" data-theme-set="auto" title="Follow this device\'s setting">Auto</button>' +
      '<button type="button" data-theme-set="light">Light</button>' +
      '<button type="button" data-theme-set="dark">Dark</button></div></div>';
    document.body.insertBefore(d, document.body.firstChild);
    if (opt.max) d.firstChild.style.maxWidth = opt.max;
    render(); color('bg');
  }
  // Any element with data-theme-set="auto|light|dark", in the bar or in the page, sets the theme.
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-theme-set]'); if (b) set(b.getAttribute('data-theme-set'));
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bar); else bar();

  window.EC = {theme: theme, color: color, set: set, swap: swap, replot: replot, names: NAMES};
})();
