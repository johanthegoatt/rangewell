// Caret, the little ^ who reads version ranges. Caret grins when the version
// fits, looks worried when it falls outside, and looks puzzled when the version
// or range won't parse. Moods come from the app after it checks, never from a
// timer. What Caret says goes through the bubble's live region so a screen reader
// hears it too.
(function () {
  "use strict";
  var btn = document.getElementById("caret");
  var bubble = document.getElementById("caret-bubble");
  var dock = document.getElementById("caret-dock");
  var hide = document.getElementById("caret-hide");
  if (!btn) { window.Caret = { react: function () {}, context: function () {}, say: function () {} }; return; }

  var baseMood = "calm", tipKey = "start", bubbleTimer = null, flashTimer = null, taps = [], tipAt = {};

  var TIPS = {
    start: [
      "Hi, I'm Caret. Put a version in one box and a range in the other, and I'll tell you whether it fits.",
      "A range like ^1.2.3 is shorthand. I'll spell out the real floor and ceiling it stands for.",
      "Not sure what to type? Pick one of the samples below."
    ],
    yes: [
      "That one fits. A package manager would be allowed to install it.",
      "Inside the range. If you want to see the exact floor and ceiling, read the 'what the range means' line.",
      "A match. Try nudging the version past the ceiling to see where it stops."
    ],
    no: [
      "Outside the range, so it would be skipped. The 'what the range means' line shows why.",
      "No match. Check the version against the ceiling: a caret stops at the next major.",
      "That falls outside. Remember ^0.2.x only allows 0.2 versions, not 0.3."
    ],
    pre: [
      "A prerelease like -rc.1 is held back by default, even inside the numbers, unless the range itself names a prerelease.",
      "That's the rule that catches people: 2.0.0-rc.1 does not satisfy ^2.0.0 on its own.",
      "Flip 'allow prereleases' if you really want release candidates to count."
    ],
    bad: [
      "I couldn't read that. A version needs three numbers: major.minor.patch, like 1.4.2.",
      "For the range, try a caret (^1.2.3), a comparator (>=1.2.0), or a wildcard (1.2.x).",
      "Check the version box first: it has to be a full version, not a range."
    ]
  };

  function setMood(m) { btn.setAttribute("data-mood", m); }
  function say(text, ms) {
    if (dock.classList.contains("tucked")) return;
    bubble.textContent = text;
    bubble.classList.remove("pop"); void bubble.offsetWidth; bubble.classList.add("pop");
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(function () { bubble.textContent = ""; }, ms || 7000);
  }
  function flash(m, ms) {
    setMood(m);
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { setMood(baseMood); }, ms || 1800);
  }
  function tip() {
    var list = TIPS[tipKey] || TIPS.start;
    var i = (tipAt[tipKey] || 0) % list.length;
    tipAt[tipKey] = i + 1;
    say(list[i]);
  }

  btn.addEventListener("click", function () {
    tip();
    var now = Date.now();
    taps = taps.filter(function (t) { return now - t < 1200; });
    taps.push(now);
    if (taps.length >= 5) { taps = []; flash("happy", 1400); say("alright, alright. I point up, I don't do tricks. Caret by name.", 2600); }
  });
  hide.addEventListener("click", function () { dock.classList.add("tucked"); bubble.textContent = ""; });

  window.Caret = {
    react: function (m) { flash(m); },
    context: function (k) { tipKey = k; },
    say: say
  };
})();
