/* Fantasy B1G -- static site. Reads data/index.json + per-season files. */
(function () {
  "use strict";

  // the ?v= this copy of the code was loaded with (see stamp_assets in tools/build.py)
  var CODE_V = ((document.currentScript && /[?&]v=([0-9a-f]+)/.exec(document.currentScript.src)) || [])[1];
  // data published with newer code than this cached copy: reload once to get it
  function staleCode(idx) {
    if (!idx.assets || !CODE_V || idx.assets === CODE_V) return false;
    try {
      if (sessionStorage.getItem("reloadedFor") === idx.assets) return false;  // never loop
      sessionStorage.setItem("reloadedFor", idx.assets);
    } catch (e) { return false; }
    location.reload();
    return true;
  }

  var STATS = ["pts", "reb", "ast", "stl", "blk"];
  var LABEL = { t: "Total", pts: "PTS", reb: "REB", ast: "AST", stl: "STL", blk: "BLK" };
  var IDX = null;
  var cache = {};
  var app = document.getElementById("app");
  var resizeHandlers = [];

  // ------------------------------------------------------------ utilities
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmt(n) { return n == null ? "" : Number(n).toLocaleString("en-US"); }
  function fmt1(n) { return n == null ? "" : Number(n).toFixed(2); }
  function sum(a) { var t = 0; for (var i = 0; i < a.length; i++) t += a[i] || 0; return t; }
  function add(a, b) { return a.map(function (x, i) { return x + (b[i] || 0); }); }
  function ord(n) { return n + (["th", "st", "nd", "rd"][(n % 100 - 20) % 10] || ["th", "st", "nd", "rd"][n % 100] || "th"); }
  function mcolor(m) { return "var(--m-" + m + ")"; }
  function sw(m) { return '<span class="sw" style="background:' + mcolor(m) + '"></span>'; }
  function mgr(m) { return m ? '<a class="mgr" href="#/manager/' + esc(m) + '">' + sw(m) + "<span>" + esc(m) + "</span></a>" : ""; }
  function seasonLabel(y) { return (y - 1) + "-" + String(y).slice(2); }

  function normName(name) {
    var s = String(name).normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/-/g, " ");
    s = s.replace(/[^a-z0-9 ]/g, "").replace(/\b(jr|sr|ii|iii|iv)\b/g, "");
    return s.replace(/\s+/g, " ").trim();
  }
  // mmYear: a March Madness pick from that year (some share a name with someone else)
  function pkey(name, mmYear) {
    var k = normName(name);
    k = (IDX.aliases && IDX.aliases[k]) || k;
    return (mmYear && IDX.distinct && IDX.distinct["mm:" + mmYear + ":" + k]) || k;
  }
  // assets/logos/<slug>.png (Big Ten schools); a missing logo just hides itself
  function logo(school, size) {
    if (!school) return "";
    var slug = school.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return '<img class="tlogo" src="assets/logos/' + slug + '.png" alt="" width="' + (size || 16) + '" height="' + (size || 16) +
      '" loading="lazy" onerror="this.remove()">';
  }
  function slink(school) {
    return school ? '<a class="school-link" href="#/team/' + encodeURIComponent(school) + '">' + logo(school) + esc(school) + "</a>" : "";
  }
  function plink(name, mmYear) {
    if (!name) return '<span class="muted">--</span>';
    return '<a href="#/player/' + encodeURIComponent(pkey(name, mmYear)) + '">' + esc(name) + "</a>";
  }

  function getJSON(path) {
    if (!cache[path]) {
      var bust = IDX ? IDX.built : String(Date.now());
      cache[path] = fetch(path + "?v=" + encodeURIComponent(bust), { cache: "no-cache" }).then(function (r) {
        if (!r.ok) throw new Error(path + " " + r.status);
        return r.json();
      });
    }
    return cache[path];
  }
  function seasonFile(y) {
    var path = LIVE.demo && IDX && y === IDX.seasons[IDX.seasons.length - 1].year ? "data/demo/season.json" : "data/seasons/" + y + ".json";
    return getJSON(path).then(markSubs);
  }
  // When the bench player's stats count, he's the "sub" and the starter who
  // didn't play shows "bn" (benched for that game) -- for every season.
  function markSubs(season) {
    season.managers.forEach(function (m) {
      var t = season.teams[m];
      if (!t) return;
      t.games.forEach(function (g) {
        var subs = g.filter(function (r) { return r.b && r.s; });
        if (!subs.length) return;
        subs.forEach(function (r) { r.sub = 1; });
        var out = g.filter(function (r) { return r.p && !r.b && !r.s && !r.rep && r.st !== "pending" && !r.out; });
        out.slice(0, subs.length).forEach(function (r) { r.rep = 1; });
      });
    });
    return season;
  }
  function badge(r) {
    if (r.sub) return ' <span class="badge sub" title="Bench player counted for a starter who didn&rsquo;t play">sub</span>';
    if (r.rep) return ' <span class="badge bn" title="Didn&rsquo;t play; bench player subbed in">bn</span>';
    if (r.b) return ' <span class="badge bn" title="Bench">bn</span>';
    return "";
  }
  function mmFile(y) { return getJSON("data/mm/" + y + ".json"); }

  function card(title, body, right) {
    return '<section class="card">' + (title ? '<div class="card-head"><h2>' + title + "</h2>" + (right || "") + "</div>" : "") + body + "</section>";
  }
  function table(head, rows, cls) {
    return '<div class="tbl-wrap"><table class="' + (cls || "") + '"><thead><tr>' + head + "</tr></thead><tbody>" + rows.join("") + "</tbody></table></div>";
  }
  function th(label, n) { return '<th class="' + (n ? "n" : "") + '">' + label + "</th>"; }
  function statHeads() { return STATS.map(function (k) { return th(LABEL[k], 1); }).join(""); }
  function statCells(s) { return (s || [0, 0, 0, 0, 0]).map(function (v) { return '<td class="n">' + fmt(v) + "</td>"; }).join(""); }
  function seg(id, opts, on) {
    return '<div class="seg" data-seg="' + id + '">' + opts.map(function (o) {
      return '<button type="button" data-v="' + esc(o[0]) + '" class="' + (String(o[0]) === String(on) ? "on" : "") + '">' + esc(o[1]) + "</button>";
    }).join("") + "</div>";
  }
  function onSeg(root, id, fn) {
    var el = root.querySelector('[data-seg="' + id + '"]');
    if (!el) return;
    el.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      el.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); });
      fn(b.getAttribute("data-v"));
    });
  }
  function yearList(years, on, base) {
    return '<div class="year-list">' + years.map(function (y) {
      return '<a href="#/' + base + "/" + y + '" class="' + (y === on ? "on" : "") + '">' + esc(base === "mm" ? y : seasonLabel(y)) + "</a>";
    }).join("") + "</div>";
  }

  // ------------------------------------------------------------ season math
  function rowTotal(r) { return r && r.s ? sum(r.s) : 0; }
  function teamSlotTotals(team) {
    return team.games.map(function (g) {
      var s = [0, 0, 0, 0, 0], any = false;
      g.forEach(function (r) { if (r.s) { s = add(s, r.s); any = true; } });
      return { s: s, t: sum(s), any: any };
    });
  }
  function currentGame(season) {
    var n = 0;
    season.managers.forEach(function (m) {
      var t = season.teams[m];
      if (!t) return;
      t.games.forEach(function (g, i) {
        if (g.some(function (r) { return r.s || r.st === "dnp" || r.x || r.lv === "in" || r.lv === "post"; })) n = Math.max(n, i + 1);
      });
    });
    return n;
  }
  function playerLines(team) {
    var map = {}, order = [];
    team.games.forEach(function (g) {
      g.forEach(function (r) {
        if (!r.p) return;
        if (!map[r.p]) { map[r.p] = { p: r.p, gp: 0, s: [0, 0, 0, 0, 0], rows: 0 }; order.push(r.p); }
        var l = map[r.p];
        l.rows++;
        if (r.s) { l.gp++; l.s = add(l.s, r.s); }
      });
    });
    return order.map(function (p) { var l = map[p]; l.t = sum(l.s); l.avg = l.gp ? l.t / l.gp : 0; return l; });
  }

  // ------------------------------------------------------------ line chart
  // series: [{name, color, values: [number|null per x]}]; xs: labels
  function lineChart(el, opt) {
    function draw() {
      var W = Math.max(280, el.clientWidth || 600), H = opt.height || 280;
      var padL = 44, padR = opt.endLabels === false ? 12 : 88, padT = 12, padB = 30;
      var iw = W - padL - padR, ih = H - padT - padB;
      var all = [];
      opt.series.forEach(function (s) { s.values.forEach(function (v) { if (v != null) all.push(v); }); });
      if (!all.length) { el.innerHTML = '<div class="empty">No games yet.</div>'; return; }
      var lo = opt.zero ? 0 : Math.min.apply(null, all), hi = Math.max.apply(null, all);
      var step = niceStep((hi - lo) / 4 || 1);
      lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
      if (hi === lo) hi = lo + step;
      var n = opt.xs.length;
      var x = function (i) { return padL + (n === 1 ? iw / 2 : (i * iw) / (n - 1)); };
      var y = function (v) { return padT + ih - ((v - lo) / (hi - lo)) * ih; };
      var svg = '<svg viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(opt.title || "chart") + '">';
      for (var v = lo; v <= hi + 1e-9; v += step) {
        svg += '<line class="grid-line" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>';
        svg += '<text class="tick" x="' + (padL - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + compact(v) + "</text>";
      }
      svg += '<line class="axis-line" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (padT + ih) + '" y2="' + (padT + ih) + '"/>';
      var every = Math.max(1, Math.ceil(n / Math.floor(iw / 46)));
      opt.xs.forEach(function (lab, i) {
        if (i % every && i !== n - 1) return;
        svg += '<text class="tick" x="' + x(i) + '" y="' + (H - 10) + '" text-anchor="middle">' + esc(lab) + "</text>";
      });
      var ends = [];
      opt.series.forEach(function (s) {
        var d = "", last = null;
        s.values.forEach(function (v, i) {
          if (v == null) return;
          d += (d ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1);
          last = i;
        });
        svg += '<path class="series" d="' + d + '" stroke="' + s.color + '"/>';
        if (last != null) {
          svg += '<circle class="dot" cx="' + x(last) + '" cy="' + y(s.values[last]) + '" r="4" fill="' + s.color + '"/>';
          ends.push({ name: s.name, y: y(s.values[last]), x: x(last), color: s.color });
        }
      });
      if (opt.endLabels !== false) {
        // Always label every line. Where lines finish close together, spread the
        // labels a minimum gap apart (kept inside the plot) and draw a thin leader
        // in the series color from each line's end to its label.
        var GAP = 15, top = padT, bottom = padT + ih;
        ends.sort(function (a, b) { return a.y - b.y; });
        ends.forEach(function (e, i) { e.ly = i ? Math.max(e.y, ends[i - 1].ly + GAP) : Math.max(e.y, top); });
        var over = ends.length ? ends[ends.length - 1].ly - bottom : 0;
        if (over > 0) {
          for (var k = ends.length - 1; k >= 0; k--) {
            ends[k].ly = Math.min(ends[k].ly - over, k < ends.length - 1 ? ends[k + 1].ly - GAP : bottom);
          }
        }
        ends.forEach(function (e) {
          var moved = Math.abs(e.ly - e.y) > 1, lx = e.x + (moved ? 20 : 8);
          if (moved) {
            svg += '<polyline points="' + (e.x + 6) + "," + e.y + " " + (e.x + 12) + "," + e.y + " " + (e.x + 17) + "," + e.ly +
              '" fill="none" stroke="' + e.color + '" stroke-width="1" stroke-linejoin="round"/>';
          }
          svg += '<text class="end-label" x="' + lx + '" y="' + (e.ly + 4) + '">' + esc(e.name) + "</text>";
        });
      }
      svg += '<line class="xhair" id="xh" x1="0" x2="0" y1="' + padT + '" y2="' + (padT + ih) + '" style="display:none"/>';
      svg += '<g id="hdots"></g>';
      svg += '<rect x="' + padL + '" y="' + padT + '" width="' + iw + '" height="' + ih + '" fill="transparent" id="hit"/>';
      svg += "</svg>";
      var legend = '<div class="legend">' + opt.series.map(function (s) {
        return '<span><i style="background:' + s.color + '"></i>' + esc(s.name) + "</span>";
      }).join("") + "</div>";
      el.innerHTML = legend + '<div class="chart">' + svg + '<div class="tip"></div></div>';
      var root = el.querySelector(".chart"), hit = root.querySelector("#hit"), tip = root.querySelector(".tip");
      var xh = root.querySelector("#xh"), hd = root.querySelector("#hdots");
      function move(ev) {
        var r = root.querySelector("svg").getBoundingClientRect();
        var px = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) * (W / r.width);
        var i = Math.round(((px - padL) / iw) * (n - 1));
        i = Math.max(0, Math.min(n - 1, i));
        var vals = opt.series.map(function (s) { return { s: s, v: s.values[i] }; }).filter(function (o) { return o.v != null; });
        if (!vals.length) { leave(); return; }
        xh.setAttribute("x1", x(i)); xh.setAttribute("x2", x(i)); xh.style.display = "";
        hd.innerHTML = vals.map(function (o) {
          return '<circle class="dot" cx="' + x(i) + '" cy="' + y(o.v) + '" r="4.5" fill="' + o.s.color + '"/>';
        }).join("");
        vals.sort(function (a, b) { return b.v - a.v; });
        tip.innerHTML = '<div class="tip-h">' + esc(opt.tipTitle ? opt.tipTitle(i) : opt.xs[i]) + "</div>" + vals.map(function (o) {
          return '<div class="row"><span><i class="sw" style="background:' + o.s.color + '"></i>' + esc(o.s.name) + "</span><b>" + (opt.fmt || fmt)(o.v) + "</b></div>";
        }).join("");
        tip.style.display = "block";
        var left = (x(i) / W) * r.width + 14;
        if (left + tip.offsetWidth > r.width) left = (x(i) / W) * r.width - tip.offsetWidth - 14;
        tip.style.left = Math.max(0, left) + "px";
        tip.style.top = "10px";
      }
      function leave() { tip.style.display = "none"; xh.style.display = "none"; hd.innerHTML = ""; }
      hit.addEventListener("mousemove", move);
      hit.addEventListener("touchstart", move, { passive: true });
      hit.addEventListener("touchmove", move, { passive: true });
      hit.addEventListener("mouseleave", leave);
    }
    draw();
    resizeHandlers.push(draw);
  }
  function niceStep(raw) {
    var p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }
  function compact(v) { return Math.abs(v) >= 1000 ? (v / 1000).toFixed(v % 1000 ? 1 : 0) + "K" : String(Math.round(v * 100) / 100); }

  // ------------------------------------------------------------ shared blocks
  function standingsTable(st, opts) {
    opts = opts || {};
    if (!st.length) return '<div class="empty">No standings yet.</div>';
    var lead = st[0].score;
    var rows = st.map(function (r) {
      var back = r.place === 1 ? "--" : "-" + fmt(lead - r.score);
      return "<tr><td class='rank'>" + r.place + "</td><td>" + mgr(r.m) + (opts.champ && r.place === 1 ? ' <span class="trophy" title="Champion">&#9733;</span>' : "") +
        "</td><td class='n strong'>" + fmt(r.score) + "</td><td class='n muted'>" + back + "</td>" + statCells(r.stats) +
        "<td class='n'>" + fmt(r.gp) + "</td><td class='n'>" + fmt1(r.avg) + "</td></tr>";
    });
    return table("<th></th><th>Team</th>" + th("Score", 1) + th("Back", 1) + statHeads() + th("GP", 1) + th("Avg", 1), rows);
  }

  // mode "gap": points behind the leader after each game #; "total": cumulative score
  function raceChart(el, season, mode) {
    var xs = [], n = currentGame(season) || 0;
    for (var i = 1; i <= n; i++) xs.push(String(i));
    var series = season.managers.filter(function (m) { return season.teams[m]; }).map(function (m) {
      var acc = 0, vals = teamSlotTotals(season.teams[m]).slice(0, n).map(function (s) { acc += s.t; return acc; });
      return { name: m, color: mcolor(m), values: vals };
    });
    if (n < 2) { el.innerHTML = '<div class="empty">' + (n ? "The race chart starts after game 2." : "No games played yet.") + "</div>"; return; }
    if (mode === "gap") {
      var best = xs.map(function (_, i) { return Math.max.apply(null, series.map(function (s) { return s.values[i]; })); });
      series.forEach(function (s) { s.values = s.values.map(function (v, i) { return v - best[i]; }); });
    }
    resizeHandlers = [];
    lineChart(el, {
      series: series, xs: xs, zero: mode !== "gap", title: mode === "gap" ? "Points behind the leader" : "Cumulative score by game",
      fmt: mode === "gap" ? function (v) { return v === 0 ? "leader" : fmt(v); } : fmt,
      tipTitle: function (i) { return "After game " + (i + 1); },
    });
  }

  function statusCell(r) {
    if (r.s) return statCells(r.s) + "<td class='n strong'>" + rowTotal(r) + "</td>";
    if (r.x) return r.x.map(function (v) { return "<td class='n'>" + v + "</td>"; }).join("") + "<td class='n'>" + sum(r.x) + "</td>";
    var txt = r.st === "dnp" ? "DNP" : r.out ? "not in yet" : r.st === "pending" ? "" : "-";
    return "<td class='n' colspan='5' style='text-align:center'>" + txt + "</td><td class='n'>" + (r.st === "pending" ? "" : "0") + "</td>";
  }
  function gameCard(season, m, n) {
    var team = season.teams[m], g = team.games[n - 1] || [];
    var rows = g.map(function (r) {
      if (!r.p) return "<tr class='nc'><td class='pl muted'>(empty)</td><td></td><td colspan='6'></td></tr>";
      var tag = badge(r);
      if (r.ov) tag += ' <span class="muted" title="Stats edited by hand">*</span>';
      var nc = !r.s;
      var when = r.lv === "in" ? '<div class="when"><span class="badge live">' + esc(r.lvd) + "</span></div>" : r.lv === "post" ? '<div class="when"><span class="badge">final</span></div>' :
        r.tip && r.st === "pending" ? '<div class="when">' + esc(whenText(r.tip)) + "</div>" : "";
      return "<tr class='" + (nc ? "nc" : "") + "'><td class='pl'>" + plink(r.p) + tag + "</td><td class='opp'>" + esc(r.o || (r.st === "pending" ? "upcoming" : "")) + when + "</td>" + statusCell(r) + "</tr>";
    });
    var t = [0, 0, 0, 0, 0];
    g.forEach(function (r) { if (r.s) t = add(t, r.s); });
    rows.push("<tr class='total'><td>Total</td><td></td>" + statCells(t) + "<td class='n'>" + sum(t) + "</td></tr>");
    return '<div class="card team-card"><h3>' + mgr(m) + '<span class="score">' + sum(t) + "</span></h3>" +
      table("<th>Player</th><th>Opp</th>" + statHeads() + th("Tot", 1), rows, "box") + "</div>";
  }

  function gameView(el, season, start, onChange) {
    var max = season.slots, n = Math.min(Math.max(1, start || 1), max);
    function draw() {
      el.innerHTML = '<div class="card-head"><h2>Game by game</h2><div class="pager"><button type="button" data-d="-1" ' + (n <= 1 ? "disabled" : "") +
        '>&lsaquo;</button><select aria-label="Game number">' + Array.apply(null, Array(max)).map(function (_, i) {
          return '<option value="' + (i + 1) + '"' + (i + 1 === n ? " selected" : "") + ">Game " + (i + 1) + "</option>";
        }).join("") + '</select><button type="button" data-d="1" ' + (n >= max ? "disabled" : "") + ">&rsaquo;</button></div></div>" +
        '<p class="muted" style="margin:-4px 0 12px;font-size:13px">Each player\'s game # is his team\'s game #. ' +
        "Bench (bn) stats only count when a starter doesn't play (sub).</p>" +
        '<div class="grid two">' + season.managers.filter(function (m) { return season.teams[m]; }).map(function (m) { return gameCard(season, m, n); }).join("") + "</div>";
      el.querySelectorAll(".pager button").forEach(function (b) {
        b.addEventListener("click", function () { n = Math.min(max, Math.max(1, n + Number(b.getAttribute("data-d")))); if (onChange) onChange(n); draw(); });
      });
      el.querySelector(".pager select").addEventListener("change", function (e) { n = Number(e.target.value); if (onChange) onChange(n); draw(); });
    }
    draw();
  }

  function heat(t) {
    if (t >= 40) return "background:rgba(42,120,214,0.38)";
    if (t >= 30) return "background:rgba(42,120,214,0.24)";
    if (t >= 20) return "background:rgba(42,120,214,0.11)";
    return "";
  }
  function teamGrid(season, m) {
    var team = season.teams[m], n = season.slots, order = [], seen = {};
    var nslots = Math.max.apply(null, team.games.map(function (g) { return g.length; }).concat([0]));
    for (var slot = 0; slot < nslots; slot++) {
      team.games.forEach(function (g) {
        var r = g[slot];
        if (r && r.p && !seen[r.p]) { seen[r.p] = 1; order.push(r.p); }
      });
    }
    var head = "<th class='pl'>Player</th>";
    for (var i = 1; i <= n; i++) head += "<th>" + i + "</th>";
    head += th("Tot", 1);
    var lines = {};
    playerLines(team).forEach(function (l) { lines[l.p] = l; });
    var added = {};  // picked-up player -> his first game
    (team.pickups || []).forEach(function (pk) { if (pk.fromGame) added[pk.add] = pk; });
    var rows = order.map(function (p) {
      var cells = "";
      team.games.forEach(function (g, gi) {
        var r = g.filter(function (x) { return x.p === p; })[0];
        if (!r) { cells += "<td class='c off'></td>"; return; }
        var tipTxt = "Game " + (gi + 1) + (r.o ? " " + r.o : "") + ": ";
        var stats = r.s || r.x;
        tipTxt += stats ? stats.join("-") + " (pts-reb-ast-stl-blk)" : r.st === "dnp" ? "did not play" : r.st === "pending" ? "upcoming" : "no stats";
        if (r.b) tipTxt += r.sub ? " [bench, subbed in]" : " [bench]";
        if (r.rep) tipTxt += " [benched: bench player subbed in]";
        var pk = added[p] && added[p].fromGame === gi + 1 ? added[p] : null;
        if (pk) tipTxt += " [picked up" + (pk.date ? " " + pk.date : "") + " for " + pk.drop + "]";
        var mark = pk ? '<span class="add">+</span>' : "";
        if (r.s) cells += "<td class='c' style='" + heat(sum(r.s)) + "' title='" + esc(tipTxt) + "'>" + mark + sum(r.s) + "</td>";
        else if (r.x) cells += "<td class='c nc' title='" + esc(tipTxt) + "'>" + mark + "(" + sum(r.x) + ")</td>";
        else if (r.st === "pending") {
          // upcoming: show who's set to sit -- or "sub" if a starter already missed this game #
          var out = r.b ? g.filter(function (x) { return x.p && !x.b && x.st === "dnp"; }).map(function (x) { return x.p; }) : [];
          if (out.length) tipTxt += " [will count: " + out.join(", ") + " didn't play]";
          cells += "<td class='c nc' title='" + esc(tipTxt) + "'>" + mark + (r.b ? '<span class="proj">' + (out.length ? "sub" : "bn") + "</span>" : "") + "</td>";
        }
        else cells += "<td class='c nc' title='" + esc(tipTxt) + "'>" + mark + (r.b ? "bn" : "-") + "</td>";
      });
      var l = lines[p];
      return "<tr><td class='pl'>" + plink(p) + "</td>" + cells + "<td class='n strong'>" + fmt(l ? l.t : 0) + "</td></tr>";
    });
    var tot = teamSlotTotals(team), tcells = "";
    tot.forEach(function (s) { tcells += "<td class='c'>" + (s.any ? s.t : "") + "</td>"; });
    rows.push("<tr class='total'><td class='pl'>Team</td>" + tcells + "<td class='n'>" + fmt(sum(tot.map(function (s) { return s.t; }))) + "</td></tr>");
    return table(head, rows, "mx") + '<p class="muted" style="font-size:12px;margin:8px 0 0">Fantasy points (PTS+REB+AST+STL+BLK) per game. ' +
      "(n) = bench player, not counted. bn in an upcoming game = set to start on the bench; sub = bench player who will count because a starter missed that game #. + = first game after a pickup. Hover a cell for the stat line.</p>";
  }

  function seasonPlayersTable(season, m) {
    var lines = playerLines(season.teams[m]).sort(function (a, b) { return b.t - a.t; });
    var rows = lines.map(function (l) {
      return "<tr><td>" + plink(l.p) + "</td><td class='n'>" + l.gp + "</td>" + statCells(l.s) + "<td class='n strong'>" + fmt(l.t) + "</td><td class='n'>" + fmt1(l.avg) + "</td></tr>";
    });
    return table("<th>Player</th>" + th("GP", 1) + statHeads() + th("Total", 1) + th("Avg", 1), rows);
  }

  function draftBoard(season) {
    var ms = season.managers.filter(function (m) { return season.teams[m]; });
    var rounds = Math.max.apply(null, ms.map(function (m) { return season.teams[m].draft.length; }));
    var rows = [];
    for (var r = 0; r < rounds; r++) {
      rows.push("<tr><td class='rank'>" + (r + 1) + "</td>" + ms.map(function (m) {
        var p = season.teams[m].draft[r];
        return "<td>" + (p ? plink(p) : "<span class='muted'>--</span>") + "</td>";
      }).join("") + "</tr>");
    }
    var head = "<th>Rd</th>" + ms.map(function (m) { return "<th>" + mgr(m) + "</th>"; }).join("");
    var picks = [];
    ms.forEach(function (m) {
      (season.teams[m].pickups || []).forEach(function (p) { picks.push({ m: m, p: p }); });
    });
    picks.sort(function (a, b) { return (a.p.date || "").localeCompare(b.p.date || "") || a.p.fromGame - b.p.fromGame; });
    var pk = picks.length ? table("<th>Date</th><th>Team</th><th>Added</th><th>Dropped</th>" + th("From game", 1), picks.map(function (x) {
      return "<tr><td>" + esc(x.p.date || "") + "</td><td>" + mgr(x.m) + "</td><td>" + plink(x.p.add) + "</td><td>" + plink(x.p.drop) + "</td><td class='n'>" + (x.p.fromGame || "") + "</td></tr>";
    })) : '<div class="empty">No pickups yet.</div>';
    var benches = [];
    ms.forEach(function (m) {
      (season.teams[m].bench || []).forEach(function (b) { benches.push("<tr><td>" + mgr(m) + "</td><td>" + plink(b.player) + "</td><td class='n'>" + b.fromGame + "</td></tr>"); });
    });
    return '<div class="grid two"><div><h3 style="margin-bottom:8px">Draft' + (season.draftOrder ? ' <span class="muted" style="font-weight:400">order ' + esc(season.draftOrder.split("").join("-")) + "</span>" : "") + "</h3>" +
      table(head, rows) + "</div><div><h3 style=\"margin-bottom:8px\">Pickups</h3>" + pk +
      (benches.length ? '<h3 style="margin:16px 0 8px">Bench moves</h3>' + table("<th>Team</th><th>Benched</th>" + th("From game", 1), benches) : "") + "</div></div>";
  }

  // ------------------------------------------------------------ pages
  // ------------------------------------------------------------ live layer
  // The official numbers come from data/seasons/<year>.json (written by
  // update.py). On the current season's page the browser also pulls today's
  // Big Ten scoreboard + box scores straight from ESPN and lays provisional
  // live stats over the pending rows, applying the same bench rule. Rostered
  // games from earlier days that the official stats don't have yet are
  // pulled the same way, so last night's results stay up until update.py runs.
  var ESPN = "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball";
  var LIVE = { demo: /[?&]demo=1/.test(location.search), now: null, timer: null };
  function nowMs() { return LIVE.now || Date.now(); }
  function et(ms, opts) { return new Intl.DateTimeFormat("en-US", Object.assign({ timeZone: "America/New_York" }, opts)).format(new Date(ms)); }
  function etDate(ms) {
    var p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
    return p.replace(/-/g, "");
  }
  function fmtTime(iso) { return et(Date.parse(iso), { hour: "numeric", minute: "2-digit" }); }
  function fmtDay(iso) { return et(Date.parse(iso), { weekday: "short", month: "numeric", day: "numeric" }); }
  function isToday(iso) { return etDate(Date.parse(iso)) === etDate(nowMs()); }
  function whenText(iso) { return isToday(iso) ? "Tonight " + fmtTime(iso) : fmtDay(iso) + " " + fmtTime(iso); }

  function scheduleFile(y) {
    return getJSON(LIVE.demo ? "data/demo/schedule.json" : "data/schedule/" + y + ".json").catch(function () { return null; });
  }
  function fetchBoard(day) {
    if (LIVE.demo) return getJSON("data/demo/scoreboard.json");
    return fetch(ESPN + "/scoreboard?dates=" + (day || etDate(nowMs())) + "&groups=7&limit=100", { cache: "no-store" }).then(function (r) { return r.json(); });
  }
  // ET days (YYYYMMDD, before today, last 7 days) with a rostered game the
  // official stats still have as pending
  function pendingDays(base, sched) {
    var today = etDate(nowMs()), cutoff = etDate(nowMs() - 7 * 864e5), days = {};
    if (!sched || LIVE.demo) return [];
    base.managers.forEach(function (m) {
      var team = base.teams[m];
      if (!team) return;
      team.games.forEach(function (g, gi) {
        g.forEach(function (r) {
          if (!r.p || r.st !== "pending") return;
          var sc = sched[((base.players || {})[r.p] || {}).school], sg = sc && sc.games[gi];
          if (!sg) return;
          var d = etDate(Date.parse(sg.date));
          if (d < today && d >= cutoff) days[d] = 1;
        });
      });
    });
    return Object.keys(days).sort();
  }
  function fetchBox(id) {
    if (LIVE.demo) return getJSON("data/demo/summary/" + id + ".json");
    return fetch(ESPN + "/summary?event=" + id, { cache: "no-store" }).then(function (r) { return r.json(); });
  }
  function normEvents(board) {
    return (board.events || []).map(function (e) {
      var c = e.competitions[0], st = c.status;
      var side = function (ha) {
        var x = c.competitors.filter(function (k) { return k.homeAway === ha; })[0];
        return { id: String(x.id), loc: x.team.location, abbr: x.team.abbreviation, score: x.score, logo: x.team.logo };
      };
      var tv = [];
      (c.broadcasts || []).forEach(function (b) { tv = tv.concat(b.names || []); });
      return { id: String(e.id), date: e.date, state: st.type.state, detail: st.type.shortDetail, home: side("home"), away: side("away"),
        neutral: !!c.neutralSite, tv: tv.join(", ") };
    }).sort(function (a, b) { return a.date.localeCompare(b.date); });
  }
  function parseBox(summary) {
    var out = { byId: {}, byName: {} };
    ((summary.boxscore || {}).players || []).forEach(function (t) {
      var st = t.statistics && t.statistics[0];
      if (!st) return;
      var ix = {};
      st.names.forEach(function (n, i) { ix[n] = i; });
      st.athletes.forEach(function (a) {
        if (a.didNotPlay || !a.stats || !a.stats.length) return;
        var num = function (k) { var v = parseInt(a.stats[ix[k]], 10); return isNaN(v) ? 0 : v; };
        if (!num("MIN") && !num("PTS") && !num("REB") && !num("AST")) return;
        var line = { name: a.athlete.displayName, s: [num("PTS"), num("REB"), num("AST"), num("STL"), num("BLK")] };
        out.byId[String(a.athlete.id)] = line;
        out.byName[normName(a.athlete.displayName)] = line;
      });
    });
    return out;
  }

  // Returns a copy of `base` with schedule info on pending rows and live stats
  // from today's games, plus per-manager "today" bookkeeping.
  function applyLive(base, sched, events, boxes) {
    var season = JSON.parse(JSON.stringify(base));
    var evById = {};
    events.forEach(function (e) { evById[e.id] = e; });
    var players = season.players || {};
    season.managers.forEach(function (m) {
      var team = season.teams[m];
      if (!team) return;
      team.games.forEach(function (g, gi) {
        var touched = false;
        g.forEach(function (r) {
          if (!r.p) return;
          var info = players[r.p] || {}, sc = sched && sched[info.school];
          var sg = sc && sc.games[gi];
          if (!sg) return;
          var ev = evById[sg.id];
          if (r.st !== "pending") {
            // already official (a stats update ran during the day): keep its
            // numbers, but it's still one of today's games
            if (ev && !ev.prev) { r.o = (sg.home || sg.neutral ? "vs " : "@ ") + sg.opp; r.tip = sg.date; r.tv = sg.tv; r.gid = sg.id; r.lv = ev.state; r.lvd = ev.detail; }
            return;
          }
          r.o = (sg.home || sg.neutral ? "vs " : "@ ") + sg.opp;
          r.tip = sg.date; r.tv = sg.tv; r.gid = sg.id;
          if (!ev) return;
          // an earlier day's final fills in quietly; it isn't "today"
          if (!(ev.prev && ev.state === "post")) { r.lv = ev.state; r.lvd = ev.detail; }
          if (ev.state === "pre") return;
          touched = true;
          var box = boxes[ev.id];
          if (!box) return;
          var line = (info.id && box.byId[String(info.id)]) || box.byName[normName(r.p)];
          if (line) { r.raw = line.s; r.st = null; }
          else if (ev.state === "post") r.st = "dnp";
          else r.out = 1;  // game on, not in the box score (yet)
        });
        if (!touched) return;
        // same counting rule as update.py, just provisional
        var startersOut = g.filter(function (r) { return r.p && !r.b && r.st === "dnp"; }).length;
        g.forEach(function (r) {
          if (r.raw) {
            if (!r.b) r.s = r.raw;
            else if (startersOut) { r.s = r.raw; r.sub = 1; }
            else r.x = r.raw;
            delete r.raw;
          } else if (r.b && r.x && startersOut) {
            r.s = r.x; r.sub = 1; delete r.x;
          }
          if (r.st == null) delete r.st;
        });
      });
    });
    return markSubs(season);
  }

  function seasonStandings(season) {
    var rows = season.managers.filter(function (m) { return season.teams[m]; }).map(function (m) {
      var s = [0, 0, 0, 0, 0], gp = 0, today = 0, now = 0, later = 0;
      season.teams[m].games.forEach(function (g) {
        g.forEach(function (r) {
          if (r.s) { s = add(s, r.s); gp++; if (r.lv) today += sum(r.s); }
          if (r.lv === "in" && !r.b) now++;
          if (r.lv === "pre" && !r.b) later++;
        });
      });
      var score = sum(s);
      return { m: m, stats: s, score: score, gp: gp, avg: gp ? Math.round((score / gp) * 100) / 100 : 0, today: today, now: now, later: later };
    });
    rows.sort(function (a, b) { return b.score - a.score; });
    rows.forEach(function (r, i) { r.place = i + 1; });
    return rows;
  }

  // each rostered player's row for today's game, or else his next game
  function playerStatus(season, m) {
    var team = season.teams[m], seen = {}, out = [];
    team.games.forEach(function (g, gi) {
      g.forEach(function (r) {
        if (!r.p || seen[r.p]) return;
        if (r.lv || r.st === "pending") { seen[r.p] = 1; out.push({ r: r, n: gi + 1 }); }
      });
    });
    var rank = function (x) { return x.r.lv === "in" ? 0 : x.r.lv === "post" ? 1 : x.r.lv === "pre" ? 2 : 3; };
    return out.sort(function (a, b) { return rank(a) - rank(b) || (a.r.tip || "").localeCompare(b.r.tip || ""); });
  }

  function playingCard(season, m) {
    var rows = playerStatus(season, m).map(function (x) {
      var r = x.r, stat, line = r.s || r.x;
      var tag = badge(r);
      if (r.lv === "in" || r.lv === "post") {
        stat = (r.lv === "in" ? '<span class="badge live">' + esc(r.lvd) + "</span>" : '<span class="badge">final</span>') + " " +
          (line ? '<span class="muted">' + line.join("-") + "</span>" : r.st === "dnp" ? '<span class="muted">DNP</span>' : '<span class="muted">not in yet</span>');
      } else if (r.tip) {
        stat = '<span class="muted">' + esc((isToday(r.tip) ? "Tonight " + fmtTime(r.tip) : "Next: " + fmtDay(r.tip) + " " + fmtTime(r.tip)) + " " + (r.o || "") + (r.tv && isToday(r.tip) ? " · " + r.tv : "")) + "</span>";
      } else stat = '<span class="muted">game ' + x.n + "</span>";
      var fp = r.s ? "<b>" + sum(r.s) + "</b>" : r.x ? '<span class="muted">(' + sum(r.x) + ")</span>" : "";
      return "<tr class='" + ((r.b && !r.sub) || r.rep ? "nc" : "") + "'><td class='pl'>" + plink(r.p) + tag + "</td><td class='stat'>" + stat + "</td><td class='n'>" + fp + "</td></tr>";
    });
    return rows.length ? table("<th>Player</th><th>Game</th>" + th("FP", 1), rows, "box playing") : '<div class="empty">Season over.</div>';
  }

  function scoreboardCard(events, season) {
    var who = {};
    season.managers.forEach(function (m) {
      playerStatus(season, m).forEach(function (x) {
        if (!x.r.gid) return;
        (who[x.r.gid] = who[x.r.gid] || []).push({ m: m, r: x.r });
      });
    });
    var tiles = events.map(function (e) {
      var side = function (t) {
        return '<div class="sb-team"><img src="' + esc(t.logo || "") + '" alt="" loading="lazy" width="18" height="18"><span>' + esc(t.loc) + "</span><b>" +
          (e.state === "pre" ? "" : esc(t.score)) + "</b></div>";
      };
      var status = e.state === "pre" ? fmtTime(e.date) + (e.tv ? " · " + esc(e.tv) : "") : e.state === "in" ? '<span class="live-dot"></span>' + esc(e.detail) : "Final";
      var chips = (who[e.id] || []).map(function (w) {
        return '<span class="chip' + (w.r.b && !w.r.sub ? " nc" : "") + '" title="' + esc(w.m + (w.r.b ? " (bench)" : "")) + '">' + sw(w.m) + esc(w.r.p.split(" ").slice(-1)[0].replace(/^(Jr\.?|III|II|IV)$/, w.r.p.split(" ").slice(-2)[0])) +
          (w.r.s || w.r.x ? " " + sum(w.r.s || w.r.x) : "") + "</span>";
      }).join("");
      return '<div class="sb-card ' + e.state + '">' + side(e.away) + side(e.home) + '<div class="sb-status">' + status + "</div>" + (chips ? '<div class="chips">' + chips + "</div>" : "") + "</div>";
    });
    return tiles.length ? '<div class="sb-grid">' + tiles.join("") + "</div>" : '<div class="empty">No Big Ten games today.</div>';
  }

  // ------------------------------------------------------------ season page
  function pageSeason(year, home) {
    var meta = IDX.seasons.filter(function (s) { return s.year === year; })[0];
    if (!meta) return notFound();
    var latest = IDX.seasons[IDX.seasons.length - 1].year;
    var current = year === latest && meta.status !== "final";
    return Promise.all([seasonFile(year), current ? scheduleFile(year) : null]).then(function (res) {
      var view = { year: year, meta: meta, base: res[0], sched: res[1], events: [], season: null, gameN: null, team: null, tview: "grid", race: "gap", home: home, current: current };
      view.season = current ? applyLive(view.base, view.sched, [], {}) : view.base;
      view.team = view.base.managers.filter(function (m) { return view.base.teams[m]; })[0];
      seasonShell(view);
      drawSeason(view);
      if (current) startLive(view);
    });
  }

  function seasonShell(view) {
    var meta = view.meta, season = view.base;
    var years = IDX.seasons.map(function (s) { return s.year; }).reverse();
    var ms = season.managers.filter(function (m) { return season.teams[m]; });
    var html = '<div class="page-head"><div>' + (view.home ? "" : '<div class="crumbs"><a href="#/season">Seasons</a></div>') +
      "<h1>" + esc(meta.label) + " season " + (view.current ? '<span class="badge live">live</span>' : "") + '</h1><div class="sub" id="s-sub"></div></div>' +
      (view.home ? "" : yearList(years, view.year, "season")) + "</div>";
    if (view.current) html += '<div id="live-banner" class="banner"></div>';
    html += '<div id="s-tiles"></div>';
    if (view.current) html += '<section class="card"><div class="card-head"><h2 id="sb-title">Today in the Big Ten</h2></div><div id="s-board"><div class="loading">Loading scores...</div></div></section>';
    html += '<section class="card"><div class="card-head"><h2>Standings</h2></div><div id="s-stand"></div></section>';
    if (view.current) html += '<section class="card"><div class="card-head"><h2>Who\'s playing</h2><span class="muted" style="font-size:13px">FP = fantasy points (PTS+REB+AST+STL+BLK)</span></div><div class="grid two" id="s-playing"></div></section>';
    html += '<section class="card"><div class="card-head"><h2>Race</h2>' + seg("race", [["gap", "Gap to leader"], ["total", "Cumulative"]], "gap") + '</div><div id="race"></div>' +
      '<details class="table-view"><summary>Score by game (table)</summary><div id="race-table"></div></details></section>';
    html += '<section class="card" id="games"></section>';
    html += '<section class="card"><div class="card-head"><h2>Team breakdown</h2>' + seg("team", ms.map(function (m) { return [m, m]; }), view.team) +
      '</div><div class="controls" style="margin-bottom:10px">' + seg("tview", [["grid", "Game grid"], ["players", "Player totals"]], "grid") + '</div><div id="tgrid"></div></section>';
    html += card("Draft &amp; pickups", draftBoard(season));
    if (meta.topAvg && meta.topAvg.length) html += '<div class="grid two">' + card("Top averages (min 5 games)", leaderTable(meta.topAvg, "avg")) + card("Top totals", leaderTable(meta.topTotal, "t")) + "</div>";
    var notes = season.notes || [];
    if (notes.length) html += card("Notes", '<ul class="notes">' + notes.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>");
    app.innerHTML = html;
    onSeg(app, "race", function (v) { view.race = v; drawRace(view); });
    onSeg(app, "team", function (v) { view.team = v; drawTeam(view); });
    onSeg(app, "tview", function (v) { view.tview = v; drawTeam(view); });
  }

  function drawSeason(view) {
    var season = view.season, meta = view.meta;
    var st = seasonStandings(season), started = st.some(function (r) { return r.score > 0; });
    var n = currentGame(season);
    var first = null;
    if (view.sched) Object.keys(view.sched).forEach(function (k) { var g = view.sched[k].games[0]; if (g && (!first || g.date < first)) first = g.date; });
    var final = meta.status === "final";
    document.getElementById("s-sub").innerHTML = final ? "Final &middot; " + season.slots + " games" + (meta.champion ? " &middot; Champion " + mgr(meta.champion) : "") :
      (started ? "Through game " + n + " of " + season.slots : "Season tips off " + (first ? esc(fmtDay(first)) : "soon")) + (season.lastUpdate ? " &middot; official stats " + esc(season.lastUpdate) : "");

    var tiles = "";
    if (started) {
      var high = { t: -1 };
      season.managers.forEach(function (m) {
        if (!season.teams[m]) return;
        teamSlotTotals(season.teams[m]).forEach(function (s, i) { if (s.t > high.t) high = { t: s.t, m: m, g: i + 1 }; });
      });
      var lines = [];
      season.managers.forEach(function (m) {
        if (!season.teams[m]) return;
        playerLines(season.teams[m]).forEach(function (l) { if (l.gp) lines.push({ p: l.p, m: m, t: l.t, gp: l.gp, avg: l.avg }); });
      });
      lines.sort(function (a, b) { return b.t - a.t; });
      var tp = lines[0];
      tiles = '<div class="tiles">' + tile(final ? "Champion" : "Leader", mgr(st[0].m), fmt(st[0].score) + " pts" + (st[1] ? " &middot; +" + fmt(st[0].score - st[1].score) : "")) +
        tile("Best single game", fmt(high.t), mgr(high.m) + " &middot; game " + high.g) +
        (tp ? tile("Top player", plink(tp.p), fmt(tp.t) + " &middot; " + mgr(tp.m)) : "") +
        (view.current ? tile("Playing now", String(st.reduce(function (a, r) { return a + r.now; }, 0)), st.reduce(function (a, r) { return a + r.later; }, 0) + " more later today") :
          meta.topAvg && meta.topAvg[0] ? tile("Top player (avg, 5+ GP)", plink(meta.topAvg[0].p), fmt1(meta.topAvg[0].avg) + " &middot; " + mgr(meta.topAvg[0].m)) : "") + "</div>";
    }
    document.getElementById("s-tiles").innerHTML = tiles;
    document.getElementById("s-stand").innerHTML = liveStandingsTable(st, view);
    if (view.current) {
      var pl = document.getElementById("s-playing");
      if (pl) pl.innerHTML = season.managers.filter(function (m) { return season.teams[m]; }).map(function (m) {
        var r = st.filter(function (x) { return x.m === m; })[0];
        return '<div class="card team-card"><h3>' + mgr(m) + '<span class="muted" style="font-size:13px;font-weight:500">' + (r.today ? "+" + r.today + " today" : "") + "</span></h3>" + playingCard(season, m) + "</div>";
      }).join("");
      var bd = document.getElementById("s-board");
      if (bd && view.loaded) bd.innerHTML = scoreboardCard(view.events, season);
      drawBanner(view);
    }
    drawRace(view);
    gameView(document.getElementById("games"), season, view.gameN || n || 1, function (x) { view.gameN = x; });
    drawTeam(view);
  }

  function liveStandingsTable(st, view) {
    if (!view.current) return standingsTable(st, { champ: view.meta.status === "final" });
    var lead = st[0].score, started = st.some(function (r) { return r.score > 0; });
    var rows = st.map(function (r) {
      var back = !started || r.place === 1 ? "--" : "-" + fmt(lead - r.score);
      var today = r.today ? "+" + fmt(r.today) : "";
      var playing = (r.now ? '<span class="live-dot"></span>' + r.now + " now" : "") + (r.later ? (r.now ? ", " : "") + r.later + " later" : "");
      return "<tr><td class='rank'>" + r.place + "</td><td>" + mgr(r.m) + "</td><td class='n strong'>" + fmt(r.score) + "</td><td class='n muted'>" + back + "</td><td class='n strong'>" + today + "</td><td class='muted'>" + playing + "</td>" +
        statCells(r.stats) + "<td class='n'>" + fmt(r.gp) + "</td><td class='n'>" + fmt1(r.avg) + "</td></tr>";
    });
    return table("<th></th><th>Team</th>" + th("Score", 1) + th("Back", 1) + th("Today", 1) + "<th>Playing</th>" + statHeads() + th("GP", 1) + th("Avg", 1), rows);
  }

  function drawRace(view) {
    var season = view.season, n = currentGame(season);
    resizeHandlers = [];
    raceChart(document.getElementById("race"), season, view.race);
    var ms = season.managers.filter(function (m) { return season.teams[m]; });
    var totals = {};
    ms.forEach(function (m) { totals[m] = teamSlotTotals(season.teams[m]); });
    var rt = [];
    for (var i = 0; i < n; i++) rt.push("<tr><td>" + (i + 1) + "</td>" + ms.map(function (m) { return "<td class='n'>" + (totals[m][i].any ? totals[m][i].t : "") + "</td>"; }).join("") + "</tr>");
    document.getElementById("race-table").innerHTML = rt.length ? table("<th>Game</th>" + ms.map(function (m) { return "<th class='n'>" + esc(m) + "</th>"; }).join(""), rt) : '<div class="empty">No games yet.</div>';
  }
  function drawTeam(view) {
    document.getElementById("tgrid").innerHTML = view.tview === "grid" ? teamGrid(view.season, view.team) : seasonPlayersTable(view.season, view.team);
  }
  function drawBanner(view) {
    var el = document.getElementById("live-banner");
    if (!el) return;
    var anyIn = view.events.some(function (e) { return e.state === "in"; });
    if (LIVE.demo) {
      el.innerHTML = '<b>Demo preview</b> &middot; mock data for ' + esc(LIVE.label || "") + ". Scores and box scores are simulated; the schedule is real. <a href=\"./\">Leave demo</a>";
      el.className = "banner demo";
    } else if (view.liveError) {
      el.innerHTML = "Live scores unavailable right now; showing official stats.";
      el.className = "banner";
    } else if (!view.loaded) {
      el.innerHTML = "Checking today's games...";
      el.className = "banner";
    } else {
      el.innerHTML = (anyIn ? '<span class="live-dot"></span><b>Live</b> &middot; ' : "") + "Scores updated " + esc(et(view.updated, { hour: "numeric", minute: "2-digit", second: "2-digit" })) +
        (anyIn ? " &middot; refreshing every 30 seconds" : "") + '. Live points are provisional until the nightly stats update.';
      el.className = "banner" + (anyIn ? " on" : "");
    }
  }

  function startLive(view) {
    clearTimeout(LIVE.timer);
    var teamIds = {};
    Object.keys(view.base.players || {}).forEach(function (k) { var t = view.base.players[k].teamId; if (t) teamIds[t] = 1; });
    var past = pendingDays(view.base, view.sched);
    function tick() {
      if (location.hash.replace(/^#\/?/, "") !== (view.home ? "" : "season/" + view.year)) return;  // navigated away
      Promise.all([fetchBoard()].concat(past.map(function (d) {
        return fetchBoard(d).catch(function () { return {}; });
      }))).then(function (boards) {
        var evs = normEvents(boards[0]), seen = {};
        evs.forEach(function (e) { seen[e.id] = 1; });
        boards.slice(1).forEach(function (b) {
          normEvents(b).forEach(function (e) { if (!seen[e.id]) { seen[e.id] = 1; e.prev = 1; evs.push(e); } });
        });
        var need = evs.filter(function (e) { return e.state !== "pre" && (teamIds[e.home.id] || teamIds[e.away.id]); });
        return Promise.all(need.map(function (e) {
          return fetchBox(e.id).then(function (b) { return [e.id, parseBox(b)]; }).catch(function () { return [e.id, null]; });
        })).then(function (pairs) {
          var boxes = {};
          pairs.forEach(function (p) { if (p[1]) boxes[p[0]] = p[1]; });
          // the scoreboard card shows today, plus any late game still going past midnight
          view.events = evs.filter(function (e) { return !e.prev || e.state === "in"; }); view.loaded = true; view.liveError = false; view.updated = nowMs();
          view.season = applyLive(view.base, view.sched, evs, boxes);
          drawSeason(view);
          if (LIVE.demo) return;
          var anyIn = evs.some(function (e) { return e.state === "in"; }), anyPre = evs.some(function (e) { return e.state === "pre" && !e.prev; });
          if (anyIn || anyPre) LIVE.timer = setTimeout(tick, anyIn ? 30000 : 300000);
        });
      }).catch(function (e) {
        console.warn("live scores", e);
        view.liveError = true; view.loaded = true;
        drawBanner(view);
        var bd = document.getElementById("s-board");
        if (bd) bd.innerHTML = '<div class="empty">Couldn&rsquo;t load today&rsquo;s scores. Trying again shortly.</div>';
        LIVE.timer = setTimeout(tick, 120000);
      });
    }
    LIVE.tick = tick;
    tick();
  }
  // Coming back to the tab / home-screen app: pick up anything published since
  // (redraws in place), otherwise just refresh live scores.
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) return;
    checkForUpdate().then(function (changed) {
      if (!changed && LIVE.tick && !LIVE.demo) { clearTimeout(LIVE.timer); LIVE.tick(); }
    });
  });
  var checking = false;
  function checkForUpdate() {
    if (checking || document.hidden || !IDX || LIVE.demo) return Promise.resolve(false);
    checking = true;
    return fetch("data/index.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (idx) {
      checking = false;
      if (idx.built === IDX.built) return false;
      if (staleCode(idx)) return true;
      IDX = idx;
      cache = {};  // season files are re-fetched under the new version stamp
      setFooter();
      route(true);
      return true;
    }).catch(function () { checking = false; return false; });
  }
  function setFooter() {
    document.getElementById("foot").innerHTML = "Fantasy B1G &middot; est. 2015 &middot; data built " + esc(IDX.built.replace("T", " ").replace("Z", " UTC"));
  }

  function tile(label, value, note) {
    return '<div class="tile"><div class="label">' + label + '</div><div class="value">' + value + '</div><div class="note">' + (note || "") + "</div></div>";
  }
  function leaderTable(list, key) {
    return table("<th></th><th>Player</th><th>Owner</th>" + th("GP", 1) + th(key === "avg" ? "Avg" : "Total", 1), list.map(function (p, i) {
      return "<tr><td class='rank'>" + (i + 1) + "</td><td>" + plink(p.p) + "</td><td>" + mgr(p.m) + "</td><td class='n'>" + p.gp + "</td><td class='n strong'>" + (key === "avg" ? fmt1(p.avg) : fmt(p.t)) + "</td></tr>";
    }));
  }

  function pageSeasons() {
    var rows = IDX.seasons.slice().reverse().map(function (s) {
      var st = s.standings;
      return "<tr><td><a href='#/season/" + s.year + "'>" + esc(s.label) + "</a>" + (s.status !== "final" ? ' <span class="badge live">live</span>' : "") + "</td>" +
        [0, 1, 2, 3].map(function (i) { return st[i] ? "<td>" + mgr(st[i].m) + " <span class='muted'>" + fmt(st[i].score) + "</span></td>" : "<td></td>"; }).join("") + "</tr>";
    });
    app.innerHTML = '<div class="page-head"><div><h1>Seasons</h1><div class="sub">Every regular season since 2015-16</div></div></div>' +
      card("", table("<th>Season</th><th>1st</th><th>2nd</th><th>3rd</th><th>4th</th>", rows));
  }

  function pageMM(year) {
    var list = IDX.mm.filter(function (x) { return x.status !== "cancelled" || true; });
    if (!year) year = list.length ? list[list.length - 1].year : null;
    var meta = IDX.mm.filter(function (x) { return x.year === year; })[0];
    if (!meta) return notFound();
    var years = IDX.mm.map(function (x) { return x.year; }).reverse();
    return mmFile(year).then(function (mm) {
      var html = '<div class="page-head"><div><h1>' + year + " March Madness " + (meta.status === "live" ? '<span class="badge live">live</span>' : "") + "</h1>" +
        '<div class="sub">Separate draft of 7 NCAA tournament players; every game counts.' + (meta.champion ? " Champion " + mgr(meta.champion) : "") + "</div></div>" + yearList(years, year, "mm") + "</div>";
      if (meta.status === "cancelled") {
        app.innerHTML = html + card("", '<div class="empty">' + esc(meta.note || "Cancelled") + "</div>");
        return;
      }
      html += card("Standings", standingsTable(meta.standings, { champ: meta.status === "final" }));
      html += '<div class="grid two">' + mm.managers.filter(function (m) { return mm.teams[m]; }).map(function (m) {
        var team = mm.teams[m];
        var head = "<th>Player</th>";
        for (var i = 1; i <= mm.slots; i++) head += "<th class='n'>G" + i + "</th>";
        head += th("Tot", 1);
        var lines = {};
        playerLines(team).forEach(function (l) { lines[l.p] = l; });
        var names = team.draft.length ? team.draft : Object.keys(lines);
        var rows = names.map(function (p) {
          var cells = team.games.map(function (g, gi) {
            var r = g.filter(function (x) { return x.p === p; })[0];
            if (!r || !r.s) return "<td class='n muted'></td>";
            return "<td class='n' title='" + esc("G" + (gi + 1) + " " + (r.o || "") + ": " + r.s.join("-")) + "'>" + sum(r.s) + "</td>";
          }).join("");
          return "<tr><td>" + logo(mmSchool(p, year)) + " " + plink(p, year) + "</td>" + cells + "<td class='n strong'>" + fmt(lines[p] ? lines[p].t : 0) + "</td></tr>";
        });
        var tot = teamSlotTotals(team);
        rows.push("<tr class='total'><td>Total</td>" + tot.map(function (s) { return "<td class='n'>" + (s.any ? s.t : "") + "</td>"; }).join("") +
          "<td class='n'>" + fmt(sum(tot.map(function (s) { return s.t; }))) + "</td></tr>");
        return '<div class="card"><h3 style="margin-bottom:8px">' + mgr(m) + "</h3>" + table(head, rows, "box") + "</div>";
      }).join("") + "</div>";
      app.innerHTML = html;
    });
  }

  function pageHistory() {
    var finals = IDX.seasons.filter(function (s) { return s.status === "final"; });
    var at = IDX.alltime;
    var html = '<div class="page-head"><div><h1>League history</h1><div class="sub">' + finals.length + " completed seasons since 2015-16</div></div></div>";
    html += '<div class="grid four" style="margin-bottom:16px">' + at.slice().sort(function (a, b) { return b.titles.length - a.titles.length || b.t - a.t; }).map(function (a) {
      return '<div class="card"><h3 style="margin-bottom:8px">' + mgr(a.m) + '</h3><div style="font-size:28px;font-weight:700">' + a.titles.length +
        ' <span style="font-size:14px;font-weight:500" class="muted">title' + (a.titles.length === 1 ? "" : "s") + "</span></div>" +
        '<div class="muted" style="font-size:13px">' + (a.titles.length ? a.titles.map(seasonLabel).join(", ") : "&nbsp;") + "</div>" +
        '<dl class="kv" style="margin-top:10px"><dt>Finishes</dt><dd>' + a.places.map(function (c, i) { return c + "&times;" + ord(i + 1); }).join(" &middot; ") +
        "</dd><dt>March Madness</dt><dd>" + a.mmTitles.length + " title" + (a.mmTitles.length === 1 ? "" : "s") + (a.mmTitles.length ? " (" + a.mmTitles.join(", ") + ")" : "") + "</dd></dl></div>";
    }).join("") + "</div>";

    var rows = finals.slice().reverse().map(function (s) {
      return "<tr><td><a href='#/season/" + s.year + "'>" + esc(s.label) + "</a></td>" + [0, 1, 2, 3].map(function (i) {
        var r = s.standings[i];
        return r ? "<td>" + mgr(r.m) + " <span class='muted'>" + fmt(r.score) + "</span></td>" : "<td></td>";
      }).join("") + "</tr>";
    });
    html += card("Season results", table("<th>Season</th><th>1st</th><th>2nd</th><th>3rd</th><th>4th</th>", rows));
    html += '<section class="card"><div class="card-head"><h2>Score by season</h2>' + seg("hmetric", [["score", "Season score"], ["avg", "Per-player avg"]], "score") +
      '</div><div id="hist-chart"></div><p class="muted" style="font-size:12px;margin:8px 0 0">2020-21 was a 27-game COVID season; per-player average evens that out.</p></section>';

    var mmRows = IDX.mm.slice().reverse().map(function (s) {
      if (s.status === "cancelled") return "<tr><td><a href='#/mm/" + s.year + "'>" + s.year + "</a></td><td colspan='4' class='muted'>" + esc(s.note || "Cancelled") + "</td></tr>";
      return "<tr><td><a href='#/mm/" + s.year + "'>" + s.year + "</a></td>" + [0, 1, 2, 3].map(function (i) {
        var r = s.standings[i];
        return r ? "<td>" + mgr(r.m) + " <span class='muted'>" + fmt(r.score) + "</span></td>" : "<td></td>";
      }).join("") + "</tr>";
    });
    html += card("March Madness results", table("<th>Year</th><th>1st</th><th>2nd</th><th>3rd</th><th>4th</th>", mmRows));

    var atRows = at.slice().sort(function (a, b) { return b.t - a.t; }).map(function (a) {
      return "<tr><td>" + mgr(a.m) + "</td><td class='n'>" + a.seasons + "</td><td class='n strong'>" + fmt(a.t) + "</td>" + statCells(a.s) +
        "<td class='n'>" + fmt(a.gp) + "</td><td class='n'>" + fmt1(a.gp ? a.t / a.gp : 0) + "</td></tr>";
    });
    html += card("All-time totals (regular season)", table("<th>Team</th>" + th("Seasons", 1) + th("Score", 1) + statHeads() + th("GP", 1) + th("Avg", 1), atRows));

    app.innerHTML = html;

    var metric = "score";
    var drawH = function () {
      resizeHandlers = [];
      lineChart(document.getElementById("hist-chart"), {
        xs: finals.map(function (s) { return s.label; }),
        series: IDX.managers.map(function (m) {
          return { name: m, color: mcolor(m), values: finals.map(function (s) {
            var r = s.standings.filter(function (x) { return x.m === m; })[0];
            return r ? (metric === "score" ? r.score : r.avg) : null;
          }) };
        }),
        fmt: metric === "score" ? fmt : fmt1,
        title: "Score by season",
      });
    };
    drawH();
    onSeg(app, "hmetric", function (v) { metric = v; drawH(); });
  }

  function pageRecords() {
    var R = IDX.records;
    var groups = [["teamSeason", "Team season"], ["teamGame", "Team single game"], ["playerSeason", "Player season"], ["playerGame", "Player single game"],
      ["playerAvg", "Season average"], ["career", "Career"], ["mm", "March Madness"]];
    var cats = [["t", "Total"]].concat(STATS.map(function (k) { return [k, LABEL[k]]; }));
    var g = "teamSeason", c = "t";
    app.innerHTML = '<div class="page-head"><div><h1>Records</h1><div class="sub">Top 10 all-time (live season included)</div></div></div>' +
      '<section class="card"><div class="controls" style="margin-bottom:10px">' + seg("rg", groups, g) + '</div><div class="controls" id="rc-wrap" style="margin-bottom:12px">' + seg("rc", cats, c) + '</div><div id="rec"></div></section>';
    var el = document.getElementById("rec"), cw = document.getElementById("rc-wrap");
    function val(x, k) { return k === "t" ? x.t : x[k]; }
    function draw() {
      var hasCat = g === "teamSeason" || g === "teamGame" || g === "playerSeason" || g === "career";
      cw.style.display = hasCat ? "" : "none";
      var list, head, rows;
      if (g === "teamSeason" || g === "teamGame") {
        list = R[g][c];
        head = "<th></th><th>Team</th><th>Season</th>" + (g === "teamGame" ? th("Game", 1) : "") + th(LABEL[c], 1) + (c !== "t" ? th("Total", 1) : "");
        rows = list.map(function (x, i) {
          return "<tr><td class='rank'>" + (i + 1) + "</td><td>" + mgr(x.m) + "</td><td><a href='#/season/" + x.year + "'>" + seasonLabel(x.year) + "</a>" + (x.live ? ' <span class="badge live">live</span>' : "") + "</td>" +
            (g === "teamGame" ? "<td class='n'>" + x.game + "</td>" : "") + "<td class='n strong'>" + fmt(val(x, c)) + "</td>" + (c !== "t" ? "<td class='n muted'>" + fmt(x.t) + "</td>" : "") + "</tr>";
        });
      } else if (g === "playerSeason") {
        list = R.playerSeason[c];
        head = "<th></th><th>Player</th><th>Owner</th><th>Season</th>" + th("GP", 1) + th(LABEL[c], 1) + (c !== "t" ? th("Total", 1) : "");
        rows = list.map(function (x, i) {
          return "<tr><td class='rank'>" + (i + 1) + "</td><td>" + plink(x.p) + "</td><td>" + mgr(x.m) + "</td><td><a href='#/season/" + x.year + "'>" + seasonLabel(x.year) + "</a></td><td class='n'>" + x.gp +
            "</td><td class='n strong'>" + fmt(val(x, c)) + "</td>" + (c !== "t" ? "<td class='n muted'>" + fmt(x.t) + "</td>" : "") + "</tr>";
        });
      } else if (g === "playerGame") {
        head = "<th></th><th>Player</th><th>Owner</th><th>Season</th>" + th("Game", 1) + "<th>Opp</th>" + statHeads() + th("Total", 1);
        rows = R.playerGame.map(function (x, i) {
          return "<tr><td class='rank'>" + (i + 1) + "</td><td>" + plink(x.p) + "</td><td>" + mgr(x.m) + "</td><td>" + seasonLabel(x.year) + "</td><td class='n'>" + x.game + "</td><td class='muted'>" + esc(x.o || "") + "</td>" +
            statCells(x.s) + "<td class='n strong'>" + x.t + "</td></tr>";
        });
      } else if (g === "playerAvg") {
        head = "<th></th><th>Player</th><th>Owner</th><th>Season</th>" + th("GP", 1) + th("Total", 1) + th("Avg", 1);
        rows = R.playerAvg.map(function (x, i) {
          return "<tr><td class='rank'>" + (i + 1) + "</td><td>" + plink(x.p) + "</td><td>" + mgr(x.m) + "</td><td>" + seasonLabel(x.year) + "</td><td class='n'>" + x.gp + "</td><td class='n'>" + fmt(x.t) + "</td><td class='n strong'>" + fmt1(x.avg) + "</td></tr>";
        });
      } else if (g === "career") {
        list = c === "t" ? R.careerTotal : R["career_" + c];
        head = "<th></th><th>Player</th><th>Owner</th>" + th("GP", 1) + th(LABEL[c], 1);
        rows = list.map(function (x, i) {
          return "<tr><td class='rank'>" + (i + 1) + "</td><td><a href='#/player/" + encodeURIComponent(x.key) + "'>" + esc(x.name) + "</a></td><td>" + mgr(x.owner) + "</td><td class='n'>" + x.gp + "</td><td class='n strong'>" + fmt(x.t) + "</td></tr>";
        });
      } else {
        el.innerHTML = '<div class="grid two"><div><h3 style="margin-bottom:8px">Best team tournaments</h3>' +
          table("<th></th><th>Team</th><th>Year</th>" + th("Total", 1), R.mmTeam.map(function (x, i) {
            return "<tr><td class='rank'>" + (i + 1) + "</td><td>" + mgr(x.m) + "</td><td><a href='#/mm/" + x.year + "'>" + x.year + "</a></td><td class='n strong'>" + fmt(x.t) + "</td></tr>";
          })) + '</div><div><h3 style="margin-bottom:8px">Best player tournaments</h3>' +
          table("<th></th><th>Player</th><th>Owner</th><th>Year</th>" + th("GP", 1) + th("Total", 1), R.mmPlayer.map(function (x, i) {
            return "<tr><td class='rank'>" + (i + 1) + "</td><td>" + plink(x.p, x.year) + "</td><td>" + mgr(x.m) + "</td><td>" + x.year + "</td><td class='n'>" + x.gp + "</td><td class='n strong'>" + fmt(x.t) + "</td></tr>";
          })) + "</div></div>";
        return;
      }
      el.innerHTML = table(head, rows);
    }
    draw();
    onSeg(app, "rg", function (v) { g = v; draw(); });
    onSeg(app, "rc", function (v) { c = v; draw(); });
  }

  var STATUS = { hof: ["Hall of Fame", "hof"], active: ["Active", "live"], ballot: ["On ballot", ""], eligible: ["HOF eligible", ""], ineligible: ["", ""] };
  function statusBadge(s) { var x = STATUS[s]; return x && x[0] ? '<span class="badge ' + x[1] + '">' + x[0] + "</span>" : ""; }

  function pageHof() {
    var H = IDX.hof || {}, byKey = {};
    IDX.players.forEach(function (p) { byKey[p.key] = p; });
    var members = (H.members || []).slice().sort(function (a, b) { return b.inducted - a.inducted || b.vote - a.vote; });
    var mRows = members.map(function (h) {
      var p = byKey[pkey(h.player)] || {};
      return "<tr><td>" + plink(h.player) + "</td><td>" + mgr(h.owner) + "</td><td>" + (p.schools && p.schools.length ? p.schools : [p.school]).filter(Boolean).map(slink).join(" / ") + "</td><td>" + esc(h.years) + "</td><td>" + h.inducted + " <span class='muted'>(" + h.vote + "%)</span></td>" +
        "<td class='n'>" + fmt(p.gp) + "</td><td class='n strong'>" + fmt(p.t) + "</td><td class='n'>" + fmt1(p.avg) + "</td><td class='n'>" + (p.rings || 0) + "</td></tr>";
    });
    var years = Object.keys(H.ballots || {}).sort().reverse();
    var by = currentBallotYear();
    app.innerHTML = '<div class="page-head"><div><h1>Hall of Fame</h1><div class="sub">' + members.length + " inductees</div></div></div>" +
      card("Members", table("<th>Player</th><th>Owner</th><th>School</th><th>Years</th><th>Inducted</th>" + th("GP", 1) + th("Total", 1) + th("Avg", 1) + th("Rings", 1), mRows)) +
      '<section class="card"><div class="card-head"><h2>Ballots</h2><select id="ballot-y" aria-label="Ballot year">' + years.map(function (y) { return "<option value='" + y + "'" + (y === by ? " selected" : "") + ">" + y + (y === by ? " (current)" : "") + "</option>"; }).join("") + '</select></div><div id="ballot"></div></section>' +
      card("Eligible, not yet nominated", eligibleTable()) +
      card("Rules", '<ul class="notes">' + (H.rules || []).map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("") + "</ul>");
    function draw() {
      var list = (H.ballots[by] || []).filter(function (b) { return b.player; });
      document.getElementById("ballot").innerHTML = list.length ? table("<th>Player</th><th>Owner</th><th>Years</th>" + th("Yrs on ballot", 1) + th("GP", 1) + th("Total", 1) + th("Avg", 1), list.map(function (b) {
        var p = byKey[pkey(b.player)] || {};
        return "<tr><td>" + plink(b.player) + " " + (p.status === "hof" ? statusBadge("hof") : "") + "</td><td>" + mgr(b.owner) + "</td><td>" + esc(b.years) + "</td><td class='n'>" + esc(b.yearsOnBallot || "") +
          "</td><td class='n'>" + fmt(p.gp) + "</td><td class='n strong'>" + fmt(p.t) + "</td><td class='n'>" + fmt1(p.avg) + "</td></tr>";
      })) : '<div class="empty">No nominations recorded.</div>';
    }
    draw();
    document.getElementById("ballot-y").addEventListener("change", function (e) { by = e.target.value; draw(); });
  }
  function eligibleTable() {
    var list = IDX.players.filter(function (p) { return p.status === "eligible" || p.status === "ballot"; }).slice(0, 25);
    if (!list.length) return '<div class="empty">Nobody.</div>';
    return table("<th>Player</th><th>Owner</th><th>Years</th>" + th("GP", 1) + th("Total", 1) + th("Avg", 1), list.map(function (p) {
      return "<tr><td><a href='#/player/" + encodeURIComponent(p.key) + "'>" + esc(p.name) + "</a> " + statusBadge(p.status) + "</td><td>" + mgr(p.owner) + "</td><td>" + yearsText(p.years) + "</td><td class='n'>" + p.gp + "</td><td class='n strong'>" + fmt(p.t) + "</td><td class='n'>" + fmt1(p.avg) + "</td></tr>";
    })) + '<p class="muted" style="font-size:12px;margin:8px 0 0">More than 20 games and 500 total points, career over.</p>';
  }
  function yearsText(ys) { return ys.length ? (ys[0] === ys[ys.length - 1] ? String(ys[0]) : ys[0] + "-" + ys[ys.length - 1]) : ""; }

  // the ballot being voted on (hof.current; the admin's "Start ballot" moves it)
  function currentBallotYear() {
    var H = IDX.hof || {}, years = Object.keys(H.ballots || {}).sort();
    return H.current && (H.ballots || {})[H.current] ? String(H.current) : years[years.length - 1];
  }
  function currentBallot() {
    var y = currentBallotYear(), out = {};
    ((IDX.hof.ballots || {})[y] || []).forEach(function (b) { if (b.player) out[pkey(b.player)] = b; });
    return out;
  }

  function pagePlayers() {
    var sortK = "t", dir = -1, q = "", own = "", stat = "";
    var ballot = currentBallot(), by = currentBallotYear();
    var SUBS = {
      "": "Everyone who’s been rostered, regular season careers",
      ballot: by + " Hall of Fame ballot nominees, with current Hall of Famers for comparison",
      mmOnly: "Players only ever drafted for March Madness: NCAA tournament totals",
    };
    app.innerHTML = '<div class="page-head"><div><h1>Players</h1><div class="sub" id="p-sub"></div></div></div>' +
      '<section class="card"><div class="controls" style="margin-bottom:12px"><input type="search" id="q" placeholder="Search player or school" aria-label="Search">' +
      '<select id="own" aria-label="Owner"><option value="">All owners</option>' + IDX.managers.map(function (m) { return "<option>" + m + "</option>"; }).join("") + "</select>" +
      '<select id="stat" aria-label="Status"><option value="">All players</option><option value="active">Active</option><option value="hof">Hall of Fame</option>' +
      '<option value="ballot">HOF Ballot</option><option value="mmOnly">March Madness only</option></select>' +
      '<span class="muted" id="count" style="font-size:13px"></span></div><div id="ptable"></div></section>';
    var cols = [["name", "Player", 0], ["school", "School", 0], ["years", "Years", 0], ["owner", "Owner", 0], ["gp", "GP", 1],
      ["pts", "PTS", 1], ["reb", "REB", 1], ["ast", "AST", 1], ["stl", "STL", 1], ["blk", "BLK", 1], ["t", "Total", 1], ["avg", "Avg", 1], ["rings", "Rings", 1]];
    // March Madness-only players have no regular season: show tournament totals instead
    function line(p) {
      if (p.status !== "mmOnly") return p;
      var s = [0, 0, 0, 0, 0], gp = 0;
      p.mm.forEach(function (x) { s = add(s, x.s); gp += x.gp; });
      var t = sum(s);
      return { gp: gp, s: s, t: t, avg: gp ? t / gp : 0, years: p.mm.map(function (x) { return x.year; }), rings: 0, owner: p.owner };
    }
    function v(p, k) {
      var l = line(p), i = STATS.indexOf(k);
      if (i >= 0) return l.s[i];
      if (k === "years") return l.years[0] || 0;
      if (k in l) return l[k] == null ? "" : l[k];
      return p[k] == null ? "" : p[k];
    }
    function tag(p) {
      var b = ballot[p.key];
      if (stat === "ballot" && b) return '<span class="badge">ballot' + (b.yearsOnBallot ? " &middot; yr " + Number(b.yearsOnBallot) : "") + "</span>";
      return p.status === "hof" || p.status === "active" ? statusBadge(p.status) : "";
    }
    function draw() {
      document.getElementById("p-sub").textContent = SUBS[stat] || SUBS[""];
      var ql = q.toLowerCase();
      var list = IDX.players.filter(function (p) {
        if (own && p.owners.indexOf(own) < 0) return false;
        if (stat === "mmOnly") { if (p.status !== "mmOnly") return false; }
        else if (p.status === "mmOnly") return false;
        else if (stat === "ballot") { if (!ballot[p.key] && p.status !== "hof") return false; }
        else if (stat && p.status !== stat) return false;
        return !ql || p.name.toLowerCase().indexOf(ql) >= 0 || (p.schools || []).concat([p.school]).join(" ").toLowerCase().indexOf(ql) >= 0;
      }).sort(function (a, b) {
        var x = v(a, sortK), y = v(b, sortK);
        return (typeof x === "string" ? x.localeCompare(y) : x - y) * dir;
      });
      document.getElementById("count").textContent = list.length + " players" +
        (stat === "ballot" ? " (" + list.filter(function (p) { return ballot[p.key]; }).length + " on the " + by + " ballot)" : "");
      var head = cols.map(function (c) {
        return '<th class="sortable ' + (c[2] ? "n " : "") + (c[0] === sortK ? "sorted" : "") + '" data-k="' + c[0] + '">' + c[1] + (c[0] === sortK ? (dir < 0 ? " &darr;" : " &uarr;") : "") + "</th>";
      }).join("");
      var rows = list.map(function (p) {
        var l = line(p);
        return "<tr" + (stat === "ballot" && p.status === "hof" ? " class='nc'" : "") + "><td><a href='#/player/" + encodeURIComponent(p.key) + "'>" + esc(p.name) + "</a> " + tag(p) + "</td><td>" +
          (p.schools && p.schools.length ? p.schools : [p.school]).filter(Boolean).map(slink).join(" / ") +
          "</td><td>" + yearsText(l.years) + "</td><td>" + mgr(l.owner) + "</td><td class='n'>" + l.gp + "</td>" + statCells(l.s) +
          "<td class='n strong'>" + fmt(l.t) + "</td><td class='n'>" + fmt1(l.avg) + "</td><td class='n'>" + (l.rings || "") + "</td></tr>";
      });
      var el = document.getElementById("ptable");
      el.innerHTML = table(head, rows);
      el.querySelectorAll("th.sortable").forEach(function (h) {
        h.addEventListener("click", function () {
          var k = h.getAttribute("data-k");
          if (k === sortK) dir = -dir; else { sortK = k; dir = ["name", "school", "owner"].indexOf(k) >= 0 ? 1 : -1; }
          draw();
        });
      });
    }
    draw();
    document.getElementById("q").addEventListener("input", function (e) { q = e.target.value; draw(); });
    document.getElementById("own").addEventListener("change", function (e) { own = e.target.value; draw(); });
    document.getElementById("stat").addEventListener("change", function (e) { stat = e.target.value; draw(); });
  }

  function pagePlayer(key) {
    var p = IDX.players.filter(function (x) { return x.key === key; })[0];
    if (!p) return notFound("Player not found.");
    var html = '<div class="page-head"><div><div class="crumbs"><a href="#/players">Players</a></div><h1>' + esc(p.name) + " " + statusBadge(p.status) + "</h1>" +
      '<div class="sub">' + (p.schools && p.schools.length ? p.schools : [p.school]).filter(Boolean).map(slink).join(" &rarr; ") + (p.school ? " &middot; " : "") + (p.years.length ? yearsText(p.years) : "March Madness only") + " &middot; " + p.owners.map(mgr).join(", ") + "</div></div></div>";
    if (p.status === "mmOnly") {
      var mt = p.mm.reduce(function (a, s) { return a + s.t; }, 0);
      html += '<div class="tiles">' + tile("March Madness games", fmt(p.mm.reduce(function (a, s) { return a + s.gp; }, 0)), "") + tile("March Madness total", fmt(mt), "") + "</div>";
      html += card("March Madness", mmTable(p));
      app.innerHTML = html;
      return;
    }
    html += '<div class="tiles">' + tile("Games", fmt(p.gp), p.zero ? p.zero + " zero-point game" + (p.zero > 1 ? "s" : "") : "") + tile("Career total", fmt(p.t), p.s.map(function (v, i) { return fmt(v) + " " + LABEL[STATS[i]].toLowerCase(); }).join(" &middot; ")) +
      tile("Per game", fmt1(p.avg), "") + tile("Rings", String(p.rings || 0), p.rings ? "won the league with this player" : "") + "</div>";
    var sRows = p.seasons.map(function (s) {
      return "<tr><td><a href='#/season/" + s.year + "'>" + seasonLabel(s.year) + "</a></td><td>" + slink(s.school) + "</td><td>" + mgr(s.m) + "</td><td class='n'>" + s.gp + "</td>" + statCells(s.s) + "<td class='n strong'>" + fmt(s.t) + "</td><td class='n'>" + fmt1(s.gp ? s.t / s.gp : 0) + "</td></tr>";
    });
    sRows.push("<tr class='total'><td>Career</td><td></td><td></td><td class='n'>" + p.gp + "</td>" + statCells(p.s) + "<td class='n'>" + fmt(p.t) + "</td><td class='n'>" + fmt1(p.avg) + "</td></tr>");
    html += card("By season", table("<th>Season</th><th>School</th><th>Owner</th>" + th("GP", 1) + statHeads() + th("Total", 1) + th("Avg", 1), sRows));
    if (p.mm && p.mm.length) html += card("March Madness", mmTable(p));
    html += '<section class="card"><div class="card-head"><h2>Game log</h2></div><div id="glog" class="loading">Loading games...</div></section>';
    app.innerHTML = html;
    Promise.all(p.years.map(seasonFile)).then(function (files) {
      var rows = [];
      files.forEach(function (season) {
        season.managers.forEach(function (m) {
          var t = season.teams[m];
          if (!t) return;
          t.games.forEach(function (g, gi) {
            g.forEach(function (r) {
              if (!r.p || pkey(r.p) !== key || r.st === "pending") return;
              var tag = badge(r);
              rows.push("<tr class='" + (r.s ? "" : "nc") + "'><td>" + seasonLabel(season.year) + "</td><td class='n'>" + (gi + 1) + "</td><td>" + mgr(m) + "</td><td class='muted'>" + esc(r.o || "") + "</td>" +
                (r.s ? statCells(r.s) + "<td class='n strong'>" + sum(r.s) + "</td>" : "<td colspan='5' class='muted' style='text-align:center'>" + (r.x ? r.x.join("-") + " (not counted)" : r.st === "dnp" ? "DNP" : "-") + "</td><td></td>") + "<td>" + tag + "</td></tr>");
            });
          });
        });
      });
      var el = document.getElementById("glog");
      el.className = "";
      el.innerHTML = rows.length ? table("<th>Season</th>" + th("Game", 1) + "<th>Owner</th><th>Opp</th>" + statHeads() + th("Tot", 1) + "<th></th>", rows, "box") : '<div class="empty">No games.</div>';
    });
  }

  function mmSchool(name, year) {
    var k = pkey(name, year), p = IDX.players.filter(function (x) { return x.key === k; })[0];
    var e = p && p.mm.filter(function (x) { return x.year === year; })[0];
    return e && e.school;
  }
  // every March Madness pick who played for `school`, newest first
  function schoolMM(school) {
    var out = [];
    IDX.players.forEach(function (p) { p.mm.forEach(function (x) { if (x.school === school) out.push({ p: p, x: x }); }); });
    return out.sort(function (a, b) { return b.x.year - a.x.year || b.x.t - a.x.t; });
  }
  function mmPicksCard(list) {
    return card("March Madness picks (" + list.length + ")", table("<th>Year</th><th>Player</th><th>Owner</th>" + th("GP", 1) + statHeads() + th("Total", 1), list.map(function (o) {
      return "<tr><td><a href='#/mm/" + o.x.year + "'>" + o.x.year + "</a></td><td><a href='#/player/" + encodeURIComponent(o.p.key) + "'>" + esc(o.p.name) + "</a></td><td>" + mgr(o.x.m) +
        "</td><td class='n'>" + o.x.gp + "</td>" + statCells(o.x.s) + "<td class='n strong'>" + fmt(o.x.t) + "</td></tr>";
    })));
  }
  function mmTable(p) {
    return table("<th>Year</th><th>School</th><th>Owner</th>" + th("GP", 1) + statHeads() + th("Total", 1), p.mm.map(function (s) {
      return "<tr><td><a href='#/mm/" + s.year + "'>" + s.year + "</a></td><td>" + slink(s.school) + "</td><td>" + mgr(s.m) + "</td><td class='n'>" + s.gp + "</td>" + statCells(s.s) + "<td class='n strong'>" + fmt(s.t) + "</td></tr>";
    }));
  }

  // ------------------------------------------------------------ Big Ten teams
  // Everything here is per season: a transfer's seasons count for the school
  // he played for that year (index season lines carry their own school).
  function schoolCareers(school) {
    var champ = {};
    IDX.seasons.forEach(function (s) { if (s.champion) champ[s.year] = s.champion; });
    var latest = IDX.seasons[IDX.seasons.length - 1].year;
    return IDX.players.map(function (p) {
      var lines = p.seasons.filter(function (x) { return x.school === school; });
      if (!lines.length) return null;
      var c = { p: p, lines: lines, gp: 0, s: [0, 0, 0, 0, 0], t: 0, owners: [], years: [], rings: 0 };
      lines.forEach(function (x) {
        c.gp += x.gp; c.s = add(c.s, x.s); c.t += x.t;
        if (c.owners.indexOf(x.m) < 0) c.owners.push(x.m);
        if (c.years.indexOf(x.year) < 0) c.years.push(x.year);
        if (x.gp && champ[x.year] === x.m) c.rings++;
      });
      c.avg = c.gp ? c.t / c.gp : 0;
      c.active = p.status === "active" && c.years.indexOf(latest) >= 0;
      c.moved = p.schools && p.schools.length > 1;
      return c;
    }).filter(Boolean).sort(function (a, b) { return b.t - a.t; });
  }
  function pageTeams() {
    var names = {};
    IDX.players.forEach(function (p) { p.seasons.forEach(function (x) { if (x.school) names[x.school] = 1; }); });
    var list = Object.keys(names).map(function (school) {
      var cs = schoolCareers(school), owners = {};
      var b = { school: school, n: cs.length, t: 0, gp: 0, best: cs[0],
        hof: cs.filter(function (c) { return c.p.status === "hof"; }).length, active: cs.filter(function (c) { return c.active; }).length };
      cs.forEach(function (c) { b.t += c.t; b.gp += c.gp; c.lines.forEach(function (x) { owners[x.m] = (owners[x.m] || 0) + x.t; }); });
      b.topOwner = Object.keys(owners).sort(function (x, y) { return owners[y] - owners[x]; })[0];
      return b;
    }).sort(function (a, b) { return b.t - a.t; });
    var rows = list.map(function (b, i) {
      return "<tr><td class='rank'>" + (i + 1) + "</td><td class='strong'>" + slink(b.school) + "</td><td class='n'>" + b.n + "</td><td class='n'>" + b.active + "</td><td class='n'>" + b.hof +
        "</td><td class='n'>" + fmt(b.gp) + "</td><td class='n strong'>" + fmt(b.t) + "</td><td class='n'>" + fmt1(b.gp ? b.t / b.gp : 0) + "</td><td><a href='#/player/" + encodeURIComponent(b.best.p.key) + "'>" + esc(b.best.p.name) +
        "</a></td><td>" + mgr(b.topOwner) + "</td></tr>";
    });
    app.innerHTML = '<div class="page-head"><div><h1>Big Ten teams</h1><div class="sub">Fantasy production from each school&rsquo;s drafted players since 2015-16. Transfers count for the school they played for that season.</div></div></div>' +
      card("", table("<th></th><th>School</th>" + th("Players", 1) + th("Active", 1) + th("HOF", 1) + th("GP", 1) + th("Fantasy pts", 1) + th("Avg", 1) + "<th>Best player</th><th>Top owner</th>", rows));
  }

  function pageTeam(school) {
    var cs = schoolCareers(school), mmc = schoolMM(school);
    if (!cs.length && !mmc.length) return notFound("No drafted players from " + school + ".");
    if (!cs.length) {
      var tot = mmc.reduce(function (a, o) { return a + o.x.t; }, 0);
      app.innerHTML = '<div class="page-head"><div><div class="crumbs"><a href="#/mm">March Madness</a></div><h1 style="display:flex;align-items:center;gap:12px">' + logo(school, 40) + esc(school) +
        '</h1><div class="sub">' + mmc.length + " March Madness pick" + (mmc.length === 1 ? "" : "s") + " &middot; " + fmt(tot) + " fantasy points</div></div></div>" + mmPicksCard(mmc);
      return;
    }
    var t = 0, gp = 0, s = [0, 0, 0, 0, 0], owners = {};
    cs.forEach(function (c) {
      t += c.t; gp += c.gp; s = add(s, c.s);
      c.lines.forEach(function (x) { owners[x.m] = (owners[x.m] || 0) + x.t; });
    });
    var html = '<div class="page-head"><div><div class="crumbs"><a href="#/teams">Teams</a></div><h1 style="display:flex;align-items:center;gap:12px">' + logo(school, 40) + esc(school) + '</h1><div class="sub">' + cs.length + " drafted players</div></div></div>";
    html += '<div class="tiles">' + tile("Fantasy points", fmt(t), fmt(gp) + " games &middot; " + fmt1(gp ? t / gp : 0) + " per game") +
      tile("Best player", '<a href="#/player/' + encodeURIComponent(cs[0].p.key) + '">' + esc(cs[0].p.name) + "</a>", fmt(cs[0].t) + " pts at " + esc(school)) +
      tile("Hall of Famers", String(cs.filter(function (c) { return c.p.status === "hof"; }).length), "") +
      tile("Active", String(cs.filter(function (c) { return c.active; }).length), "on a current roster") + "</div>";
    var rows = cs.map(function (c) {
      var p = c.p;
      var other = c.moved ? ' <span class="muted" style="font-size:12px" title="Transferred">also ' + p.schools.filter(function (x) { return x !== school; }).map(slink).join(", ") + "</span>" : "";
      return "<tr><td><a href='#/player/" + encodeURIComponent(p.key) + "'>" + esc(p.name) + "</a> " + (c.active ? statusBadge("active") : p.status === "hof" ? statusBadge("hof") : "") + other + "</td><td>" + yearsText(c.years) +
        "</td><td>" + c.owners.map(mgr).join(" ") + "</td><td class='n'>" + c.gp + "</td>" + statCells(c.s) + "<td class='n strong'>" + fmt(c.t) + "</td><td class='n'>" + fmt1(c.avg) + "</td><td class='n'>" + (c.rings || "") + "</td></tr>";
    });
    rows.push("<tr class='total'><td>Total</td><td></td><td></td><td class='n'>" + fmt(gp) + "</td>" + statCells(s) + "<td class='n'>" + fmt(t) + "</td><td class='n'>" + fmt1(gp ? t / gp : 0) + "</td><td></td></tr>");
    html += card("Players", table("<th>Player</th><th>Years</th><th>Owner</th>" + th("GP", 1) + statHeads() + th("Total", 1) + th("Avg", 1) + th("Rings", 1), rows));
    var seasons = {};
    cs.forEach(function (c) { c.lines.forEach(function (x) { (seasons[x.year] = seasons[x.year] || []).push({ p: c.p, x: x }); }); });
    var sRows = Object.keys(seasons).sort().reverse().map(function (y) {
      var list = seasons[y].sort(function (a, b) { return b.x.t - a.x.t; });
      return "<tr><td><a href='#/season/" + y + "'>" + seasonLabel(Number(y)) + "</a></td><td class='n strong'>" + fmt(list.reduce(function (a, o) { return a + o.x.t; }, 0)) + "</td><td style='white-space:normal'>" +
        list.map(function (o) { return sw(o.x.m) + " <a href='#/player/" + encodeURIComponent(o.p.key) + "'>" + esc(o.p.name) + "</a> <span class='muted'>" + fmt(o.x.t) + "</span>"; }).join(" &nbsp; ") + "</td></tr>";
    });
    var oRows = Object.keys(owners).sort(function (a, b) { return owners[b] - owners[a]; }).map(function (m) {
      return "<tr><td>" + mgr(m) + "</td><td class='n strong'>" + fmt(owners[m]) + "</td></tr>";
    });
    html += '<div class="grid two">' + card("By season", table("<th>Season</th>" + th("Pts", 1) + "<th>Players</th>", sRows)) + card("Points by owner", table("<th>Owner</th>" + th("Fantasy pts", 1), oRows)) + "</div>";
    if (mmc.length) html += mmPicksCard(mmc);
    app.innerHTML = html;
  }

  function pageManager(m) {
    if (IDX.managers.indexOf(m) < 0) return notFound();
    var a = IDX.alltime.filter(function (x) { return x.m === m; })[0];
    var seasons = IDX.seasons.map(function (s) {
      var r = s.standings.filter(function (x) { return x.m === m; })[0];
      return r ? { s: s, r: r } : null;
    }).filter(Boolean);
    var best = seasons.filter(function (x) { return x.s.status === "final"; }).sort(function (x, y) { return y.r.score - x.r.score; })[0];
    var html = '<div class="page-head"><div><h1 style="display:flex;align-items:center;gap:10px"><span class="sw" style="width:18px;height:18px;border-radius:5px;background:' + mcolor(m) + '"></span>' + esc(m) + "</h1>" +
      '<div class="sub">' + a.seasons + " seasons</div></div></div>";
    html += '<div class="tiles">' + tile("Titles", String(a.titles.length), a.titles.map(seasonLabel).join(", ")) + tile("March Madness titles", String(a.mmTitles.length), a.mmTitles.join(", ")) +
      tile("All-time score", fmt(a.t), fmt1(a.gp ? a.t / a.gp : 0) + " per player-game") + (best ? tile("Best season", fmt(best.r.score), best.s.label) : "") + "</div>";
    html += card("Season by season", table("<th>Season</th><th>Finish</th>" + th("Score", 1) + statHeads() + th("Avg", 1), seasons.slice().reverse().map(function (x) {
      return "<tr><td><a href='#/season/" + x.s.year + "'>" + esc(x.s.label) + "</a></td><td>" + (x.s.status === "final" ? (x.r.place === 1 ? '<span class="trophy">&#9733;</span> ' : "") + ord(x.r.place) : '<span class="badge live">live</span> ' + (x.s.standings.some(function (r) { return r.score; }) ? ord(x.r.place) : "")) +
        "</td><td class='n strong'>" + fmt(x.r.score) + "</td>" + statCells(x.r.stats) + "<td class='n'>" + fmt1(x.r.avg) + "</td></tr>";
    })));
    var tops = IDX.players.map(function (p) {
      var gp = 0, t = 0, ys = [];
      p.seasons.forEach(function (s) { if (s.m === m) { gp += s.gp; t += s.t; ys.push(s.year); } });
      return { p: p, gp: gp, t: t, ys: ys };
    }).filter(function (x) { return x.gp; }).sort(function (x, y) { return y.t - x.t; }).slice(0, 15);
    html += '<div class="grid two">' + card("Best players for " + esc(m), table("<th></th><th>Player</th><th>Years</th>" + th("GP", 1) + th("Total", 1), tops.map(function (x, i) {
      return "<tr><td class='rank'>" + (i + 1) + "</td><td><a href='#/player/" + encodeURIComponent(x.p.key) + "'>" + esc(x.p.name) + "</a></td><td>" + yearsText(x.ys) + "</td><td class='n'>" + x.gp + "</td><td class='n strong'>" + fmt(x.t) + "</td></tr>";
    }))) + card("March Madness", table("<th>Year</th><th>Finish</th>" + th("Score", 1), IDX.mm.slice().reverse().filter(function (s) { return s.status !== "cancelled"; }).map(function (s) {
      var r = s.standings.filter(function (x) { return x.m === m; })[0];
      return r ? "<tr><td><a href='#/mm/" + s.year + "'>" + s.year + "</a></td><td>" + (r.place === 1 && s.status === "final" ? '<span class="trophy">&#9733;</span> ' : "") + ord(r.place) + "</td><td class='n'>" + fmt(r.score) + "</td></tr>" : "";
    }))) + "</div>";
    app.innerHTML = html;
  }

  function notFound(msg) {
    app.innerHTML = '<div class="empty" style="padding:60px 0">' + esc(msg || "Page not found.") + ' <a href="#/">Back to standings</a></div>';
  }

  // ------------------------------------------------------------ quiz
  // Sporcle-style: name every player ever rostered in a regular season.
  // A full name or a last name counts (a shared last name fills in every
  // match); typos are forgiven on Enter. Progress is kept while the page is
  // open (switching tabs on the site keeps it), not across reloads.
  var QUIZ = null;
  function squash(s) { return normName(s).replace(/ /g, ""); }
  // edit distance, adjacent swaps counting as one
  function editDist(a, b) {
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (j = 0; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) {
      for (j = 1; j <= b.length; j++) {
        var c = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }
  function typoAllowance(s) { return s.length >= 9 ? 2 : s.length >= 5 ? 1 : 0; }
  function quizState() {
    if (QUIZ) return QUIZ;
    var aliasOf = {};
    Object.keys(IDX.aliases || {}).forEach(function (k) { (aliasOf[IDX.aliases[k]] = aliasOf[IDX.aliases[k]] || []).push(k); });
    var players = IDX.players.filter(function (p) { return p.years && p.years.length; }).map(function (p) {
      var full = squash(p.name), rest = p.name.split(" ").slice(1).join(" ");
      return { p: p, full: [full].concat((aliasOf[p.key] || []).map(squash)), last: squash(rest) || full };
    });
    players.sort(function (a, b) { return a.p.name.split(" ").slice(-1)[0].localeCompare(b.p.name.split(" ").slice(-1)[0]) || a.p.name.localeCompare(b.p.name); });
    var board = false;
    try { board = !!localStorage.getItem("quizBoard"); } catch (e) { /* private mode */ }
    QUIZ = { players: players, found: {}, order: [], gaveUp: false, board: board, sortK: "t", dir: -1 };
    return QUIZ;
  }
  // exact matches (full or last name) among players not yet found
  function quizExact(q, g) {
    return q.players.filter(function (x) { return !q.found[x.p.key] && (x.last === g || x.full.indexOf(g) >= 0); });
  }
  // closest misspelling within the allowance; every player tied at that distance
  function quizFuzzy(q, g) {
    var best = Infinity, hits = [];
    q.players.forEach(function (x) {
      var cands = x.full.concat([x.last]), d = Infinity;
      cands.forEach(function (c) { if (Math.abs(c.length - g.length) <= 2) d = Math.min(d, editDist(g, c)); });
      if (d > typoAllowance(g)) return;
      if (d < best) { best = d; hits = [x]; } else if (d === best) hits.push(x);
    });
    return hits;  // may include players already found: then it's a repeat, not a miss
  }
  // still typing? ("Black" on the way to "Blackmon", "Tyson" to "Tyson Walker")
  function quizMaybeLonger(q, g) {
    var longer = function (c) { return c.length > g.length && c.indexOf(g) === 0; };
    return q.players.some(function (x) { return !q.found[x.p.key] && (longer(x.last) || x.full.some(longer)); });
  }

  function pageQuiz() {
    var q = quizState();
    var total = q.players.length;
    app.innerHTML = '<div class="quiz-layout"><div class="page-head"><div><h1>Name every league player</h1><div class="sub">All ' + total +
      " players ever rostered in a regular season since 2015-16. Last names count (a shared last name fills in every match), and close spellings count when you press Enter. If a name doesn&rsquo;t fill in as you type, press Enter.</div></div></div>" +
      '<section class="card quiz-bar"><form id="qz-form" autocomplete="off"><input id="qz-in" type="text" placeholder="Type a player&rsquo;s name" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go">' +
      '<button type="submit" class="btn">Enter</button></form><div class="quiz-meta"><span class="quiz-count" id="qz-count"></span><span id="qz-msg" class="muted"></span>' +
      '<label class="quiz-toggle"><input type="checkbox" id="qz-board"' + (q.board ? " checked" : "") + "> Stats leaderboard</label>" +
      '<span class="quiz-actions"><button type="button" class="btn ghost" id="qz-giveup">Give up</button><button type="button" class="btn ghost" id="qz-reset">Start over</button></span></div></section>' +
      '<aside class="card quiz-board"><div class="card-head"><h2>Career leaderboard</h2><span class="muted" style="font-size:13px">Names show once you get them</span></div><div id="qz-board-tbl"></div></aside>' +
      '<div class="quiz-rest"><div class="grid two"><section class="card"><div class="card-head"><h2>By owner</h2></div><div id="qz-owners"></div></section>' +
      '<section class="card"><div class="card-head"><h2>By season</h2></div><div id="qz-seasons" class="quiz-seasons"></div></section></div>' +
      '<section class="card"><div class="card-head"><h2>By school</h2><span class="muted" style="font-size:13px">Players who transferred count for both schools; players owned by more than one manager count for each.</span></div><div id="qz-schools" class="quiz-schools"></div></section></div></div>';
    var boxEl = document.getElementById("qz-board");
    function showBoard() {
      app.classList.toggle("quiz-with-board", q.board);
      try { localStorage.setItem("quizBoard", q.board ? "1" : ""); } catch (e) { /* private mode */ }
    }
    boxEl.addEventListener("change", function () { q.board = boxEl.checked; showBoard(); draw([]); });
    showBoard();
    var input = document.getElementById("qz-in"), msg = document.getElementById("qz-msg"), msgT;
    function say(text, cls) {
      clearTimeout(msgT);
      msg.textContent = text; msg.className = cls || "muted";
      msgT = setTimeout(function () { msg.textContent = ""; }, 2500);
    }
    function take(hits) {
      hits.forEach(function (x) { q.found[x.p.key] = 1; q.order.push(x.p.key); });
      input.value = "";
      say(hits.map(function (x) { return x.p.name; }).join(", "), "quiz-ok");
      draw(hits.map(function (x) { return x.p.key; }));
    }
    input.addEventListener("input", function () {
      if (q.gaveUp) return;
      var g = squash(input.value);
      if (g.length < 2) return;
      var hits = quizExact(q, g);
      if (hits.length && !quizMaybeLonger(q, g)) take(hits);
    });
    document.getElementById("qz-form").addEventListener("submit", function (e) {
      e.preventDefault();
      if (q.gaveUp) return;
      var g = squash(input.value);
      if (!g) return;
      var hits = quizExact(q, g);
      if (!hits.length) {
        var fz = quizFuzzy(q, g);
        hits = fz.filter(function (x) { return !q.found[x.p.key]; });
        if (!hits.length && fz.length) { input.value = ""; return say("Already got " + fz.map(function (x) { return x.p.name; }).join(", ")); }
      }
      if (hits.length) take(hits);
      else { say("No match for “" + input.value.trim() + "”", "quiz-no"); input.select(); }
    });
    document.getElementById("qz-giveup").addEventListener("click", function () {
      if (q.gaveUp || !confirm("Give up and show every player you missed?")) return;
      q.gaveUp = true;
      draw([]);
    });
    document.getElementById("qz-reset").addEventListener("click", function () {
      if (q.order.length && !confirm("Clear all " + q.order.length + " guesses and start over?")) return;
      q.found = {}; q.order = []; q.gaveUp = false;
      input.value = "";
      draw([]);
      input.focus();
    });
    draw([]);
    input.focus();

    function draw(fresh) {
      var isNew = {};
      fresh.forEach(function (k) { isNew[k] = 1; });
      var got = q.order.length;
      document.getElementById("qz-count").innerHTML = "<b>" + got + "</b> / " + total + (q.gaveUp ? ' <span class="badge">gave up</span>' : got === total ? ' <span class="badge live">all found</span>' : "");
      input.disabled = q.gaveUp || got === total;
      document.getElementById("qz-giveup").disabled = q.gaveUp || got === total;
      function tally(keyFn) {
        var t = {};
        q.players.forEach(function (x) {
          keyFn(x.p).forEach(function (k) {
            var r = t[k] = t[k] || { n: 0, got: 0, list: [] };
            r.n++; r.list.push(x);
            if (q.found[x.p.key]) r.got++;
          });
        });
        return t;
      }
      function bar(got, n, color) {
        return '<div class="bar-track"><div class="bar-fill" style="width:' + Math.round(100 * got / n) + "%;background:" + (color || "var(--accent-2, var(--link))") + '"></div></div>';
      }
      function left(r) { return r.got === r.n ? '<span class="quiz-done">✓</span>' : '<span class="muted">' + (r.n - r.got) + " left</span>"; }

      var owners = tally(function (p) { return p.owners; });
      document.getElementById("qz-owners").innerHTML = table("<th>Owner</th>" + th("Found", 1) + "<th></th><th></th>", IDX.managers.filter(function (m) { return owners[m]; }).map(function (m) {
        var r = owners[m];
        return "<tr><td>" + mgr(m) + "</td><td class='n'>" + r.got + " / " + r.n + "</td><td style='width:40%'>" + bar(r.got, r.n, mcolor(m)) + "</td><td class='n'>" + left(r) + "</td></tr>";
      }));

      var seasons = tally(function (p) { return p.years; });
      document.getElementById("qz-seasons").innerHTML = Object.keys(seasons).sort().map(function (y) {
        var r = seasons[y];
        return '<div class="quiz-season' + (r.got === r.n ? " done" : "") + '"><div class="lbl">' + esc(seasonLabel(Number(y))) + '</div><div class="num">' + r.got + "/" + r.n + "</div>" + bar(r.got, r.n) + "</div>";
      }).join("");

      var schools = tally(function (p) { return p.schools; });
      document.getElementById("qz-schools").innerHTML = Object.keys(schools).sort().map(function (s) {
        var r = schools[s];
        // found names stack at the top so the blanks don't give away alphabetical position
        var list = q.gaveUp ? r.list : r.list.filter(function (x) { return q.found[x.p.key]; }).concat(r.list.filter(function (x) { return !q.found[x.p.key]; }));
        var names = list.map(function (x) {
          if (q.found[x.p.key]) return '<li class="' + (isNew[x.p.key] ? "new" : "") + '">' + plink(x.p.name) + "</li>";
          return q.gaveUp ? '<li class="missed">' + plink(x.p.name) + "</li>" : '<li class="blank"></li>';
        }).join("");
        return '<div class="quiz-school' + (r.got === r.n ? " done" : "") + '"><div class="qs-head">' + logo(s, 18) + "<b>" + esc(s) + '</b><span class="n">' + r.got + "/" + r.n + "</span>" + left(r) + "</div>" +
          bar(r.got, r.n) + "<ul>" + names + "</ul></div>";
      }).join("");

      if (q.board) drawBoard(isNew);
    }

    // every player's regular-season career line; names stay blurred until found.
    // Nothing here links anywhere (team and manager pages would give names away).
    function drawBoard(isNew) {
      var cols = [["name", "Player", 0], ["school", "School", 0], ["years", "Years", 0], ["owner", "Owner", 0], ["gp", "GP", 1],
        ["pts", "PTS", 1], ["reb", "REB", 1], ["ast", "AST", 1], ["stl", "STL", 1], ["blk", "BLK", 1], ["t", "Total", 1], ["avg", "Avg", 1]];
      function v(p, k) {
        var i = STATS.indexOf(k);
        if (i >= 0) return p.s[i];
        if (k === "name") return q.found[p.key] || q.gaveUp ? p.name : "~";  // hidden names sort last
        if (k === "school") return (p.schools && p.schools[0]) || p.school || "";
        if (k === "years") return p.years[0];
        return p[k] == null ? "" : p[k];
      }
      // stand-in letters the same length as the name, so nothing real sits under the blur
      function hidden(name) {
        return '<span class="quiz-blur" aria-label="hidden">' + name.split(" ").map(function (w) { return "nnnnnnnnnn".slice(0, Math.min(Math.max(w.length, 2), 10)); }).join(" ") + "</span>";
      }
      var list = q.players.map(function (x) { return x.p; }).sort(function (a, b) {
        var x = v(a, q.sortK), y = v(b, q.sortK);
        return (typeof x === "string" ? x.localeCompare(y) : x - y) * q.dir || b.t - a.t;
      });
      var head = '<th class="n">#</th>' + cols.map(function (c) {
        return '<th class="sortable ' + (c[2] ? "n " : "") + (c[0] === q.sortK ? "sorted" : "") + '" data-k="' + c[0] + '">' + c[1] + (c[0] === q.sortK ? (q.dir < 0 ? " &darr;" : " &uarr;") : "") + "</th>";
      }).join("");
      var rows = list.map(function (p, i) {
        var got = q.found[p.key], name = got ? plink(p.name) : q.gaveUp ? '<span class="quiz-missed">' + esc(p.name) + "</span>" : hidden(p.name);
        var schools = (p.schools && p.schools.length ? p.schools : [p.school]).filter(Boolean);
        return '<tr class="' + (isNew[p.key] ? "new" : got ? "got" : "") + '"><td class="n rank">' + (i + 1) + "</td><td>" + name + "</td><td>" +
          schools.map(function (s) { return '<span class="quiz-sch">' + logo(s) + esc(s) + "</span>"; }).join(" / ") + "</td><td>" + yearsText(p.years) + "</td><td class='own'>" +
          p.owners.map(function (m) { return '<span class="mgr">' + sw(m) + "<span>" + esc(m) + "</span></span>"; }).join(" ") + "</td><td class='n'>" + p.gp + "</td>" +
          statCells(p.s) + "<td class='n strong'>" + fmt(p.t) + "</td><td class='n'>" + fmt1(p.avg) + "</td></tr>";
      });
      var el = document.getElementById("qz-board-tbl");
      el.innerHTML = table(head, rows, "quiz-board-tbl");
      el.querySelectorAll("th.sortable").forEach(function (h) {
        h.addEventListener("click", function () {
          var k = h.getAttribute("data-k");
          if (k === q.sortK) q.dir = -q.dir; else { q.sortK = k; q.dir = ["name", "school", "owner", "years"].indexOf(k) >= 0 ? 1 : -1; }
          drawBoard({});
        });
      });
    }
  }

  // ------------------------------------------------------------ secret santa
  // Hidden page (#/santa, not in the nav): 15 presents under a tree, each a
  // random retired league player. Which player is in which box, and which
  // boxes are open, is kept per browser so a reload doesn't rewrap them.
  var SANTA_N = 15;
  // left %, bottom %, width %, height/width; listed back to front
  var GIFT_SPOTS = [[25, 17, 8, 0.8], [33, 18.5, 7, 1.1], [61, 18.5, 7, 0.9], [68, 17, 9, 0.75], [43, 19.5, 6, 1], [52, 19.5, 6.5, 0.8],
    [7, 9, 11, 0.7], [19, 8, 9, 1.05], [36, 8, 11, 0.75], [50, 7.5, 10, 0.95], [63, 8, 11, 0.7], [77, 9, 10, 0.9],
    [13, 1, 12, 0.72], [42, 0.5, 13, 0.62], [70, 1, 12, 0.8]];
  var GIFT_COLORS = [["#c62828", "#f2c14e"], ["#1e7a46", "#f4f1ea"], ["#2a5db0", "#f2c14e"], ["#f4f1ea", "#c62828"], ["#7b3fa0", "#f4f1ea"],
    ["#d9822b", "#1e7a46"], ["#0f6e6e", "#f4f1ea"], ["#b0173c", "#f4f1ea"], ["#f2c14e", "#c62828"], ["#24395f", "#d9d9d9"]];
  // Grades go by career FP per game (max = upper bound). Each player always
  // gets the same gift (picked from his grade by a hash of his key); the quip
  // comes from that gift's lines plus the grade's.
  // Tokens: {name} {last} {avg} {gp} {final} (his last league season).
  var GRADES = [
    { id: "empty", max: 0, name: "Empty box", quips: [], gifts: [
      { label: "An empty box", quips: [
        "{name} made a roster but never logged a single fantasy game. You unwrapped an empty box, which is still more than he ever gave his owner.",
        "Shake it all you want. There’s nothing in here. {last} never played a counted game." ] },
      { label: "Just the wrapping paper", quips: [
        "You got the paper. That’s it. {name} never played a counted game, so Santa kept the gift and handed you the trash." ] },
      { label: "An IOU from Santa", quips: [
        "A handwritten IOU. {name} was rostered but never played a counted game, and Santa is not good for it." ] } ] },
    { id: "coal", max: 12, name: "Naughty, naughty", quips: [
      "Check the receipt. Oh wait, there isn’t one. Nobody is taking this back." ], gifts: [
      { label: "Lump of coal", quips: [
        "{avg} fantasy points a night. Santa didn’t even wrap this one, he just left the soot on it.",
        "Somebody was naughty. {avg} per game is technically a gift, the same way coal is technically fuel.",
        "This is a lump of coal with a jersey number. At least coal keeps you warm." ] },
      { label: "A bag of reindeer droppings", quips: [
        "Rudolph had a big Christmas Eve. So did Santa’s scouting department, apparently. {avg} a night." ] },
      { label: "A participation trophy", quips: [
        "{avg} fantasy points a night. Everybody gets one of these. Even him." ] } ] },
    { id: "naughty", max: 15, name: "Naughty list", quips: [
      "Santa checked his list twice. You’re on the other one." ], gifts: [
      { label: "Fruitcake", quips: [
        "Dense, nobody wants it, and it’s been passed around the league for years. {avg} a night.",
        "Fruitcake lasts forever. So did every wait for {last} to have a good game." ] },
      { label: "An expired gift card", quips: [
        "It’s a gift card. It expired in {final}, right around when {last} did." ] },
      { label: "A single sock", quips: [
        "One sock. Where’s the other one? Same place as {last}’s jump shot." ] },
      { label: "A dollar-store candy cane", quips: [
        "Slightly stale, a little sticky, {avg} fantasy points a night. Santa shopped at the Dollar Tree this year." ] } ] },
    { id: "sweater", max: 18, name: "It’s the thought that counts", quips: [
      "It’s the thought that counts, and not a lot of thought went into this one." ], gifts: [
      { label: "Ugly Christmas sweater", quips: [
        "Itchy, unflattering, and you’ll only pull it out once a year. {avg} fantasy points a night.",
        "Grandma tried. {last} tried. Neither of them really got there." ] },
      { label: "Tube socks", quips: [
        "Like getting socks: technically you needed them, but nobody wanted them." ] },
      { label: "A clip-on tie", quips: [
        "You’ll wear it once, to a work thing, and forget you own it. {avg} a night." ] },
      { label: "A Chia Pet", quips: [
        "Ch-ch-ch-chia! Takes forever to grow and never looks like the picture on the box. Classic {last}." ] } ] },
    { id: "stocking", max: 20, name: "Stocking stuffer", quips: [
      "Not bad for something that fit in a stocking." ], gifts: [
      { label: "A scratch-off ticket", quips: [
        "You scratched it. You won two bucks. {avg} a night is about that same feeling." ] },
      { label: "A Yankee Candle", quips: [
        "Smells like Balsam &amp; Cedar and mild disappointment. Burned for {gp} games." ] },
      { label: "A Bath &amp; Body Works set", quips: [
        "Every year somebody gets one. This year it’s you, and it’s {last}." ] },
      { label: "Christmas pajamas", quips: [
        "Matching family pajamas. Cozy, harmless, not winning you anything." ] } ] },
    { id: "card", max: 22, name: "Gift card", quips: [
      "The kind of gift you say “oh, nice” about and mean about 60%." ], gifts: [
      { label: "Applebee’s gift card", quips: [
        "Perfectly fine. Nobody’s posting about it, but you’ll use it eventually.",
        "{avg} fantasy points a night: useful, forgettable, regifted by February." ] },
      { label: "Olive Garden gift card", quips: [
        "Unlimited breadsticks, limited upside. {avg} a night." ] },
      { label: "A Costco rotisserie chicken", quips: [
        "Cheap, always there, and nobody has ever been excited about it. That’s {last}." ] },
      { label: "A $25 Amazon gift card", quips: [
        "Solid role player. Santa found him in the clearance aisle, but he works." ] } ] },
    { id: "nice", max: 24, name: "Nice list", quips: [
      "Nice. Somebody in the North Pole did their homework." ], gifts: [
      { label: "A Stanley cup", quips: [
        "Everybody wanted one a couple of years ago, and it still holds up. {avg} a night." ] },
      { label: "A heated blanket", quips: [
        "Warm, dependable, and you’ll use it every night of the season." ] },
      { label: "An air fryer", quips: [
        "Not flashy, but you’ll be shocked how often you use it. A solid {avg} a night." ] },
      { label: "A Bluetooth speaker", quips: [
        "Shows up, makes some noise, gets the job done." ] } ] },
    { id: "verynice", max: 26, name: "Very nice list", quips: [
      "Not the top item on your list, but Santa definitely read the list." ], gifts: [
      { label: "New AirPods", quips: [
        "Now we’re talking. {avg} a night is a gift you actually keep.",
        "A starter every night. No gift receipt needed: you’re not returning this." ] },
      { label: "A Yeti cooler", quips: [
        "Built to last and keeps producing. {avg} a night, every night." ] },
      { label: "A Ninja Creami", quips: [
        "The gift you didn’t know you wanted until it was in your lineup." ] },
      { label: "A Nintendo Switch", quips: [
        "Fun, reliable, and everybody in the house wants a turn." ] } ] },
    { id: "big", max: 28, name: "Big ticket", quips: [
      "Someone’s been very good this year." ], gifts: [
      { label: "A PS5", quips: [
        "This is the gift you show off at the family party.",
        "This is the one you save to open last on purpose." ] },
      { label: "A 75-inch TV", quips: [
        "Santa had to back the sleigh up to the front door for this one. {avg} a night." ] },
      { label: "A Peloton", quips: [
        "Expensive, impressive, and it actually gets used. Rare combo." ] },
      { label: "New golf clubs", quips: [
        "New driver, new irons, {avg} fantasy points a night. Your buddies are jealous." ] } ] },
    { id: "jackpot", max: 30, name: "Jackpot", quips: [
      "The other managers are going to want to see the receipt on this one." ], gifts: [
      { label: "Courtside seats", quips: [
        "Courtside. You can hear the coaches yell. {avg} a night, up close." ] },
      { label: "A puppy with a bow on it", quips: [
        "A puppy in a box with a bow on top. Everybody in the room just lost it. That’s what {avg} a night does." ] },
      { label: "A week in Cabo", quips: [
        "Wheels up. {avg} fantasy points a night is a vacation for your lineup." ] },
      { label: "A sleigh upgrade", quips: [
        "Absolute sleigh. {avg} a night has the rest of the league checking the naughty list." ] } ] },
    { id: "legend", max: Infinity, name: "Legendary", quips: [
      "{avg} fantasy points a night. Santa pulled him out of his own starting lineup to give him to you.",
      "Every other gift under this tree just got worse by comparison.",
      "Merry Christmas, you lucky dog. This is the one everybody wanted." ], gifts: [
      { label: "Red Ryder BB gun", quips: [
        "The official Red Ryder carbine action 200-shot range model air rifle of fantasy players. You’ll shoot your eye out." ] },
      { label: "The leg lamp", quips: [
        "It’s a major award! Put it in the front window so the whole league can see it. {avg} a night." ] },
      { label: "A Lexus with a giant bow", quips: [
        "You walked outside and it was in the driveway with a bow on top. {avg} a night. A December to Remember." ] } ] },
  ];
  // one-off gifts by player key; "best" is whoever has the most career FP
  var SANTA_SPECIAL = {
    "lg gill": { label: "Buyer’s remorse", quips: [
      "This one seemed a lot better when you bought it. {name} was drafted in {final} and never played a single counted game.",
      "It looked great in the store. Then you got it home and {name} never logged a counted fantasy game." ] },
    best: { label: "A rubber ass", quips: [
      "{name}: the most career fantasy points in league history, {total} of them. And Santa got you a rubber ass. Merry Christmas. Don’t ask questions.",
      "The greatest player this league has ever seen, and the gift is a rubber ass. {total} career fantasy points. Squeeze it with pride." ] },
  };
  function santaGrade(p) {
    var i = 0;
    if (p.gp) for (i = 1; i < GRADES.length - 1 && p.avg >= GRADES[i].max; i++);
    var gr = GRADES[i], h = 0;
    for (var k = 0; k < p.key.length; k++) h = (h * 31 + p.key.charCodeAt(k)) % 100003;
    var best = santaPool().reduce(function (a, b) { return b.t > a.t ? b : a; });
    var gift = SANTA_SPECIAL[p.key] || (p.key === best.key && SANTA_SPECIAL.best) || gr.gifts[h % gr.gifts.length];
    if (gift !== gr.gifts[h % gr.gifts.length]) return { id: gr.id, name: gr.name, rank: i, label: gift.label, quips: gift.quips };
    return { id: gr.id, name: gr.name, rank: i, label: gift.label, quips: gift.quips.concat(gr.quips) };
  }
  function santaPool() {
    return IDX.players.filter(function (p) { return p.status !== "active" && p.status !== "mmOnly" && p.years.length; });
  }
  function santaShuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

  function pageSanta() {
    var pool = santaPool(), byKey = {};
    pool.forEach(function (p) { byKey[p.key] = p; });
    var st = null;
    try { st = JSON.parse(localStorage.getItem("santa") || "null"); } catch (e) { /* private mode */ }
    if (!st || !st.keys || st.keys.length !== SANTA_N || st.keys.some(function (k) { return !byKey[k]; })) st = null;
    function wrap() { return { keys: santaShuffle(pool).slice(0, SANTA_N).map(function (p) { return p.key; }), open: [] }; }
    st = st || wrap();
    function save() { try { localStorage.setItem("santa", JSON.stringify(st)); } catch (e) { /* private mode */ } }
    save();
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var muted = false, hoho = null;
    try { muted = localStorage.getItem("santaMuted") === "1"; } catch (e) { /* private mode */ }
    // ho ho ho (CC0, sovy on freesound.org); loaded on the first open, then reused
    function jingle() {
      if (muted) return;
      hoho = hoho || new Audio("assets/sounds/ho-ho-ho.mp3");
      try { hoho.currentTime = 0; var pr = hoho.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) { /* no audio */ }
    }

    var flakes = "";
    for (var i = 0; i < (reduce ? 0 : 70); i++) {
      flakes += '<i style="left:' + (Math.random() * 100).toFixed(1) + "%;--s:" + (2 + Math.random() * 4).toFixed(1) + "px;--d:" + (7 + Math.random() * 9).toFixed(1) +
        "s;animation-delay:-" + (Math.random() * 16).toFixed(1) + "s;--x:" + (Math.random() * 40 - 20).toFixed(0) + 'px"></i>';
    }
    var stars = "";
    for (i = 0; i < 40; i++) stars += '<circle cx="' + (Math.random() * 800).toFixed(0) + '" cy="' + (Math.random() * 260).toFixed(0) + '" r="' + (0.6 + Math.random() * 1.2).toFixed(1) +
      '" style="animation-delay:-' + (Math.random() * 4).toFixed(1) + 's"/>';

    app.innerHTML = '<div class="page-head"><div><h1>Fantasy B1G Secret Santa</h1><div class="sub">Fifteen presents, fifteen former league players. Pick one and find out if you were naughty or nice.</div></div></div>' +
      '<div class="santa-scene" id="sn-scene"><svg class="santa-sky" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
      '<circle class="moon" cx="680" cy="90" r="34"/><g class="stars">' + stars + "</g>" +
      '<path class="hill" d="M0 470 Q200 420 400 455 T800 440 V600 H0Z"/><path class="ground" d="M0 500 Q400 470 800 500 V600 H0Z"/></svg>' +
      santaTree() + '<div class="santa-gifts" id="sn-gifts"></div><div class="santa-snow" aria-hidden="true">' + flakes + "</div></div>" +
      '<div class="santa-bar"><span id="sn-count"></span><span class="santa-best" id="sn-best"></span><button type="button" class="btn ghost" id="sn-mute"></button><button type="button" class="btn ghost" id="sn-rewrap">Rewrap all</button></div>' +
      '<div class="santa-opened" id="sn-opened"></div>' +
      '<dialog class="santa-card" id="sn-card"><div id="sn-body"></div></dialog>';

    var giftsEl = document.getElementById("sn-gifts"), dlg = document.getElementById("sn-card");
    function drawGifts() {
      giftsEl.innerHTML = GIFT_SPOTS.map(function (s, i) {
        var c = GIFT_COLORS[i % GIFT_COLORS.length], p = byKey[st.keys[i]], open = st.open.indexOf(i) >= 0, g = santaGrade(p);
        var peek = !open ? "" : g.id === "coal" || g.id === "empty" ? '<span class="g-peek coal"></span>' :
          '<span class="g-peek">' + logo((p.schools && p.schools[p.schools.length - 1]) || p.school, 40) + "</span>";
        return '<button type="button" class="gift' + (open ? " open" : "") + '" data-i="' + i + '" style="--gl:' + s[0] + "%;bottom:" + s[1] + "%;--gw:" + s[2] +
          "%;aspect-ratio:1/" + s[3] + ";z-index:" + (i + 2) + ";--c:" + c[0] + ";--r:" + c[1] + ";--tilt:" + ((i * 37) % 7 - 3) + 'deg" aria-label="' +
          (open ? esc(p.name) + ", opened" : "Present " + (i + 1)) + '">' + peek + '<span class="g-box"></span><span class="g-lid"><span class="g-bow"></span></span></button>';
      }).join("");
      var got = st.open.map(function (i) { return byKey[st.keys[i]]; });
      document.getElementById("sn-count").innerHTML = "<b>" + got.length + "</b> of " + SANTA_N + " opened";
      var best = got.slice().sort(function (a, b) { return b.avg - a.avg; });
      document.getElementById("sn-best").innerHTML = got.length > 1 ? "Best so far: <b>" + esc(best[0].name) + "</b> (" + fmt1(best[0].avg) + ") &middot; Worst: <b>" +
        esc(best[best.length - 1].name) + "</b> (" + fmt1(best[best.length - 1].avg) + ")" : "";
      document.getElementById("sn-opened").innerHTML = st.open.map(function (i) {
        var p = byKey[st.keys[i]], g = santaGrade(p);
        return '<button type="button" class="santa-chip g-' + g.id + '" data-i="' + i + '">' + logo(p.school, 16) + "<b>" + esc(p.name) + "</b><span>" + fmt1(p.avg) + " &middot; " + g.label + "</span></button>";
      }).join("");
    }
    function burst(btn, coal) {
      var scene = document.getElementById("sn-scene"), r = btn.getBoundingClientRect(), sr = scene.getBoundingClientRect();
      var cx = r.left - sr.left + r.width / 2, cy = r.top - sr.top + r.height * 0.3;
      var colors = coal ? ["#222", "#3a3a3a", "#555"] : ["#f2c14e", "#c62828", "#1e7a46", "#ffffff", "#2a5db0"];
      for (var k = 0; k < (reduce ? 0 : coal ? 14 : 30); k++) {
        var d = document.createElement("i");
        d.className = coal ? "soot" : "confetti";
        var a = Math.random() * Math.PI - Math.PI, dist = 40 + Math.random() * 90;
        d.style.cssText = "left:" + cx + "px;top:" + cy + "px;background:" + pick(colors) + ";--dx:" + (Math.cos(a) * dist).toFixed(0) + "px;--dy:" + (Math.sin(a) * dist).toFixed(0) + "px;--rot:" + (Math.random() * 720 - 360).toFixed(0) + "deg";
        scene.appendChild(d);
        setTimeout(function (el) { el.remove(); }.bind(null, d), 1300);
      }
    }
    function openGift(i, btn) {
      var p = byKey[st.keys[i]];
      if (st.open.indexOf(i) >= 0) return showCard(p);
      if (btn.classList.contains("shaking")) return;
      btn.classList.add("shaking");
      jingle();
      setTimeout(function () {
        st.open.push(i); save();
        btn.classList.remove("shaking"); btn.classList.add("open");
        var g = santaGrade(p);
        burst(btn, g.id === "coal" || g.id === "empty");
        setTimeout(function () { drawGifts(); showCard(p); }, reduce ? 0 : 650);
      }, reduce ? 0 : 700);
    }
    giftsEl.addEventListener("click", function (e) {
      var b = e.target.closest(".gift");
      if (b) openGift(Number(b.getAttribute("data-i")), b);
    });
    document.getElementById("sn-opened").addEventListener("click", function (e) {
      var b = e.target.closest(".santa-chip");
      if (b) showCard(byKey[st.keys[Number(b.getAttribute("data-i"))]]);
    });
    var muteBtn = document.getElementById("sn-mute");
    function drawMute() { muteBtn.textContent = muted ? "Sound off" : "Sound on"; muteBtn.setAttribute("aria-pressed", muted ? "true" : "false"); }
    muteBtn.addEventListener("click", function () {
      muted = !muted;
      if (muted && hoho) hoho.pause();
      try { localStorage.setItem("santaMuted", muted ? "1" : ""); } catch (e) { /* private mode */ }
      drawMute();
    });
    drawMute();
    document.getElementById("sn-rewrap").addEventListener("click", function () {
      if (st.open.length && !confirm("Rewrap all 15 presents with new players?")) return;
      st = wrap(); save(); drawGifts();
    });
    dlg.addEventListener("click", function (e) { if (e.target === dlg || e.target.closest("[data-close]")) dlg.close(); });
    drawGifts();

    function showCard(p) {
      var g = santaGrade(p), last = p.name.split(" ").slice(1).join(" ") || p.name;
      var fill = function (s) { return s.replace(/\{name\}/g, esc(p.name)).replace(/\{last\}/g, esc(last)).replace(/\{avg\}/g, fmt1(p.avg)).replace(/\{gp\}/g, p.gp).replace(/\{total\}/g, fmt(p.t)).replace(/\{final\}/g, seasonLabel(p.years[p.years.length - 1])); };
      var extras = [], schools = (p.schools && p.schools.length ? p.schools : [p.school]).filter(Boolean);
      if (p.status === "hof") extras.push("Bonus: he&rsquo;s a Hall of Famer, so this one comes with a display case.");
      if (schools.indexOf("Purdue") >= 0) extras.push(pick(["He&rsquo;s a Boilermaker, so it comes with a gift receipt for Waldo.",
        "Purdue guy, so Santa tucked in a gift receipt for Waldo. He&rsquo;ll know what to do with it.",
        "Heads up: there&rsquo;s a gift receipt taped to the bottom for Waldo. Purdue guys always come with one."]));
      if (p.rings) extras.push("Comes with " + (p.rings > 1 ? p.rings + " championship rings" : "a championship ring") + ". Gift-wrapped in gold.");
      if (p.gp && p.gp < 8) extras.push("Small print: only " + p.gp + " game" + (p.gp > 1 ? "s" : "") + " in the league. Santa ran out of wrapping paper.");
      var seasons = p.seasons.map(function (s) {
        return "<tr><td>" + seasonLabel(s.year) + "</td><td>" + mgr(s.m) + "</td><td class='n'>" + s.gp + "</td>" + statCells(s.s) + "<td class='n strong'>" + fmt(s.t) + "</td><td class='n'>" + fmt1(s.gp ? s.t / s.gp : 0) + "</td></tr>";
      });
      if (seasons.length > 1) seasons.push("<tr class='total'><td>Career</td><td></td><td class='n'>" + p.gp + "</td>" + statCells(p.s) + "<td class='n'>" + fmt(p.t) + "</td><td class='n'>" + fmt1(p.avg) + "</td></tr>");
      document.getElementById("sn-body").innerHTML =
        '<div class="sc-top g-' + g.id + '"><button type="button" class="sc-x" data-close aria-label="Close">&times;</button>' +
        '<div class="sc-kicker">You got&hellip;</div><h2>' + esc(p.name) + " " + statusBadge(p.status === "hof" ? "hof" : "") + "</h2>" +
        '<div class="sc-sub">' + schools.map(function (s) { return '<span class="quiz-sch">' + logo(s, 18) + esc(s) + "</span>"; }).join(" &rarr; ") + " &middot; " + yearsText(p.years) +
        " &middot; " + p.owners.map(function (m) { return '<span class="mgr">' + sw(m) + "<span>" + esc(m) + "</span></span>"; }).join(" ") + "</div>" +
        '<div class="sc-grade">' + g.label + '</div><span class="sc-tier">' + g.name + " &middot; grade " + g.rank + " of " + (GRADES.length - 1) + "</span></div>" +
        '<div class="sc-main"><p class="sc-quip">' + fill(pick(g.quips)) + (extras.length ? " " + extras.join(" ") : "") + "</p>" +
        '<div class="sc-tiles"><div><b>' + fmt1(p.avg) + "</b><span>FP per game</span></div><div><b>" + fmt(p.gp) + "</b><span>Games</span></div><div><b>" + fmt(p.t) +
        "</b><span>Career FP</span></div><div><b>" + (p.rings || 0) + "</b><span>Rings</span></div></div>" +
        '<div class="sc-line">' + p.s.map(function (v, i) { return "<span><b>" + fmt(v) + "</b> " + LABEL[STATS[i]].toLowerCase() + "</span>"; }).join("") + "</div>" +
        '<h3>Season by season</h3>' + table("<th>Season</th><th><span class='sc-own'>Owner</span></th>" + th("GP", 1) + statHeads() + th("FP", 1) + th("Avg", 1), seasons) +
        '<div class="sc-game" id="sn-game"><span class="muted">Digging a random night out of the archives&hellip;</span></div>' +
        '</div><div class="sc-foot"><a href="#/player/' + encodeURIComponent(p.key) + '" data-close>Full career page</a><button type="button" class="btn" data-close>Back to the tree</button></div>';
      if (!dlg.open) dlg.showModal();
      dlg.querySelector(".sc-main").scrollTop = 0;
      Promise.all(p.years.map(seasonFile)).then(function (files) {
        var games = [];
        files.forEach(function (season) {
          season.managers.forEach(function (m) {
            var t = season.teams[m];
            if (!t) return;
            t.games.forEach(function (gm, gi) {
              gm.forEach(function (r) { if (r.p && r.s && pkey(r.p) === p.key) games.push({ y: season.year, n: gi + 1, o: r.o, s: r.s, fp: sum(r.s) }); });
            });
          });
        });
        var el = document.getElementById("sn-game");
        if (!el) return;
        if (!games.length) { el.innerHTML = "<h3>A random night</h3><p>We searched the archives. He never put up a counted stat line. Not one.</p>"; return; }
        var r = pick(games), best = games.slice().sort(function (a, b) { return b.fp - a.fp; })[0];
        var note = r.fp >= 45 ? "A Christmas miracle." : r.fp >= 35 ? "Breakfast-in-bed stuff." : r.fp >= 25 ? "Stocking: stuffed." : r.fp === 0 ? "A big pile of nothing, wrapped in a bow." : r.fp <= 8 ? "The elves could have done better." : "";
        function line(x) {
          return x.s.map(function (v, i) { return v + " " + LABEL[STATS[i]].toLowerCase(); }).join(", ") + " = <b>" + x.fp + " FP</b>";
        }
        el.innerHTML = "<h3>A random night from the archives</h3><p class='sc-night'><span class='muted'>" + seasonLabel(r.y) + ", game " + r.n + " " + esc(r.o || "") + "</span><br>" + line(r) + (note ? " <em class='" + (r.fp >= 25 ? "" : "bad") + "'>" + note + "</em>" : "") + "</p>" +
          (best !== r ? "<p class='muted' style='font-size:13px;margin:4px 0 0'>Career best: " + best.fp + " FP, " + seasonLabel(best.y) + " " + esc(best.o || "") + "</p>" : "");
      });
    }
  }
  function santaTree() {
    var orn = [[200, 120, "#f2c14e"], [168, 150, "#c62828"], [232, 156, "#2a9df4"], [150, 210, "#f2c14e"], [205, 200, "#e85d9c"], [252, 222, "#c62828"],
      [180, 240, "#2a9df4"], [128, 290, "#c62828"], [170, 300, "#f2c14e"], [222, 282, "#2a9df4"], [268, 300, "#f2c14e"], [110, 340, "#2a9df4"],
      [150, 345, "#e85d9c"], [200, 330, "#c62828"], [245, 345, "#2a9df4"], [290, 338, "#e85d9c"]];
    var lights = "", k = 0;
    [[[150, 155], [200, 168], [252, 150]], [[120, 245], [200, 262], [282, 240]], [[95, 320], [200, 345], [306, 318]]].forEach(function (row) {
      for (var t = 0.05; t < 1; t += 0.1) {
        var a = row[0], b = row[1], c = row[2], u = 1 - t;
        var x = u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], y = u * u * a[1] + 2 * u * t * b[1] + t * t * c[1];
        lights += '<circle cx="' + x.toFixed(0) + '" cy="' + y.toFixed(0) + '" r="3.2" fill="' + ["#ffe27a", "#ff6b6b", "#7bd3ff", "#9dff8a"][k % 4] + '" style="animation-delay:' + ((k++ % 5) * 0.3).toFixed(1) + 's"/>';
      }
    });
    return '<svg class="santa-tree" viewBox="0 0 400 420" aria-hidden="true"><defs><linearGradient id="tg" x1="0" x2="1"><stop offset="0" stop-color="#1f6b3a"/><stop offset="0.5" stop-color="#2d8a4c"/><stop offset="1" stop-color="#175530"/></linearGradient>' +
      '<radialGradient id="sg"><stop offset="0" stop-color="#fff6c4"/><stop offset="1" stop-color="#fff6c4" stop-opacity="0"/></radialGradient></defs>' +
      '<rect x="180" y="355" width="40" height="50" rx="4" fill="#6b4226"/>' +
      '<path d="M200 165 L50 368 Q200 390 350 368Z" fill="url(#tg)"/><path d="M200 100 L80 275 Q200 296 320 275Z" fill="url(#tg)"/><path d="M200 42 L112 180 Q200 198 288 180Z" fill="url(#tg)"/>' +
      '<g class="garland">' + [[[150, 155], [200, 168], [252, 150]], [[120, 245], [200, 262], [282, 240]], [[95, 320], [200, 345], [306, 318]]].map(function (r) {
        return '<path d="M' + r[0] + " Q" + r[1] + " " + r[2] + '" fill="none" stroke="#f2c14e" stroke-width="1.6" opacity="0.55"/>';
      }).join("") + '</g><g class="lights">' + lights + "</g><g>" + orn.map(function (o) {
        return '<circle cx="' + o[0] + '" cy="' + o[1] + '" r="7" fill="' + o[2] + '"/><circle cx="' + (o[0] - 2.5) + '" cy="' + (o[1] - 2.5) + '" r="2" fill="#fff" opacity="0.6"/>';
      }).join("") + '</g><circle class="star-glow" cx="200" cy="40" r="34" fill="url(#sg)"/>' +
      '<path class="star" d="M200 18 L206.5 33 L223 34.5 L210.5 45 L214.5 61 L200 52.5 L185.5 61 L189.5 45 L177 34.5 L193.5 33Z" fill="#ffd54a" stroke="#e8a800" stroke-width="1.2"/></svg>';
  }

  // ------------------------------------------------------------ router
  function route(keepScroll) {
    resizeHandlers = [];
    clearTimeout(LIVE.timer);
    LIVE.tick = null;
    var parts = (location.hash.replace(/^#\/?/, "") || "").split("/").map(decodeURIComponent);
    var page = parts[0] || "home";
    app.classList.remove("quiz-with-board");
    document.querySelectorAll("#nav a").forEach(function (a) {
      var nav = a.getAttribute("data-nav");
      a.classList.toggle("on", nav === page || (page === "manager" && nav === "history") || (page === "player" && nav === "players") || (page === "team" && nav === "teams"));
    });
    var latest = IDX.seasons[IDX.seasons.length - 1].year;
    var p;
    try {
      if (page === "home") p = pageSeason(latest, true);
      else if (page === "season") p = parts[1] ? pageSeason(Number(parts[1])) : pageSeasons();
      else if (page === "mm") p = pageMM(parts[1] ? Number(parts[1]) : null);
      else if (page === "history") p = pageHistory();
      else if (page === "records") p = pageRecords();
      else if (page === "players") p = pagePlayers();
      else if (page === "player") p = pagePlayer(parts[1]);
      else if (page === "hof") p = pageHof();
      else if (page === "teams") p = pageTeams();
      else if (page === "team") p = pageTeam(parts[1]);
      else if (page === "manager") p = pageManager(parts[1]);
      else if (page === "quiz") p = pageQuiz();
      else if (page === "santa") p = pageSanta();
      else notFound();
    } catch (e) { showError(e); }
    if (p && p.catch) p.catch(showError);
    if (keepScroll !== true) window.scrollTo(0, 0);
  }
  function showError(e) {
    console.error(e);
    app.innerHTML = '<div class="empty">Something went wrong loading this page. ' + esc(e.message || e) + "</div>";
  }

  // theme toggle
  var themeBtn = document.getElementById("theme");
  function isDark() {
    var t = document.documentElement.getAttribute("data-theme");
    return t ? t === "dark" : window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  function syncTheme() { themeBtn.textContent = isDark() ? "Light" : "Dark"; }
  themeBtn.addEventListener("click", function () {
    var next = isDark() ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("theme", next); } catch (e) { /* private mode */ }
    syncTheme();
  });
  syncTheme();

  var rt;
  window.addEventListener("resize", function () {
    clearTimeout(rt);
    rt = setTimeout(function () { resizeHandlers.forEach(function (f) { f(); }); }, 150);
  });
  window.addEventListener("hashchange", function () { route(); });

  // ↻ button: only when running as a home-screen app (no browser reload button there)
  var standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
  var refreshBtn = document.getElementById("refresh");
  if (standalone && refreshBtn) {
    refreshBtn.hidden = false;
    refreshBtn.addEventListener("click", function () { location.reload(); });
  }

  fetch("data/index.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (idx) {
    if (staleCode(idx)) return new Promise(function () {});  // reloading
    IDX = idx;
    if (!LIVE.demo) return;
    return getJSON("data/demo/meta.json").then(function (m) { LIVE.now = Date.parse(m.now); LIVE.label = m.label; },
      function () { LIVE.demo = false; });  // no demo files (python tools/make_demo.py builds them): show the real site
  }).then(function () {
    setFooter();
    route();
    setInterval(checkForUpdate, 5 * 60 * 1000);  // and every 5 minutes while open
  }).catch(showError);
})();
