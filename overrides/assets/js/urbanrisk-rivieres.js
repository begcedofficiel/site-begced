/*
 * UrbanRisk Kinshasa – débit des rivières (BEGCED, décembre 2026)
 * Source : GloFAS (Copernicus), via Open-Meteo Flood API. Maille de 5 km : débit simulé, pas mesuré.
 * Repères = crues annuelles simulées de 2001 à 2026 au même point : médiane, puis dépassée 1 an sur 20.
 * À titre d'information : n'entre pas dans le niveau de vigilance (non calibré).
 */
(function () {
  "use strict";
  var RIV = [
    { nom: "N'djili (plaine aval)", lat: -4.375, lon: 15.325, haute: 20, rare: 38 },
    { nom: "Fleuve Congo", lat: -4.325, lon: 15.325, haute: 46700, rare: 56100 }
  ];
  function etat(q, r) {
    if (q >= r.rare) return ["n3", "Très haut : dépassé environ 1 an sur 20"];
    if (q >= r.haute) return ["n2", "Haut : niveau d'une crue annuelle"];
    if (q >= 0.7 * r.haute) return ["n1", "Assez haut, sous la crue annuelle"];
    return ["v0", "Sous la crue annuelle habituelle"];
  }
  function resume(j, r, auj) {
    var d = j.daily, i = d.time.indexOf(auj);
    if (i < 0 || d.river_discharge[i] == null) return null;
    var k = i;
    for (var n = i; n < Math.min(d.time.length, i + 10); n++) if (d.river_discharge[n] > d.river_discharge[k]) k = n;
    return { auj: d.river_discharge[i], pic: d.river_discharge[k], jourPic: d.time[k], etat: etat(d.river_discharge[i], r) };
  }
  if (typeof module !== "undefined" && module.exports) { module.exports = { resume: resume, etat: etat, RIV: RIV }; return; }
  var el = document.getElementById("ur-rivieres");
  if (!el) return;
  function nb(x) { return (x >= 1000 ? Math.round(x / 100) * 100 : Math.round(x)).toLocaleString("fr-FR") + " m³/s"; }
  fetch("https://flood-api.open-meteo.com/v1/flood?latitude=" + RIV.map(function (r) { return r.lat; }) +
        "&longitude=" + RIV.map(function (r) { return r.lon; }) + "&daily=river_discharge&past_days=1&forecast_days=12")
    .then(function (r) { if (!r.ok) throw 0; return r.json(); })
    .then(function (l) {
      var auj = new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
      var lignes = RIV.map(function (r, i) {
        var s = resume(l[i], r, auj);
        if (!s) return "<tr><td>" + r.nom + "</td><td colspan='3'>Donnée indisponible</td></tr>";
        var j = new Date(s.jourPic + "T12:00:00Z").toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
        return "<tr><td>" + r.nom + "</td><td>" + nb(s.auj) + "</td><td><span class='pill " + s.etat[0] + "'>" + s.etat[1] + "</span></td><td>" + nb(s.pic) + " (" + j + ")</td></tr>";
      }).join("");
      el.innerHTML = "<table class='ur-tab'><thead><tr><th>Rivière</th><th>Aujourd'hui</th><th>Situation</th><th>Maximum prévu, 10 jours</th></tr></thead><tbody>" + lignes +
        "</tbody></table><p class='note'>Débit simulé par GloFAS (Copernicus), via <a href=\"https://open-meteo.com/\">Open-Meteo</a> : ce n'est pas une mesure sur place. Les petites rivières de la ville (Funa, Lukunga, Kalamu, Lubudi…) montent très vite et ne sont pas suivies ici. Un débit bas ne veut pas dire « sans danger ».</p>";
    })
    .catch(function () { el.innerHTML = "<p class='note'>Débits indisponibles pour le moment.</p>"; });
})();
