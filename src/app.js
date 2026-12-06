// Rangewell page glue: read the version box and the range box, run the engine in
// core.js, and show the verdict, the range spelled out in plain words, and the
// notes. All the logic lives in core.js. Nothing leaves the page; it is served
// with a Content-Security-Policy that blocks every network connection.
(function () {
  "use strict";
  var R = window.Rangewell;
  var $ = function (id) { return document.getElementById(id); };
  var versionBox = $("version");
  var rangeBox = $("range");
  var preToggle = $("pre");
  var out = $("out");

  function esc(s) {
    return String(s).replace(/[&<>]/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c];
    });
  }

  function setsHtml(desc) {
    // When there is more than one set (an || range), show each one; otherwise the
    // single set's comparators are enough.
    return desc.sets.map(function (s) {
      var pills = s.comparators.map(function (c) {
        return '<span class="pill"><span class="pill-op">' + c.symbol + "</span>" + esc(c.version) + "</span>";
      }).join('<span class="pill-and">and</span>');
      var head = desc.sets.length > 1 ? '<p class="set-text">' + esc(s.text) + "</p>" : "";
      return '<div class="set">' + head + '<div class="pills">' + pills + "</div></div>";
    }).join('<p class="set-or">or</p>');
  }

  function notesHtml(notes) {
    if (!notes.length) return "";
    var order = { bad: 0, warn: 1, info: 2 };
    var sorted = notes.slice().sort(function (a, b) { return order[a.level] - order[b.level]; });
    var items = sorted.map(function (n) {
      var label = n.level === "bad" ? "Problem" : (n.level === "warn" ? "Watch out" : "Note");
      return '<li class="w w-' + n.level + '"><span class="wtag">' + label + "</span>" + esc(n.text) + "</li>";
    }).join("");
    return '<ul class="notes">' + items + "</ul>";
  }

  function render() {
    var versionStr = versionBox.value.trim();
    var rangeStr = rangeBox.value.trim();
    var opts = { includePrerelease: preToggle.checked };

    if (!rangeStr) {
      out.innerHTML = '<p class="idle">Type a range to begin. Add a version to test it against the range.</p>';
      if (window.Caret) window.Caret.context("start");
      return;
    }

    var a = R.analyze(versionStr, rangeStr, opts);

    if (!a.ok) {
      out.innerHTML = '<div class="panel card">' + notesHtml(a.notes) + "</div>";
      if (window.Caret) { window.Caret.context("bad"); window.Caret.react("puzzled"); }
      return;
    }

    // The range, always shown once it parses.
    var rangeBlock =
      '<section class="panel card">' +
      '<h2>What the range means</h2>' +
      '<p class="summary">' + esc(a.describe.summary) + "</p>" +
      setsHtml(a.describe) + "</section>";

    // The verdict, only when a version was given.
    var verdictBlock = "";
    var ctx = "start", mood = "calm";
    if (a.version !== null && typeof a.satisfies === "boolean") {
      var yes = a.satisfies;
      var isPre = a.notes.some(function (n) { return /prerelease/.test(n.text) && n.level === "warn"; });
      verdictBlock =
        '<section class="panel card verdict ' + (yes ? "v-yes" : "v-no") + '">' +
        '<div class="v-line"><span class="v-mark">' + (yes ? "✓" : "✕") + "</span>" +
        "<span class=\"v-text\"><code>" + esc(a.version) + "</code> " +
        (yes ? "fits " : "does not fit ") + "<code>" + esc(a.describe.raw) + "</code>" +
        (!yes && a.miss ? '<span class="v-why"> — it is ' + esc(a.miss) + ".</span>" : "") +
        "</span></div>" +
        "</section>";
      ctx = yes ? "yes" : (isPre ? "pre" : "no");
      mood = yes ? "happy" : "worried";
    }

    out.innerHTML = verdictBlock + rangeBlock +
      (a.notes.length ? '<section class="panel card">' + notesHtml(a.notes) + "</section>" : "");

    if (window.Caret) { window.Caret.context(ctx); window.Caret.react(mood); }
  }

  versionBox.addEventListener("input", render);
  rangeBox.addEventListener("input", render);
  preToggle.addEventListener("change", render);

  function sample(version, range) {
    return function () { versionBox.value = version; rangeBox.value = range; render(); rangeBox.focus(); };
  }
  $("s-caret").addEventListener("click", sample("1.4.2", "^1.2.3"));
  $("s-pre").addEventListener("click", sample("1.2.5-rc.1", "^1.2.0"));
  $("s-tilde").addEventListener("click", sample("0.3.0", "~0.2.5"));
  $("s-or").addEventListener("click", sample("3.1.0", "^1.0.0 || ^2.0.0 || ^3.0.0"));
  $("clear").addEventListener("click", function () { versionBox.value = ""; rangeBox.value = ""; render(); rangeBox.focus(); });

  render();
})();
