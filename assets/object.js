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

  // Animations: nothing moves until asked. On a laptop the animation plays while the cursor is
  // over it; a click (or a tap on a phone) pauses and resumes. It stops by itself after ORBITS
  // loops. Without JavaScript the videos keep their native controls.
  var ORBITS = 2,      // video loops before it stops; each loop is two orbits
      canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches,
      calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      ICON = { play: '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 0l9 5-9 5z"/></svg>',
               pause: '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 0h3v10H1zM6 0h3v10H6z"/></svg>' },
      players = [];
  document.querySelectorAll('.player').forEach(function(box){
    var vids = Array.prototype.slice.call(box.querySelectorAll('video')),
        btn = document.createElement('button'),
        st = { loops: 0, last: 0, held: false };      // held: paused by the reader, so hover does not restart it
    btn.type = 'button'; btn.className = 'pp'; box.appendChild(btn);
    vids.forEach(function(v){ v.removeAttribute('controls'); v.removeAttribute('autoplay'); v.loop = true; v.muted = true; });
    function cur(){ for (var i = 0; i < vids.length; i++) if (vids[i].offsetParent !== null) return vids[i]; return vids[0]; }
    function label(){
      var on = !cur().paused;
      btn.innerHTML = (on ? ICON.pause : ICON.play) + '<span>' + (on ? 'Pause' : 'Play') + '</span>';
      btn.setAttribute('aria-label', on ? 'Pause animation' : 'Play animation');
    }
    function play(){ st.loops = 0; var v = cur(); st.last = v.currentTime; var p = v.play(); if (p && p.catch) p.catch(function(){}); }
    function pause(){ vids.forEach(function(v){ v.pause(); }); }
    vids.forEach(function(v){
      v.addEventListener('play', label); v.addEventListener('pause', label);
      v.addEventListener('timeupdate', function(){
        if (v.currentTime + 0.5 < st.last){            // wrapped round: one more orbit done
          st.loops++;
          if (st.loops >= ORBITS){ v.pause(); v.currentTime = 0; }
        }
        st.last = v.currentTime;
      });
    });
    box.addEventListener('click', function(){
      if (cur().paused){ st.held = false; play(); } else { st.held = true; pause(); }
    });
    if (canHover && !calm){
      box.addEventListener('mouseenter', function(){ if (!st.held) play(); });
      box.addEventListener('mouseleave', function(){ pause(); });
    }
    players.push({ pause: pause, label: label });
    label();
  });
  // Changing theme swaps which video is shown: stop everything so a hidden one never keeps playing.
  document.querySelectorAll('[data-theme-set]').forEach(function(b){
    b.addEventListener('click', function(){ setTimeout(function(){ players.forEach(function(p){ p.pause(); p.label(); }); }, 30); });
  });
})();
