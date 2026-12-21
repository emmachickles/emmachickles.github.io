// Shared behaviour for the per-object pages: theme toggle + reduced-motion handling.
(function(){
  (function(){
  var root = document.documentElement,
      btns = document.querySelectorAll('[data-theme-set]');
  function stored(){ try{ var t = localStorage.getItem('theme'); return (t === 'light' || t === 'dark') ? t : 'auto'; }catch(e){ return 'auto'; } }
  function render(){
    var s = stored();
    btns.forEach(function(b){ b.setAttribute('aria-pressed', b.getAttribute('data-theme-set') === s ? 'true' : 'false'); });
  }
  btns.forEach(function(b){
    b.addEventListener('click', function(){
      var v = b.getAttribute('data-theme-set');
      try{
        if (v === 'auto'){ localStorage.removeItem('theme'); root.removeAttribute('data-theme'); }
        else { localStorage.setItem('theme', v); root.setAttribute('data-theme', v); }
      }catch(e){ if (v === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', v); }
      render();
    });
  });
  render();
})();

  // Only play videos that are on screen and visible in the current theme, so several
  // looping videos don't compete for the decoder.
  if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches){
    var io = new IntersectionObserver(function(entries){
      entries.forEach(function(e){
        var v = e.target;
        if (e.isIntersecting && v.offsetParent !== null){ var p = v.play(); if (p && p.catch) p.catch(function(){}); }
        else v.pause();
      });
    }, {threshold: 0.15});
    document.querySelectorAll('video').forEach(function(v){ io.observe(v); });
    document.querySelectorAll('[data-theme-set]').forEach(function(b){
      b.addEventListener('click', function(){
        setTimeout(function(){
          document.querySelectorAll('video').forEach(function(v){
            if (v.offsetParent === null) v.pause();
            else { var r = v.getBoundingClientRect();
                   if (r.bottom > 0 && r.top < window.innerHeight){ var p = v.play(); if (p && p.catch) p.catch(function(){}); } }
          });
        }, 50);
      });
    });
  }

  // A stated preference for reduced motion: show posters with controls instead of looping.
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches){
    document.querySelectorAll('video').forEach(function(v){
      v.removeAttribute('autoplay'); v.removeAttribute('loop'); v.pause(); v.setAttribute('controls','');
    });
  }
})();
