/* "Try it: a binary and its signal" — interactive section of /lisa/.
   Everything is drawn on <canvas> in real time; no images, no libraries, no network requests.
   Nothing moves until Play is pressed; playback pauses by itself after AUTO_PAUSE seconds.

   Formulas (SI units):
     f      = 2 / P                                              gravitational-wave frequency
     Mc     = (m1 m2)^(3/5) / (m1 + m2)^(1/5)                    chirp mass
     A      = 2 (G Mc)^(5/3) (pi f)^(2/3) / (c^4 d)              strain amplitude
     fdot   = (96/5) pi^(8/3) (G Mc / c^3)^(5/3) f^(11/3)        drift, gravitational waves only
     tau    = (5/256) (G Mc / c^3)^(-5/3) (pi f)^(-8/3)          time to merger, detached
     a      = (G (m1 + m2) P^2 / 4 pi^2)^(1/3)                   separation (Kepler)
     R(m)   = Eggleton's zero-temperature white-dwarf fit, as given by Verbunt & Rappaport (1988)
     RL/a   = 0.49 q^(2/3) / (0.6 q^(2/3) + ln(1 + q^(1/3)))     Roche lobe (Eggleton 1983)
     Sn(f)  = Robson, Cornish & Liu (2019) analytic fit, with their 4-year confusion noise
     h+     = A (1 + cos^2 i) cos(2 pi f t),  hx = 2 A cos i sin(2 pi f t)   (so face-on, h = 2A)
     S/N^2  = A^2 T [ (1 + cos^2 i)^2 + 4 cos^2 i ] / Sn(f),     T = 4 yr
              (sky- and polarisation-averaged; inclination kept; the bracket averages to 16/5,
               which is Robson et al.'s <rho^2> = (16/5) A^2 T / Sn) */
