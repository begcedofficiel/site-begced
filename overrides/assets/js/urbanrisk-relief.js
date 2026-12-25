/*
 * UrbanRisk Kinshasa – relief, pentes et bassins versants (décembre 2026)
 * BEGCED – « De la donnée à l'action »
 *
 * Source : Terrain Tiles (AWS Open Data / Mapzen), relief SRTM ≈ 30 m, USGS.
 * Tout est calculé dans le navigateur : pente, comblement des cuvettes, sens
 * d'écoulement (D8), surface drainée, hauteur au-dessus du cours d'eau (HAND).
 * Le même fichier sert de page, de « worker » et de module de test (Node).
 *
 * Les seuils sont des hypothèses BEGCED, à calibrer avec le terrain.
 */
(function (racine) {
  "use strict";
  var Z = 12, X0 = 2220, Y0 = 2096, NX = 5, NY = 5, T = 256, W = NX * T, H = NY * T;
  var SEUILS = {
    penteMoy: 6, penteForte: 10, penteTresForte: 16, // degrés
    piedPas: 4,                 // cellules (≈ 150 m) suivies vers l'aval sous un versant raide
    ruisseauKm2: 0.4,           // surface drainée à partir de laquelle on trace un cours d'eau
    hautEau: [2, 5, 9],         // m au-dessus du cours d'eau (rivière : 3, 6, 9)
    penteMaxEau: 5
  };

  function latDeY(py) { var n = Math.PI * (1 - 2 * (py / T + Y0) / Math.pow(2, Z)); return Math.atan(Math.sinh(n)) * 180 / Math.PI; }
  function lonDeX(px) { return (px / T + X0) / Math.pow(2, Z) * 360 - 180; }
  function versPixel(lat, lon) {
    var n = Math.pow(2, Z), r = lat * Math.PI / 180;
    return { x: ((lon + 180) / 360 * n - X0) * T, y: ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n - Y0) * T };
  }
  var MAILLE = 40075016.686 / Math.pow(2, Z) / T * Math.cos(-4.43 * Math.PI / 180); // ≈ 38 m

  // Étendues d'eau (fleuve, Pool Malebo) : SRTM y est parfaitement plat
  function masqueEau(z, w, h, maille) {
    var plat = new Uint8Array(w * h), eau = new Uint8Array(w * h), vu = new Uint8Array(w * h), pile = new Int32Array(w * h);
    for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) {
      var i = y * w + x, a = z[i], b = a;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var v = z[i + dy * w + dx]; if (v < a) a = v; if (v > b) b = v; }
      if (b - a < 0.3) plat[i] = 1;
    }
    var mini = 1.5e6 / (maille * maille); // au moins 1,5 km²
    for (var s = 0; s < w * h; s++) {
      if (!plat[s] || vu[s]) continue;
      var n = 0, t = 0; pile[n++] = s; vu[s] = 1;
      while (t < n) { var c = pile[t++]; [c - 1, c + 1, c - w, c + w].forEach(function (k) { if (k >= 0 && k < w * h && plat[k] && !vu[k]) { vu[k] = 1; pile[n++] = k; } }); }
      if (n >= mini) for (var q = 0; q < n; q++) eau[pile[q]] = 1;
    }
    return eau;
  }

  function pentes(z, w, h, maille) {
    var p = new Float32Array(w * h);
    for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) {
      var i = y * w + x, a = z[i - w - 1], b = z[i - w], c = z[i - w + 1], d = z[i - 1], f = z[i + 1], g = z[i + w - 1], k = z[i + w], l = z[i + w + 1];
      var gx = ((c + 2 * f + l) - (a + 2 * d + g)) / (8 * maille), gy = ((g + 2 * k + l) - (a + 2 * b + c)) / (8 * maille);
      p[i] = Math.atan(Math.sqrt(gx * gx + gy * gy)) * 180 / Math.PI;
    }
    return p;
  }

  // Comblement « priority-flood » (Barnes et al., 2014) puis directions D8
  function ecoulement(z, w, h) {
    var N = w * h, f = new Float64Array(N), aval = new Int32Array(N).fill(-1), vu = new Uint8Array(N), ordre = new Int32Array(N), no = 0;
    var tas = new Int32Array(N), nt = 0;
    function monte(i) { var v = tas[i], k = f[v]; while (i > 0) { var p = (i - 1) >> 1; if (f[tas[p]] <= k) break; tas[i] = tas[p]; i = p; } tas[i] = v; }
    function ajoute(v) { tas[nt] = v; monte(nt++); }
    function retire() {
      var r = tas[0], v = tas[--nt], k = f[v], i = 0;
      for (;;) { var c = 2 * i + 1; if (c >= nt) break; if (c + 1 < nt && f[tas[c + 1]] < f[tas[c]]) c++; if (f[tas[c]] >= k) break; tas[i] = tas[c]; i = c; }
      tas[i] = v; return r;
    }
    for (var x = 0; x < w; x++) for (var y = 0; y < h; y++) if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { var b = y * w + x; f[b] = z[b]; vu[b] = 1; ajoute(b); }
    var DX = [-1, 0, 1, -1, 1, -1, 0, 1], DY = [-1, -1, -1, 0, 0, 1, 1, 1], L = [Math.SQRT2, 1, Math.SQRT2, 1, 1, Math.SQRT2, 1, Math.SQRT2];
    while (nt) {
      var c0 = retire(); ordre[no++] = c0; var cx = c0 % w, cy = (c0 / w) | 0;
      // aval le plus raide parmi les cellules déjà traitées (plus basses)
      var best = -1, bp = 0;
      for (var d = 0; d < 8; d++) {
        var nx = cx + DX[d], ny = cy + DY[d]; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        var n = ny * w + nx;
        if (!vu[n]) { vu[n] = 1; f[n] = Math.max(z[n], f[c0] + 1e-4); aval[n] = c0; ajoute(n); }
        else if (f[n] < f[c0]) { var p = (f[c0] - f[n]) / L[d]; if (p > bp) { bp = p; best = n; } }
      }
      if (best >= 0 && !(cx === 0 || cy === 0 || cx === w - 1 || cy === h - 1)) aval[c0] = best;
    }
    return { aval: aval, ordre: ordre };
  }

  function calculer(z, w, h, maille) {
    var N = w * h, eau = masqueEau(z, w, h, maille), pente = pentes(z, w, h, maille), e = ecoulement(z, w, h), aval = e.aval, ordre = e.ordre;
    var cell = maille * maille / 1e6, acc = new Float32Array(N).fill(cell), i, k;
    for (k = N - 1; k >= 0; k--) { i = ordre[k]; if (aval[i] >= 0) acc[aval[i]] += acc[i]; }
    var hand = new Float32Array(N), ref = new Float32Array(N), refAcc = new Float32Array(N);
    for (k = 0; k < N; k++) {
      i = ordre[k];
      if (eau[i] || acc[i] >= SEUILS.ruisseauKm2 || aval[i] < 0) { ref[i] = z[i]; refAcc[i] = acc[i]; }
      else { ref[i] = ref[aval[i]]; refAcc[i] = refAcc[aval[i]]; }
      hand[i] = Math.max(0, z[i] - ref[i]);
    }
    // Versants : 1 à surveiller, 2 exposé, 3 très exposé ; pied et bord de pente compris
    var versant = new Uint8Array(N), pied = new Uint8Array(N);
    for (i = 0; i < N; i++) { var p = pente[i]; versant[i] = eau[i] ? 0 : p >= SEUILS.penteTresForte ? 3 : p >= SEUILS.penteForte ? 2 : p >= SEUILS.penteMoy ? 1 : 0; }
    for (i = 0; i < N; i++) {
      if (versant[i] < 2) continue;
      var s = aval[i]; for (k = 0; k < SEUILS.piedPas && s >= 0; k++, s = aval[s]) if (pente[s] < SEUILS.penteForte && !eau[s]) pied[s] = Math.max(pied[s], versant[i]);
      var x = i % w, y = (i / w) | 0; if (x < 1 || y < 1 || x > w - 2 || y > h - 2) continue;
      [i - 1, i + 1, i - w, i + w].forEach(function (v) { if (pente[v] < SEUILS.penteForte && !eau[v]) pied[v] = Math.max(pied[v], 2); });
    }
    for (i = 0; i < N; i++) if (pied[i] > versant[i]) versant[i] = 2;
    // Fonds inondables
    var fond = new Uint8Array(N), grand;
    for (i = 0; i < N; i++) {
      if (eau[i] || pente[i] > SEUILS.penteMaxEau) continue;
      // Une vraie rivière (5 km² drainés et plus) déborde fort ; ailleurs, en plaine, c'est surtout de l'eau qui stagne
      grand = refAcc[i] >= 5;
      fond[i] = grand ? (hand[i] <= 3 ? 3 : hand[i] <= 6 ? 2 : hand[i] <= SEUILS.hautEau[2] ? 1 : 0)
                      : (hand[i] <= SEUILS.hautEau[0] ? 2 : hand[i] <= SEUILS.hautEau[1] ? 1 : 0);
    }
    return { w: w, h: h, maille: maille, z: z, eau: eau, pente: pente, acc: acc, hand: hand, aval: aval, versant: versant, pied: pied, fond: fond };
  }

  // Bassin versant en amont d'une cellule (parcours amont)
  function bassin(r, i) {
    var w = r.w, N = w * r.h, m = new Uint8Array(N), pile = [i]; m[i] = 1; var n = 0, bord = false;
    while (pile.length) {
      var c = pile.pop(); n++; var x = c % w, y = (c / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === r.h - 1) { bord = true; continue; }
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var v = c + dy * w + dx; if (!m[v] && r.aval[v] === c) { m[v] = 1; pile.push(v); } }
    }
    return { masque: m, km2: n * r.maille * r.maille / 1e6, tronque: bord };
  }

  // Part du terrain exposée autour d'un point (rayon en mètres)
  function autour(r, lat, lon, rayon) {
    var c = versPixel(lat, lon), k = Math.ceil(rayon / r.maille), n = 0, v2 = 0, v3 = 0, f2 = 0, f3 = 0, pmax = 0;
    for (var dy = -k; dy <= k; dy++) for (var dx = -k; dx <= k; dx++) {
      if (dx * dx + dy * dy > k * k) continue;
      var x = Math.floor(c.x) + dx, y = Math.floor(c.y) + dy; if (x < 0 || y < 0 || x >= r.w || y >= r.h) continue;
      var i = y * r.w + x; if (r.eau[i]) continue; n++;
      if (r.versant[i] >= 2) v2++; if (r.versant[i] === 3) v3++; if (r.fond[i] >= 2) f2++; if (r.fond[i] === 3) f3++;
      if (r.pente[i] > pmax) pmax = r.pente[i];
    }
    return n ? { versant: v2 / n, versantFort: v3 / n, fond: f2 / n, fondFort: f3 / n, penteMax: pmax } : null;
  }

  var api = { Z: Z, X0: X0, Y0: Y0, NX: NX, NY: NY, W: W, H: H, MAILLE: MAILLE, SEUILS: SEUILS, latDeY: latDeY, lonDeX: lonDeX, versPixel: versPixel, calculer: calculer, bassin: bassin, autour: autour };

  api.charger = function (progres) {
    var toile = document.createElement("canvas"); toile.width = W; toile.height = H;
    var g = toile.getContext("2d", { willReadFrequently: true }), faits = 0, taches = [];
    for (var ty = 0; ty < NY; ty++) for (var tx = 0; tx < NX; tx++) (function (tx, ty) {
      taches.push(new Promise(function (ok, ko) {
        var im = new Image(); im.crossOrigin = "anonymous";
        im.onload = function () { g.drawImage(im, tx * T, ty * T); if (progres) progres(++faits / (NX * NY)); ok(); };
        im.onerror = function () { ko(new Error("relief")); };
        im.src = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/" + Z + "/" + (X0 + tx) + "/" + (Y0 + ty) + ".png";
      }));
    })(tx, ty);
    return Promise.all(taches).then(function () {
      var d = g.getImageData(0, 0, W, H).data, z = new Float32Array(W * H);
      for (var i = 0; i < z.length; i++) z[i] = d[4 * i] * 256 + d[4 * i + 1] + d[4 * i + 2] / 256 - 32768;
      return new Promise(function (ok) {
        try {
          var w = new Worker("assets/js/urbanrisk-relief.js");
          w.onmessage = function (e) { ok(e.data); w.terminate(); };
          w.onerror = function () { ok(calculer(z, W, H, MAILLE)); };
          w.postMessage({ z: z, w: W, h: H, maille: MAILLE });
        } catch (x) { ok(calculer(z, W, H, MAILLE)); }
      });
    });
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else if (typeof document === "undefined" && racine.postMessage) racine.onmessage = function (e) { racine.postMessage(calculer(e.data.z, e.data.w, e.data.h, e.data.maille)); };
  else racine.UrbanRiskRelief = api;
})(typeof self !== "undefined" ? self : this);
