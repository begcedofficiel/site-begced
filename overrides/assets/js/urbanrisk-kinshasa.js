/* UrbanRisk Kinshasa – carte (décembre 2026). BEGCED. Relief : urbanrisk-relief.js ; vigilance : urbanrisk-alerte.js */
(function () {
  "use strict";
  var R = window.UrbanRiskRelief, $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  function toast(t) { var e = $("#toast"); e.textContent = t; e.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(function () { e.hidden = true; }, 4500); }
  // Centres de quartiers et de communes : géocodage Esri, 25/12/2026
  var LIEUX = [["Matadi-Kibala", -4.4447, 15.2444], ["Binza Météo", -4.36, 15.2391], ["Binza Ozone", -4.3423, 15.2392], ["Djelo Binza", -4.3899, 15.2604], ["Mbudi", -4.3597, 15.1949],
    ["Selembao", -4.4021, 15.2811], ["Kimwenza", -4.4581, 15.2878], ["Makala", -4.3832, 15.3054], ["Bumbu", -4.3702, 15.2973], ["Lemba", -4.3971, 15.3163], ["Kisenso", -4.4179, 15.3411],
    ["Matete", -4.3895, 15.3469], ["Ngaba", -4.3756, 15.3219], ["Limete", -4.3597, 15.3411], ["Kalamu", -4.3482, 15.3167], ["Kasa-Vubu", -4.3371, 15.3101], ["Bandalungwa", -4.3423, 15.2789],
    ["Kintambo", -4.33, 15.2663], ["Gombe", -4.3043, 15.3072], ["Barumbu", -4.32, 15.321], ["N'djili", -4.4083, 15.3661], ["Masina", -4.3836, 15.3914], ["Kimbanseke", -4.4403, 15.4134], ["Mikondo", -4.4196, 15.4555]];
  var NOMS = ["Peu exposé d'après le relief", "À surveiller", "Exposé", "Très exposé"];

  var map = L.map("map", { zoomControl: false, minZoom: 10, maxZoom: 19 }).setView([-4.39, 15.31], 12);
  window.urMap = map;
  var coins = L.latLngBounds([R.latDeY(R.H), R.lonDeX(0)], [R.latDeY(0), R.lonDeX(R.W)]);
  map.setMaxBounds(coins.pad(0.2));
  L.control.zoom({ position: "bottomright" }).addTo(map); L.control.scale({ imperial: false, position: "bottomright" }).addTo(map);
  var attrRelief = "Relief SRTM (USGS) · Terrain Tiles";
  var sat = L.layerGroup([
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxNativeZoom: 19, maxZoom: 19, attribution: "Imagerie © Esri, Vantor · " + attrRelief })]);
  var noms = L.layerGroup(["World_Transportation", "World_Boundaries_and_Places"].map(function (n) {
    return L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/" + n + "/MapServer/tile/{z}/{y}/{x}", { maxNativeZoom: 19, maxZoom: 19, pane: "shadowPane" }); }));
  var osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap · " + attrRelief });
  sat.addTo(map); noms.addTo(map);
  document.querySelectorAll("input[name=base]").forEach(function (b) { b.addEventListener("change", function () {
    if (b.value === "osm") { map.removeLayer(sat); map.removeLayer(noms); osm.addTo(map); } else { map.removeLayer(osm); sat.addTo(map); noms.addTo(map); } }); });
  if (window.innerWidth <= 760) $("#layers").open = false;

  var r = null, couches = {}, vig = null, marque = null, bassinVu = null, dernier = null;
  function image(couleur) {
    var c = document.createElement("canvas"); c.width = r.w; c.height = r.h; var g = c.getContext("2d"), d = g.createImageData(r.w, r.h);
    for (var i = 0; i < r.w * r.h; i++) { var k = couleur(i); if (k) { d.data[4 * i] = k[0]; d.data[4 * i + 1] = k[1]; d.data[4 * i + 2] = k[2]; d.data[4 * i + 3] = k[3]; } }
    g.putImageData(d, 0, 0); return L.imageOverlay(c.toDataURL(), coins, { className: "relief", interactive: false });
  }
  function dessiner() {
    var V = [null, [247, 178, 103, 95], [224, 69, 43, 120], [122, 12, 12, 210]], F = [null, null, [63, 134, 232, 125], [11, 63, 168, 165]];
    couches.fond = image(function (i) { return F[r.fond[i]]; });
    couches.versant = image(function (i) { return V[r.versant[i]]; });
    couches.ruisseau = image(function (i) { return !r.eau[i] && r.acc[i] >= R.SEUILS.ruisseauKm2 ? (r.acc[i] >= 5 ? [0, 229, 255, 255] : [120, 220, 255, 200]) : null; });
    couches.pente = image(function (i) { if (r.eau[i]) return null; var t = Math.min(1, r.pente[i] / 25); return [255, Math.round(245 * (1 - t)), Math.round(200 * (1 - t) * (1 - t)), 215]; });
    Object.keys(couches).forEach(function (k) {
      var b = $("#o-" + k), f = function () { b.checked ? couches[k].addTo(map) : map.removeLayer(couches[k]); }; b.addEventListener("change", f); f(); });
  }
  function pc(x) { var v = Math.round(x * 100); return (v < 1 && x > 0 ? "< 1" : v) + " %"; }
  function tableau() {
    var l = LIEUX.map(function (q) { return { n: q[0], lat: q[1], lon: q[2], a: R.autour(r, q[1], q[2], 1000) }; }).filter(function (q) { return q.a; });
    l.sort(function (a, b) { return b.a.versant - a.a.versant || b.a.fond - a.a.fond; }); // les éboulements tuent la nuit, sans prévenir : ils passent en premier
    window.UrbanRiskKinshasa.quartiers = l;
    $("#quartiers").innerHTML = "<table class='ur-tab'><thead><tr><th>Quartier</th><th>Versants et ravines</th><th>Fonds inondables</th><th>Pente la plus forte</th></tr></thead><tbody>" +
      l.map(function (q, i) { return "<tr><td><button type='button' class='lieu' data-i='" + i + "'>" + esc(q.n) + "</button></td><td>" + pc(q.a.versant) + "</td><td>" + pc(q.a.fond) + "</td><td>" + Math.round(q.a.penteMax) + "°</td></tr>"; }).join("") + "</tbody></table>";
    $("#quartiers").addEventListener("click", function (e) { var b = e.target.closest(".lieu"); if (!b) return; var q = l[+b.dataset.i]; map.setView([q.lat, q.lon], 14); $(".mapbox").scrollIntoView({ block: "start" }); });
  }

  function fermer() { $("#card").hidden = true; [marque, bassinVu].forEach(function (c) { if (c) map.removeLayer(c); }); marque = bassinVu = dernier = null; }
  $("#card-x").addEventListener("click", fermer);
  function fiche(lat, lon, nom) {
    if (!r) { toast("Le relief est encore en cours de lecture."); return; }
    var c = R.versPixel(lat, lon), x = Math.floor(c.x), y = Math.floor(c.y);
    if (x < 1 || y < 1 || x >= r.w - 1 || y >= r.h - 1) { toast("Ce lieu est hors de la carte."); return; }
    fermer(); dernier = [lat, lon, nom];
    var i = y * r.w + x, v = 0, f = 0, p = 0; // le point et ses voisins (≈ 60 m) : la position d'un téléphone est imprécise
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var k = i + dy * r.w + dx; v = Math.max(v, r.versant[k]); f = Math.max(f, r.fond[k]); p = Math.max(p, r.pente[k]); }
    var n = Math.max(v, f), niv = vig ? vig.niveau : 1;
    marque = L.marker([lat, lon], { keyboard: false }).addTo(map);
    // bassin versant : on part du point le plus drainé dans un rayon de 2 cellules
    var m = i; for (dy = -2; dy <= 2; dy++) for (dx = -2; dx <= 2; dx++) { k = i + dy * r.w + dx; if (k >= 0 && k < r.acc.length && !r.eau[k] && r.acc[k] > r.acc[m]) m = k; }
    var b = r.eau[i] ? null : R.bassin(r, m);
    if (b && b.km2 >= 0.02) { bassinVu = image(function (j) { return b.masque[j] ? [255, 212, 59, 70] : null; }).addTo(map); }
    var conseil = r.eau[i] ? "Vous avez touché le fleuve ou un plan d'eau." :
      n >= 2 ? (niv >= 2 ? "<b>En ce moment : ne dormez pas ici si une pluie forte menace et que vous pouvez aller ailleurs.</b> " : "Préparez dès maintenant un endroit où aller. ") +
        (v >= 2 ? "Surveillez les fissures, les murs qui penchent et le bord des ravines. " : "") + (f >= 2 ? "L'eau peut monter vite, même la nuit." : "")
      : "Le relief n'indique pas de danger majeur ici, mais un caniveau bouché ou une ravine récente peuvent changer cela.";
    $("#card-body").innerHTML = "<h2>" + esc(nom || "Lieu sélectionné") + "</h2><p class='sub'>GPS " + lat.toFixed(5) + ", " + lon.toFixed(5) + "</p>" +
      (r.eau[i] ? "" : "<div class='verdict n" + n + "'>" + NOMS[n] + "</div>") + "<p>" + conseil + "</p>" +
      (r.eau[i] ? "" : "<dl><dt>Éboulement, ravine</dt><dd>" + NOMS[v].replace(" d'après le relief", "") + (r.pied[i] ? " (bord ou pied de pente)" : "") + "</dd><dt>Inondation</dt><dd>" + NOMS[f].replace(" d'après le relief", "") +
      "</dd><dt>Pente</dt><dd>" + p.toFixed(0) + "°</dd><dt>Altitude</dt><dd>≈ " + Math.round(r.z[i]) + " m</dd><dt>Au-dessus du cours d'eau</dt><dd>≈ " + r.hand[i].toFixed(0) + " m</dd>" +
      (b ? "<dt>Terrain qui s'écoule vers ici</dt><dd>" + (b.tronque ? "plus de " : "≈ ") + b.km2.toLocaleString("fr-FR", { maximumFractionDigits: b.km2 < 10 ? 1 : 0 }) + " km² (en jaune)</dd>" : "") + "</dl>") +
      "<p class='note'>Calculé sur un relief à 30 m, non vérifié sur le terrain. Une zone sans couleur n'est pas garantie sans danger.</p>";
    $("#card").hidden = false; $("#card").scrollTop = 0;
  }
  map.on("click", function (e) { if (window.UrbanRiskSignalements && window.UrbanRiskSignalements.choixEnCours()) return; $("#results").hidden = true; fiche(e.latlng.lat, e.latlng.lng); });
  window.addEventListener("urbanrisk:vigilance", function (e) { vig = e.detail; if (dernier) fiche.apply(null, dernier); });
  vig = window.UrbanRiskVigilance ? window.UrbanRiskVigilance.dernier || window.UrbanRiskVigilance.analyser(null) : null; // niveau de base tant que la prévision charge

  $("#f-search").addEventListener("submit", function (e) {
    e.preventDefault(); var q = $("#q").value.trim(), box = $("#results"); if (!q) return;
    var aller = function (lat, lon, n) { box.hidden = true; map.setView([lat, lon], 16); fiche(lat, lon, n); };
    var g = q.match(/^\s*(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)\s*$/);
    if (g) { var a = +g[1].replace(",", "."), b = +g[2].replace(",", "."); return aller(Math.min(a, b), Math.max(a, b), "Point GPS"); }
    var plat = function (s) { return s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, ""); };
    var loc = LIEUX.filter(function (l) { return plat(l[0]).indexOf(plat(q)) >= 0; }).map(function (l) { return { n: l[0], s: "Quartier ou commune", lat: l[1], lon: l[2] }; });
    box.hidden = false; box.innerHTML = "<p>Recherche…</p>";
    var montrer = function (l) {
      if (!l.length) { box.innerHTML = "<p>Lieu introuvable. Essayez un nom voisin ou touchez la carte.</p>"; return; }
      box.innerHTML = ""; l.slice(0, 8).forEach(function (o) { var t = document.createElement("button"); t.type = "button"; t.innerHTML = "<b>" + esc(o.n) + "</b><small>" + esc(o.s) + "</small>"; t.addEventListener("click", function () { aller(o.lat, o.lon, o.n); }); box.appendChild(t); });
    };
    fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&countrycodes=cd&bounded=1&viewbox=15.12,-4.22,15.55,-4.65&accept-language=fr&q=" + encodeURIComponent(q))
      .then(function (x) { if (!x.ok) throw 0; return x.json(); })
      .then(function (l) { montrer(loc.concat(l.map(function (o) { var p = o.display_name.split(", "); return { n: p[0], s: p.slice(1, 4).join(", "), lat: +o.lat, lon: +o.lon }; }))); })
      .catch(function () { montrer(loc); });
  });
  document.addEventListener("click", function (e) { if (!e.target.closest(".search")) $("#results").hidden = true; });
  $("#b-locate").addEventListener("click", function () {
    if (!navigator.geolocation) { toast("Votre appareil ne donne pas sa position."); return; }
    toast("Recherche de votre position…");
    navigator.geolocation.getCurrentPosition(function (p) { var a = p.coords.latitude, o = p.coords.longitude; if (!coins.contains([a, o])) { toast("Vous êtes hors de la carte de Kinshasa."); return; } map.setView([a, o], 17); fiche(a, o, "Ma position"); },
      function () { toast("Position refusée ou introuvable."); }, { enableHighAccuracy: true, timeout: 15000 });
  });

  window.UrbanRiskKinshasa = { fiche: fiche };
  R.charger(function (t) { $("#etat").textContent = t < 1 ? "Lecture du relief… " + Math.round(t * 100) + " %" : "Calcul des pentes et des bassins…"; })
    .then(function (x) { r = x; window.UrbanRiskKinshasa.relief = r; dessiner(); tableau(); $("#etat").hidden = true; })
    .catch(function () { $("#etat").textContent = "Le relief n'a pas pu être lu. Vérifiez la connexion, puis rechargez la page."; $("#quartiers").innerHTML = "<p>Tableau indisponible sans le relief.</p>"; });
})();