(function () {
  'use strict';
  var root = document.getElementById('try');
  if (!root || !root.querySelector('canvas').getContext) return;

  // ---------- constants ----------
  var GMSUN = 1.32712440018e20,          // m^3 s^-2
      C = 299792458,                     // m s^-1
      TSUN = GMSUN / (C * C * C),        // s  (G Msun / c^3)
      RSUN = 6.957e8,                    // m
      KPC = 3.0856775814913673e19,       // m
      YR = 365.25 * 86400,               // s
      TOBS = 4 * YR,
      LARM = 2.5e9,                      // m
      FSTAR = 19.09e-3,                  // Hz, c / (2 pi L)
      SNR_MIN = 7,
      AUTO_PAUSE = 20,                   // s
      P_MIN = 3, P_MAX = 60, D_MIN = 0.1, D_MAX = 10,
      TICKS = [{name: 'J1138', P: 27.7}, {name: 'J1013', P: 8.56}],
      DEFAULTS = {m1: 0.60, m2: 0.30, P: 10, d: 1, inc: 60},
      PRESETS = {
        typical:  {m1: 0.60, m2: 0.30, P: 20,  d: 1,   inc: 60},
        shortest: {m1: 0.55, m2: 0.27, P: 5.4, d: 5,   inc: 38},
        heavy:    {m1: 1.00, m2: 0.80, P: 10,  d: 0.3, inc: 30},
        faint:    {m1: 0.30, m2: 0.20, P: 45,  d: 8,   inc: 80}
      };

  // ---------- physics ----------
  function wdRadius(m) {                 // Rsun; Eggleton's fit (Verbunt & Rappaport 1988, eq. 15)
    var x = m / 1.44, y = m / 0.00057;
    return 0.0114 * Math.sqrt(Math.pow(x, -2 / 3) - Math.pow(x, 2 / 3)) *
           Math.pow(1 + 3.5 * Math.pow(y, -2 / 3) + 1 / y, -2 / 3);
  }
  function rocheFrac(q) {                // RL / a for the star whose mass is q times its companion's
    var q23 = Math.pow(q, 2 / 3);
    return 0.49 * q23 / (0.6 * q23 + Math.log(1 + Math.pow(q, 1 / 3)));
  }
  function lisaSn(f) {                   // Hz^-1; Robson, Cornish & Liu 2019, eqs. 1, 10-14, Table 1 (4 yr)
    var poms = 2.25e-22 * (1 + Math.pow(2e-3 / f, 4)),
        pacc = 9e-30 * (1 + Math.pow(0.4e-3 / f, 2)) * (1 + Math.pow(f / 8e-3, 4)),
        cs = Math.cos(f / FSTAR),
        sn = 10 / (3 * LARM * LARM) * (poms + 2 * (1 + cs * cs) * pacc / Math.pow(2 * Math.PI * f, 4)) *
             (1 + 0.6 * (f / FSTAR) * (f / FSTAR)),
        sc = 9e-45 * Math.pow(f, -7 / 3) * Math.exp(-Math.pow(f, 0.138) - 221 * f * Math.sin(521 * f)) *
             (1 + Math.tanh(1680 * (0.00113 - f)));
    return sn + sc;
  }
  function compute(s) {
    var o = {}, M = s.m1 + s.m2, Ps = s.P * 60, ci = Math.cos(s.inc * Math.PI / 180);
    if (s.inc >= 90) ci = 0;
    o.f = 2 / Ps;
    o.mc = Math.pow(s.m1 * s.m2, 0.6) / Math.pow(M, 0.2);
    var tc = o.mc * TSUN;
    o.A = 2 * Math.pow(tc, 5 / 3) * Math.pow(Math.PI * o.f, 2 / 3) * C / (s.d * KPC);
    o.fdot = 96 / 5 * Math.pow(Math.PI, 8 / 3) * Math.pow(tc, 5 / 3) * Math.pow(o.f, 11 / 3);
    o.tau = 5 / 256 * Math.pow(tc, -5 / 3) * Math.pow(Math.PI * o.f, -8 / 3);
    o.a = Math.pow(GMSUN * M * Ps * Ps / (4 * Math.PI * Math.PI), 1 / 3);
    o.R1 = wdRadius(s.m1) * RSUN; o.R2 = wdRadius(s.m2) * RSUN;
    o.RL1 = o.a * rocheFrac(s.m1 / s.m2); o.RL2 = o.a * rocheFrac(s.m2 / s.m1);
    o.ap = 1 + ci * ci; o.ax = 2 * ci;                   // h+ = A ap cos, hx = A ax sin
    o.Finc = o.ap * o.ap + o.ax * o.ax;
    o.sn = lisaSn(o.f);
    o.snr = o.A * Math.sqrt(TOBS * o.Finc / o.sn);
    o.hc = o.A * Math.sqrt(o.Finc * o.f * TOBS);         // so that hc / sqrt(f Sn) = S/N
    o.dL = o.A * o.ap * LARM / 2;                        // peak arm-length change, m
    o.ci = ci; o.si = Math.sqrt(1 - ci * ci);
    o.Tdisp = 6 * Math.pow(s.P / 10, 0.4);               // seconds on screen per orbit
    return o;
  }

  // ---------- state ----------
  var S = {m1: DEFAULTS.m1, m2: DEFAULTS.m2, P: DEFAULTS.P, d: DEFAULTS.d, inc: DEFAULTS.inc},
      Q = compute(S),
      phi = 0.7, playing = false, elapsed = 0, lastTs = 0, raf = 0, frames = 0,
      K = {}, sens = null;

  function $(id) { return document.getElementById(id); }
  var el = {
    m1: $('lab-m1'), m2: $('lab-m2'), P: $('lab-p'), d: $('lab-d'), inc: $('lab-i'),
    play: $('lab-play'), reset: $('lab-reset'), status: $('lab-status'), roche: $('lab-roche'),
    verdict: $('lab-verdict'), ticks: $('lab-ticks')
  };
  var cv = {bin: $('lab-bin'), det: $('lab-det'), sig: $('lab-sig'), sens: $('lab-sens')}, ctx = {}, sz = {};
  Object.keys(cv).forEach(function (k) { ctx[k] = cv[k].getContext('2d'); sz[k] = {w: 0, h: 0}; });

  // log sliders: integer 0..1000
  function pFromV(v) { return P_MIN * Math.pow(P_MAX / P_MIN, v / 1000); }
  function vFromP(p) { return Math.round(1000 * Math.log(p / P_MIN) / Math.log(P_MAX / P_MIN)); }
  function dFromV(v) { return D_MIN * Math.pow(D_MAX / D_MIN, v / 1000); }
  function vFromD(d) { return Math.round(1000 * Math.log(d / D_MIN) / Math.log(D_MAX / D_MIN)); }

  // ---------- formatting ----------
  var SUP = {'0': '\u2070', '1': '\u00b9', '2': '\u00b2', '3': '\u00b3', '4': '\u2074', '5': '\u2075',
             '6': '\u2076', '7': '\u2077', '8': '\u2078', '9': '\u2079', '-': '\u207b'};
  function sup(n) { return String(n).split('').map(function (ch) { return SUP[ch] || ch; }).join(''); }
  function mant(x, dig) {
    var e = Math.floor(Math.log10(x)), m = x / Math.pow(10, e);
    if (+m.toFixed(dig) >= 10) { m /= 10; e += 1; }
    return [m.toFixed(dig), e];
  }
  function sciHTML(x, dig) { var p = mant(x, dig); return p[0] + ' &times; 10<sup>' + String(p[1]).replace('-', '&minus;') + '</sup>'; }
  function sciTxt(x, dig) { var p = mant(x, dig); return p[0] + '\u00d710' + sup(p[1]); }
  function sig3(x) { return x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2); }
  function group(x) { return Math.round(x).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function km(m) { var k = m / 1000, p = Math.pow(10, Math.floor(Math.log10(k)) - 1); return group(Math.round(k / p) * p) + ' km'; }
  function years(sec) {
    var y = sec / YR;
    if (y >= 1e9) return sig3(y / 1e9) + ' billion years';
    if (y >= 1e6) return sig3(y / 1e6) + ' million years';
    if (y >= 1e3) return group(Math.round(y / 100) * 100) + ' years';
    return sig3(y) + ' years';
  }
  function fmtP(p) { return sig3(p) + ' min'; }
  function fmtD(d) { return (d < 1 ? d.toFixed(2) : sig3(d)) + ' kpc'; }
  function fmtLen(m) {
    var pm = m * 1e12;
    return pm >= 0.1 ? sig3(pm) + ' pm' : sig3(pm * 1000) + ' fm';
  }

  // ---------- colours ----------
  function readColours() {
    var cs = getComputedStyle(document.documentElement);
    ['bg', 'panel', 'ink', 'body', 'muted', 'faint', 'line', 'line2', 'grid', 'acc', 'blue', 'orange', 'amber', 'green']
      .forEach(function (n) { K[n] = cs.getPropertyValue('--' + n).trim() || '#888888'; });
    K.dark = lum(K.bg) < 0.5;
  }
  function rgb(hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return isNaN(n) ? [128, 128, 128] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function lum(hex) { var c = rgb(hex); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; }
  function rgba(hex, a) { var c = rgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function mixW(hex, t, b) {            // mix towards white by t, then scale brightness by b
    var c = rgb(hex);
    return 'rgb(' + c.map(function (v) { return Math.round((v + (255 - v) * t) * b); }).join(',') + ')';
  }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  var FONT = '-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Helvetica,Arial,sans-serif';
  function font(c, px, bold) { c.font = (bold ? '600 ' : '') + px + 'px ' + FONT; }

  // ---------- canvas sizing ----------
  function fit(k) {
    var r = cv[k].getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 3),
        w = Math.round(r.width), h = Math.round(r.height);
    if (!w || !h) return false;
    if (cv[k].width !== Math.round(w * dpr) || cv[k].height !== Math.round(h * dpr)) {
      cv[k].width = Math.round(w * dpr); cv[k].height = Math.round(h * dpr);
      if (k === 'sens') sens = null;
    }
    ctx[k].setTransform(dpr, 0, 0, dpr, 0, 0);
    sz[k].w = w; sz[k].h = h;
    return true;
  }

  // strain contrast, 0..1, from log10(A) between 1e-24 and 1e-20
  function contrast() { return clamp((Math.log10(Q.A) + 24) / 4, 0, 1); }

  // ---------- panel 1: the binary ----------
  var A_LO = Math.log(Math.pow(GMSUN * 0.3 * 180 * 180 / 39.478, 1 / 3)),
      A_HI = Math.log(Math.pow(GMSUN * 2.4 * 3600 * 3600 / 39.478, 1 / 3));
  function drawStar(c, x, y, R, hex) {
    var halo = Math.max(7, R * 0.8), g = c.createRadialGradient(x, y, Math.max(R * 0.6, 0), x, y, R + halo);
    g.addColorStop(0, rgba(hex, K.dark ? 0.55 : 0.42)); g.addColorStop(1, rgba(hex, 0));
    c.fillStyle = g; c.beginPath(); c.arc(x, y, R + halo, 0, 6.2832); c.fill();
    var Rd = Math.max(R, 0.6), d = c.createRadialGradient(x, y, 0, x, y, Rd), u = 0.65;
    [0, 0.4, 0.7, 0.88, 0.97, 1].forEach(function (rho) {
      var I = 1 - u * (1 - Math.sqrt(1 - rho * rho));          // linear limb darkening
      d.addColorStop(rho, mixW(hex, 0.8 * Math.pow(I, 1.6), 0.6 + 0.4 * I));
    });
    c.fillStyle = d; c.beginPath(); c.arc(x, y, Rd, 0, 6.2832); c.fill();
  }
  function niceLen(m) {                  // 1, 2 or 5 times a power of ten, at or below m
    var p = Math.pow(10, Math.floor(Math.log10(m))), r = m / p;
    return (r >= 5 ? 5 : r >= 2 ? 2 : 1) * p;
  }
  function drawBin() {
    if (!fit('bin')) return;
    var c = ctx.bin, w = sz.bin.w, h = sz.bin.h, cx = w / 2, cy = h / 2 + 4, hm = Math.min(w, h) / 2;
    c.clearRect(0, 0, w, h);
    var s = clamp((Math.log(Q.a) - A_LO) / (A_HI - A_LO), 0, 1),
        aPx = hm * (0.24 + 0.40 * s), k = aPx / Q.a, M = S.m1 + S.m2,
        r1 = aPx * S.m2 / M, r2 = aPx * S.m1 / M, R1 = Q.R1 * k, R2 = Q.R2 * k,
        ci = Q.ci, si = Q.si;

    // gravitational waves: a two-armed trailing spiral in the orbital plane (schematic)
    var r0 = Math.max(r1 + R1, r2 + R2) + 7, rmax = Math.sqrt(w * w + h * h) / 2,
        lam = clamp(hm * 0.16 * Math.pow(S.P / 10, 0.45), 14, hm * 0.42),
        base = 0.22 + 0.68 * contrast();
    c.lineCap = 'butt'; c.lineJoin = 'round';
    for (var arm = 0; arm < 4; arm++) {
      var crest = arm % 2 === 0, off = arm * Math.PI / 2;
      c.strokeStyle = crest ? K.acc : K.muted; c.lineWidth = crest ? 2.2 : 1.1;
      var prev = null, next = r0;
      for (var r = r0; r <= rmax; r += Math.min(2.5, 4 * lam / (Math.PI * r))) {   // steps of at most 4 px along the arm
        var th = phi + off - Math.PI * (r - r0) / lam,
            px = cx + r * Math.cos(th), py = cy - r * Math.sin(th) * ci;
        if (r >= next) {                                                          // new opacity every 10 px of radius
          next = r + 10;
          if (prev !== null) { c.lineTo(px, py); c.stroke(); }
          c.globalAlpha = base * (crest ? 1 : 0.55) * Math.pow(r0 / r, 0.55) * clamp((rmax - r) / (0.3 * rmax), 0, 1);
          c.beginPath(); c.moveTo(px, py);
        } else c.lineTo(px, py);
        prev = px;
      }
      c.stroke();
    }
    c.globalAlpha = 1;

    // orbits and centre of mass
    c.strokeStyle = K.line2; c.lineWidth = 1; c.setLineDash([3, 4]);
    [r1, r2].forEach(function (rr) {
      c.beginPath(); c.ellipse(cx, cy, rr, Math.max(rr * ci, 0.01), 0, 0, 6.2832); c.stroke();
    });
    c.setLineDash([]);
    c.strokeStyle = K.muted; c.beginPath(); c.moveTo(cx - 3, cy); c.lineTo(cx + 3, cy); c.moveTo(cx, cy - 3); c.lineTo(cx, cy + 3); c.stroke();

    // stars, far one first (the half of the orbit drawn towards the top is the far half)
    var y1 = r1 * Math.sin(phi), y2 = -r2 * Math.sin(phi),
        st = [{x: cx + r1 * Math.cos(phi), y: cy - y1 * ci, z: -y1 * si, R: R1, col: K.blue},
              {x: cx - r2 * Math.cos(phi), y: cy - y2 * ci, z: -y2 * si, R: R2, col: K.orange}];
    st.sort(function (p, q) { return p.z - q.z; });
    st.forEach(function (p) { drawStar(c, p.x, p.y, p.R, p.col); });

    // legend, scale bar, viewing angle
    font(c, 11); c.textBaseline = 'middle'; c.textAlign = 'left';
    c.fillStyle = rgba(K.panel, 0.8);
    c.fillRect(4, 4, Math.max(c.measureText('star 1: 0.00 M\u2609, radius 00,000 km').width + 30, 150), 38);
    c.fillRect(4, h - 42, 120, 36); c.fillRect(w - 112, h - 42, 106, 36);
    [[K.blue, 'star 1: ' + S.m1.toFixed(2) + ' M\u2609, radius ' + km(Q.R1)],
     [K.orange, 'star 2: ' + S.m2.toFixed(2) + ' M\u2609, radius ' + km(Q.R2)]].forEach(function (L, j) {
      c.fillStyle = L[0]; c.beginPath(); c.arc(14, 15 + 16 * j, 4, 0, 6.2832); c.fill();
      c.fillStyle = K.body; c.fillText(L[1], 24, 15 + 16 * j);
    });
    var bar = niceLen(0.3 * w / k), bpx = bar * k;
    c.strokeStyle = K.ink; c.lineWidth = 1.5; c.beginPath();
    c.moveTo(12, h - 22); c.lineTo(12, h - 14); c.lineTo(12 + bpx, h - 14); c.lineTo(12 + bpx, h - 22); c.stroke();
    c.fillStyle = K.body; c.textBaseline = 'alphabetic'; c.fillText(group(bar / 1000) + ' km', 12, h - 27);
    c.textAlign = 'right'; c.fillStyle = K.muted;
    c.fillText('orbit tilted ' + S.inc + '\u00b0', w - 12, h - 26);
    c.fillText('waves: schematic', w - 12, h - 12);
  }

  // ---------- panel 2: the detector ----------
  function drawDet() {
    if (!fit('det')) return;
    var c = ctx.det, w = sz.det.w, h = sz.det.h;
    c.clearRect(0, 0, w, h);
    var R = Math.min(h * 0.40, w * 0.27), cx = Math.min(w * 0.36, R * 0.95 + 26), cy = h * 0.52 + R * 0.1,
        eps = 0.12 + 0.18 * contrast(),
        hp = eps * Q.ap / 2 * Math.cos(2 * phi), hx = eps * Q.ax / 2 * Math.sin(2 * phi),
        rest = [], now = [];
    for (var j = 0; j < 3; j++) {
      var a = -Math.PI / 2 + j * 2 * Math.PI / 3, x = R * Math.cos(a), y = R * Math.sin(a);
      rest.push([cx + x, cy + y]);
      now.push([cx + x + 0.5 * (hp * x + hx * y), cy + y + 0.5 * (hx * x - hp * y)]);
    }
    function tri(p) { c.beginPath(); c.moveTo(p[0][0], p[0][1]); c.lineTo(p[1][0], p[1][1]); c.lineTo(p[2][0], p[2][1]); c.closePath(); }
    c.strokeStyle = K.line2; c.lineWidth = 1; c.setLineDash([3, 4]); tri(rest); c.stroke(); c.setLineDash([]);
    c.strokeStyle = K.orange; c.lineWidth = 1.6; c.lineJoin = 'round'; tri(now); c.stroke();
    now.forEach(function (p) {
      c.fillStyle = K.panel; c.strokeStyle = K.ink; c.lineWidth = 1.5;
      c.beginPath(); c.arc(p[0], p[1], 5, 0, 6.2832); c.fill(); c.stroke();
      c.fillStyle = K.ink; c.beginPath(); c.arc(p[0], p[1], 1.6, 0, 6.2832); c.fill();
    });
    font(c, 11); c.fillStyle = K.body; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.fillText('arm: 2.5 million km', cx, cy + R * 0.5 + 22);

    // inset: where LISA flies (not to scale, static)
    var iw = Math.min(118, w * 0.33), ih = iw * 0.62, ix = w - iw - 10, iy = 10,
        ox = ix + iw / 2, oy = iy + ih / 2 + 2, rx = iw * 0.40, ry = ih * 0.34;
    c.strokeStyle = K.line2; c.lineWidth = 1; c.beginPath(); c.ellipse(ox, oy, rx, ry, 0, 0, 6.2832); c.stroke();
    c.fillStyle = K.amber; c.beginPath(); c.arc(ox, oy, 4, 0, 6.2832); c.fill();
    var ea = 2.5, la = ea - 0.6, ex = ox + rx * Math.cos(ea), ey = oy + ry * Math.sin(ea),
        lx = ox + rx * Math.cos(la), ly = oy + ry * Math.sin(la);
    c.fillStyle = K.blue; c.beginPath(); c.arc(ex, ey, 2.8, 0, 6.2832); c.fill();
    c.strokeStyle = K.orange; c.lineWidth = 1.2; c.beginPath();
    c.moveTo(lx, ly - 4.5); c.lineTo(lx + 4, ly + 2.5); c.lineTo(lx - 4, ly + 2.5); c.closePath(); c.stroke();
    font(c, 10); c.fillStyle = K.muted; c.textAlign = 'center';
    c.fillText('Sun', ox, oy - 8);
    c.textAlign = 'right'; c.fillText('Earth', ex - 6, ey + 3);
    c.textAlign = 'center'; c.fillText('LISA', lx, ly + 15);

    font(c, 11); c.textAlign = 'right'; c.fillStyle = K.muted;
    var ex10 = Math.round(Math.log10(eps / (2 * Q.A)));
    c.fillText('real change ' + fmtLen(Q.dL), w - 12, h - 26);
    c.fillText('drawn about 10' + sup(ex10) + '\u00d7 larger', w - 12, h - 12);
  }

  // ---------- panel 3: the signal ----------
  function hash(k) { var x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function gauss(k) { return Math.sqrt(-2 * Math.log(hash(k) + 1e-9)) * Math.cos(6.2832 * hash(k + 0.5)); }
  var WIN = 30, NBIN = 24;               // minutes of signal across the panel; noisy points per wave cycle
  function drawSig() {
    if (!fit('sig')) return;
    var c = ctx.sig, w = sz.sig.w, h = sz.sig.h, mid = h / 2;
    c.clearRect(0, 0, w, h);
    var sigma = Math.sqrt(NBIN / 2) / Math.max(Q.snr, 1e-3) * Math.sqrt(Q.Finc) / Math.max(Q.ap, 1e-6),
        // (sigma is in units of the h+ amplitude; a matched filter over these points recovers the S/N)
        half = clamp(1 + 2.2 * sigma, 1.3, 6), sc = (h / 2 - 9) / half,
        psi1 = 2 * phi, span = 4 * Math.PI * WIN / S.P, psi0 = psi1 - span;
    function X(psi) { return (psi - psi0) / span * w; }
    c.strokeStyle = K.line2; c.lineWidth = 1; c.beginPath(); c.moveTo(0, mid); c.lineTo(w, mid); c.stroke();

    // what four years of data would give, averaged in step with the wave
    c.fillStyle = K.muted; c.globalAlpha = 0.75;
    var dpsi = 2 * Math.PI / NBIN, k0 = Math.ceil(psi0 / dpsi), k1 = Math.floor(psi1 / dpsi);
    for (var k = k0; k <= k1; k++) {
      var p = k * dpsi, y = mid - sc * (Math.cos(p) + sigma * gauss(k));
      if (y < 2 || y > h - 2) continue;
      c.beginPath(); c.arc(X(p), y, 1.25, 0, 6.2832); c.fill();
    }
    c.globalAlpha = 1;
    function wave(amp, shift, col, dash, lw) {
      c.strokeStyle = col; c.lineWidth = lw; c.setLineDash(dash); c.beginPath();
      for (var x = 0; x <= w; x += 1) {
        var yy = mid - sc * amp * Math.cos(psi0 + span * x / w - shift);
        if (x) c.lineTo(x, yy); else c.moveTo(x, yy);
      }
      c.stroke(); c.setLineDash([]);
    }
    if (Q.ax > 0.004) wave(Q.ax / Q.ap, Math.PI / 2, K.orange, [5, 4], 1.3);
    wave(1, 0, K.acc, [], 2);

    font(c, 10.5); c.textBaseline = 'alphabetic';
    function tag(txt, x, y, align, col) {
      c.textAlign = align; var tw = c.measureText(txt).width, x0 = align === 'left' ? x - 3 : x - tw - 3;
      c.fillStyle = rgba(K.panel, 0.82); c.fillRect(x0, y - 11, tw + 6, 15);
      c.fillStyle = col; c.fillText(txt, x, y);
    }
    tag('h+ peak ' + sciTxt(Q.A * Q.ap, 1), 8, 14, 'left', K.acc);
    tag('h\u00d7 peak ' + (Q.ax > 0.004 ? sciTxt(Q.A * Q.ax, 1) : '0'), 8, h - 6, 'left', K.orange);
    tag(WIN + ' min of signal', w - 8, h - 6, 'right', K.muted);
    tag('dots: 4 yr of data, averaged', w - 8, 14, 'right', K.muted);
  }

  // ---------- panel 4: strain against frequency ----------
  var FX0 = -4, FX1 = Math.log10(0.03), HY0 = -22, HY1 = -16;
  function drawSens() {
    if (!fit('sens')) return;
    var c = ctx.sens, w = sz.sens.w, h = sz.sens.h, ml = 54, mr = 10, mt = 10, mb = 34,
        pw = w - ml - mr, ph = h - mt - mb;
    function X(lf) { return ml + (lf - FX0) / (FX1 - FX0) * pw; }
    function Y(lh) { return mt + (HY1 - lh) / (HY1 - HY0) * ph; }
    if (!sens) {
      sens = [];
      for (var j = 0; j <= 260; j++) { var lf = FX0 + (FX1 - FX0) * j / 260, f = Math.pow(10, lf); sens.push([lf, 0.5 * Math.log10(f * lisaSn(f))]); }
    }
    c.clearRect(0, 0, w, h);
    // grid and axes
    font(c, 10.5); c.lineWidth = 1; c.textBaseline = 'middle'; c.textAlign = 'right';
    for (var e = HY0; e <= HY1; e++) {
      c.strokeStyle = K.line; c.beginPath(); c.moveTo(ml, Y(e)); c.lineTo(w - mr, Y(e)); c.stroke();
      if ((e - HY0) % 2 === 0) { c.fillStyle = K.muted; c.fillText('10' + sup(e), ml - 6, Y(e)); }
    }
    c.textAlign = 'center'; c.textBaseline = 'top';
    [[-4, '0.1'], [-3, '1'], [-2, '10']].forEach(function (t) {
      c.strokeStyle = K.line; c.beginPath(); c.moveTo(X(t[0]), mt); c.lineTo(X(t[0]), mt + ph); c.stroke();
      c.fillStyle = K.muted; c.fillText(t[1], X(t[0]), mt + ph + 5);
    });
    c.fillStyle = K.muted; c.fillText('gravitational-wave frequency (mHz)', ml + pw / 2, mt + ph + 19);
    c.save(); c.translate(9, mt + ph / 2); c.rotate(-Math.PI / 2); c.textBaseline = 'middle';
    c.fillText('characteristic strain', 0, 0); c.restore();
    c.strokeStyle = K.line2; c.strokeRect(ml + 0.5, mt + 0.5, pw - 1, ph - 1);

    c.save(); c.beginPath(); c.rect(ml, mt, pw, ph); c.clip();
    // region below the curve
    c.beginPath(); c.moveTo(X(sens[0][0]), Y(HY0));
    sens.forEach(function (p) { c.lineTo(X(p[0]), Y(p[1])); });
    c.lineTo(X(FX1), Y(HY0)); c.closePath(); c.fillStyle = rgba(K.muted, 0.13); c.fill();
    c.beginPath(); sens.forEach(function (p, j) { if (j) c.lineTo(X(p[0]), Y(p[1])); else c.moveTo(X(p[0]), Y(p[1])); });
    c.strokeStyle = K.ink; c.lineWidth = 1.6; c.stroke();
    // range the period slider covers, and the two ATLAS periods (frequencies only)
    var xa = X(Math.log10(2 / (P_MAX * 60))), xb = X(Math.log10(2 / (P_MIN * 60)));
    c.strokeStyle = K.muted; c.lineWidth = 2; c.beginPath(); c.moveTo(xa, mt + ph - 1.5); c.lineTo(xb, mt + ph - 1.5); c.stroke();
    font(c, 10); c.textBaseline = 'alphabetic'; c.textAlign = 'center';
    TICKS.forEach(function (t) {
      var x = X(Math.log10(2 / (t.P * 60)));
      c.strokeStyle = K.muted; c.lineWidth = 1; c.beginPath(); c.moveTo(x, mt + ph); c.lineTo(x, mt + ph - 9); c.stroke();
      c.fillStyle = K.muted; c.fillText(t.name, x, mt + ph - 12);
    });
    // the source
    var lf0 = Math.log10(Q.f), x0 = X(lf0), y0 = Y(clamp(Math.log10(Q.hc), HY0 + 0.05, HY1 - 0.05)),
        yc = Y(0.5 * Math.log10(Q.f * Q.sn)), ok = Q.snr >= SNR_MIN, colr = ok ? K.acc : K.muted;
    c.strokeStyle = colr; c.lineWidth = 1.2; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0, yc); c.stroke(); c.setLineDash([]);
    c.fillStyle = colr; c.strokeStyle = K.panel; c.lineWidth = 2; c.beginPath(); c.arc(x0, y0, 5.5, 0, 6.2832); c.fill(); c.stroke();
    font(c, 11, true); c.fillStyle = K.ink; c.textBaseline = 'middle';
    var lab = 'S/N ' + fmtSnr(Q.snr), right = x0 + 12 + c.measureText(lab).width < ml + pw;
    c.textAlign = right ? 'left' : 'right'; c.fillText(lab, x0 + (right ? 10 : -10), y0 > mt + ph - 34 ? y0 - 14 : Math.max(y0, mt + 9));
    c.restore();
    font(c, 10.5); c.fillStyle = K.body; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.fillText('curve: LISA, 4-year sensitivity', ml + 8, mt + 16);
  }
  function fmtSnr(x) { return x >= 1000 ? group(Math.round(x / 10) * 10) : x >= 10 ? x.toFixed(0) : x >= 1 ? x.toFixed(1) : x.toFixed(2); }

  // ---------- text read-outs ----------
  function setHTML(id, html) { var n = $(id); if (n && n.innerHTML !== html) n.innerHTML = html; }
  function readouts() {
    setHTML('lab-m1-o', S.m1.toFixed(2) + ' M<sub>&#9737;</sub>');
    setHTML('lab-m2-o', S.m2.toFixed(2) + ' M<sub>&#9737;</sub>');
    setHTML('lab-p-o', fmtP(S.P)); setHTML('lab-d-o', fmtD(S.d)); setHTML('lab-i-o', S.inc + '&deg;');
    el.m1.setAttribute('aria-valuetext', S.m1.toFixed(2) + ' solar masses');
    el.m2.setAttribute('aria-valuetext', S.m2.toFixed(2) + ' solar masses');
    el.P.setAttribute('aria-valuetext', sig3(S.P) + ' minutes');
    el.d.setAttribute('aria-valuetext', (S.d < 1 ? S.d.toFixed(2) : sig3(S.d)) + ' kiloparsecs');
    el.inc.setAttribute('aria-valuetext', S.inc + ' degrees' + (S.inc === 0 ? ', face-on' : S.inc === 90 ? ', edge-on' : ''));

    setHTML('lab-o-f', sig3(Q.f * 1000) + ' mHz <small>one wave every ' + sig3(S.P / 2) + ' min</small>');
    setHTML('lab-o-a', km(Q.a) + ' <small>' + sig3(Q.a / 6.371e6) + ' Earth radii</small>');
    setHTML('lab-o-mc', Q.mc.toFixed(3) + ' M<sub>&#9737;</sub>');
    setHTML('lab-o-A', sciHTML(Q.A, 2));
    setHTML('lab-o-dl', fmtLen(Q.dL) + ' <small>on an arm of 2.5 million km</small>');
    setHTML('lab-o-fdot', sciHTML(Q.fdot, 2) + ' Hz/s <small>' + sciHTML(Q.fdot * TOBS / Q.f, 1) + ' of the frequency in 4 years</small>');
    setHTML('lab-o-tau', years(Q.tau));
    setHTML('lab-o-snr', fmtSnr(Q.snr));
    setHTML('lab-speed', 'One orbit is shown in ' + Q.Tdisp.toFixed(1) + ' s; the real orbit takes ' + fmtP(S.P) +
      ', so the display runs about ' + Math.round(S.P * 60 / Q.Tdisp / 10) * 10 + ' times faster than life.');

    var ok = Q.snr >= SNR_MIN;
    setHTML('lab-mini', sig3(Q.f * 1000) + ' mHz &middot; strain ' + sciHTML(Q.A, 1) + ' &middot; S/N ' + fmtSnr(Q.snr) + (ok ? ' (detectable)' : ' (below threshold)'));
    el.verdict.className = 'lab-verdict ' + (ok ? 'yes' : 'no');
    setHTML('lab-verdict', ok
      ? '<strong>Detectable in 4 years.</strong> Signal-to-noise ' + fmtSnr(Q.snr) + ', above the threshold of ' + SNR_MIN + '.'
      : '<strong>Below the 4-year threshold.</strong> Signal-to-noise ' + fmtSnr(Q.snr) + '; the threshold used here is ' + SNR_MIN + '.');

    // Roche geometry
    var f1 = Q.R1 / Q.RL1, f2 = Q.R2 / Q.RL2, msg, cls = '';
    if (Q.R1 + Q.R2 >= Q.a) {
      msg = 'At this period the two stars would touch: their radii add up to more than the separation. A pair like this would already have merged.'; cls = 'warn';
    } else if (f1 >= 1 || f2 >= 1) {
      var who = (f2 >= 1 && f1 >= 1) ? 'both stars' : f2 >= 1 ? 'star 2' : 'star 1',
          light = (f2 >= 1 && f1 >= 1) ? '' : ((f2 >= 1 ? S.m2 <= S.m1 : S.m1 <= S.m2) ? ', the lighter and larger one,' : '');
      msg = 'At this period ' + who + light + ' would be overflowing ' + (who === 'both stars' ? 'their Roche lobes' : 'its Roche lobe') +
            ' (the region where a star\u2019s own gravity holds its gas): mass transfer. The drift and merger time below assume a detached pair and would not apply.'; cls = 'warn';
    } else {
      var big = f2 >= f1 ? 2 : 1;
      msg = 'Detached: both stars fit inside their Roche lobes (the region where a star\u2019s own gravity holds its gas). Star ' + big +
            ' fills ' + Math.round(100 * Math.max(f1, f2)) + ' per cent of its lobe radius.';
    }
    el.roche.className = 'lab-roche ' + cls;
    if (el.roche.textContent !== msg) el.roche.textContent = msg;
  }

  // ---------- drawing and motion ----------
  function drawMoving() { drawBin(); drawDet(); drawSig(); }
  function drawAll() { drawMoving(); drawSens(); }
  function frame(ts) {
    if (!playing) return;
    var dt = Math.min((ts - lastTs) / 1000, 0.05); lastTs = ts;
    if (dt > 0) { phi += 2 * Math.PI * dt / Q.Tdisp; elapsed += dt; }
    frames++;
    drawMoving();
    if (elapsed >= AUTO_PAUSE) { stop('Paused by itself after ' + AUTO_PAUSE + ' s. Press Play to run it again.'); return; }
    raf = requestAnimationFrame(frame);
  }
  function start() {
    if (playing) return;
    playing = true; elapsed = 0; lastTs = performance.now();
    el.play.textContent = 'Pause'; el.play.setAttribute('aria-pressed', 'true');
    el.status.textContent = 'Playing. It pauses by itself after ' + AUTO_PAUSE + ' s.';
    raf = requestAnimationFrame(frame);
  }
  function stop(msg) {
    if (!playing) return;
    playing = false; cancelAnimationFrame(raf);
    el.play.textContent = 'Play'; el.play.setAttribute('aria-pressed', 'false');
    el.status.textContent = msg || 'Paused.';
  }
  el.play.addEventListener('click', function () { if (playing) stop(); else start(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      if (!es[es.length - 1].isIntersecting) stop('Paused because the section scrolled out of view.');
    }).observe(root);
  }

  // ---------- controls ----------
  function fromSliders() {
    S.m1 = +el.m1.value; S.m2 = +el.m2.value; S.P = pFromV(+el.P.value); S.d = dFromV(+el.d.value); S.inc = +el.inc.value;
    update();
  }
  function toSliders(v) {
    el.m1.value = v.m1; el.m2.value = v.m2; el.P.value = vFromP(v.P); el.d.value = vFromD(v.d); el.inc.value = v.inc;
    S.m1 = v.m1; S.m2 = v.m2; S.P = v.P; S.d = v.d; S.inc = v.inc;   // exact values, not the slider's rounding
    update();
  }
  function update() {
    Q = compute(S); readouts();
    if (playing) drawSens(); else drawAll();   // while paused a slider move redraws one still frame
  }
  ['m1', 'm2', 'P', 'd', 'inc'].forEach(function (k) { el[k].addEventListener('input', fromSliders); });
  el.reset.addEventListener('click', function () { stop(); phi = 0.7; toSliders(DEFAULTS); });
  root.querySelectorAll('[data-preset]').forEach(function (b) {
    b.addEventListener('click', function () { var p = PRESETS[b.getAttribute('data-preset')]; if (p) toSliders(p); });
  });
  // ticks under the period slider: orbital periods only
  TICKS.forEach(function (t) {
    var s = document.createElement('span');
    s.style.left = (100 * Math.log(t.P / P_MIN) / Math.log(P_MAX / P_MIN)).toFixed(2) + '%';
    s.textContent = t.name + ' ' + t.P + ' min';
    el.ticks.appendChild(s);
  });

  // ---------- theme, size ----------
  function retheme() { readColours(); drawAll(); }
  document.addEventListener('ec-theme', retheme);
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', function () { setTimeout(retheme, 0); });
  }
  if ('ResizeObserver' in window) {
    var ro = new ResizeObserver(function () { if (!playing) drawAll(); else drawSens(); });
    Object.keys(cv).forEach(function (k) { ro.observe(cv[k]); });
  } else window.addEventListener('resize', function () { drawAll(); });

  readColours(); toSliders(DEFAULTS);
  window.lisaLab = {                      // for tests
    get frames() { return frames; }, get playing() { return playing; }, get state() { return {S: S, Q: Q, phi: phi}; },
    compute: compute, lisaSn: lisaSn, wdRadius: wdRadius, rocheFrac: rocheFrac
  };
})();
