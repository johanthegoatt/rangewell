// Rangewell core: take a version like 1.4.2 and a range like ^1.2.3, say whether
// the version fits the range, and read the range back in plain words. This is the
// same logic a package manager runs when it decides which versions of a
// dependency it is allowed to install. No DOM and no network in here, so the same
// file runs in the page and under `node --test`.
//
// A version is major.minor.patch, with an optional -prerelease and +build:
//
//     1.4.2            1.4.2-rc.1            2.0.0-alpha.3+build.57
//
// A range is one or more comparator sets joined by `||` (or). Within one set,
// comparators are separated by spaces and must all hold (and). The shorthands
// (^ ~ 1.2.x * and a hyphen range) are just a shorter way of writing the same
// `>=` and `<` comparators, so Rangewell expands them and shows you what they
// really mean. The rules follow the semver spec and node-semver's behaviour,
// including the one that surprises everyone: a prerelease version like
// 1.0.0-rc.1 does NOT satisfy ^1.0.0 by default.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Rangewell = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ---- Parsing a single version -------------------------------------------

  // A leading v and surrounding spaces are tolerated (people paste "v1.2.3").
  var VERSION_RE = /^[v=\s]*([0-9]+)\.([0-9]+)\.([0-9]+)(?:-([0-9A-Za-z-.]+))?(?:\+([0-9A-Za-z-.]+))?\s*$/;

  function parse(str) {
    if (typeof str !== "string") return null;
    var m = VERSION_RE.exec(str.trim());
    if (!m) return null;
    var pre = m[4] ? m[4].split(".") : [];
    // Every prerelease identifier must be non-empty, and a numeric one must not
    // carry a leading zero (semver rule); if it does the version is not valid.
    for (var i = 0; i < pre.length; i++) {
      if (pre[i] === "" ) return null;
      if (/^[0-9]+$/.test(pre[i]) && pre[i].length > 1 && pre[i][0] === "0") return null;
    }
    return {
      major: Number(m[1]),
      minor: Number(m[2]),
      patch: Number(m[3]),
      prerelease: pre,
      build: m[5] ? m[5].split(".") : [],
      raw: str.trim()
    };
  }

  function isValid(str) { return parse(str) !== null; }

  // ---- Comparing two versions ---------------------------------------------

  function cmpNum(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  // Compare the prerelease tails. An empty tail (a release) outranks any
  // prerelease, so 1.0.0 is greater than 1.0.0-rc.1. Build metadata is ignored.
  function comparePre(a, b) {
    if (a.length === 0 && b.length === 0) return 0;
    if (a.length === 0) return 1;   // release beats prerelease
    if (b.length === 0) return -1;
    for (var i = 0; ; i++) {
      if (i >= a.length && i >= b.length) return 0;
      if (i >= a.length) return -1; // fewer fields loses when all else is equal
      if (i >= b.length) return 1;
      var ai = a[i], bi = b[i];
      if (ai === bi) continue;
      var an = /^[0-9]+$/.test(ai), bn = /^[0-9]+$/.test(bi);
      if (an && bn) return cmpNum(Number(ai), Number(bi));
      if (an) return -1;            // numeric identifiers rank below text ones
      if (bn) return 1;
      return ai < bi ? -1 : 1;      // otherwise compare as ASCII text
    }
  }

  function compareMain(a, b) {
    return cmpNum(a.major, b.major) || cmpNum(a.minor, b.minor) || cmpNum(a.patch, b.patch);
  }

  function compare(a, b) {
    return compareMain(a, b) || comparePre(a.prerelease, b.prerelease);
  }

  function test(version, op, v) {
    var c = compare(version, v);
    switch (op) {
      case ">": return c > 0;
      case ">=": return c >= 0;
      case "<": return c < 0;
      case "<=": return c <= 0;
      case "=": return c === 0;
    }
    return false;
  }

  // A plain comparator version with no prerelease (used for the bounds the
  // shorthands expand into).
  function v(major, minor, patch, pre) {
    return { major: major, minor: minor, patch: patch, prerelease: pre || [], build: [], raw: "" };
  }
  function fmt(x) {
    return x.major + "." + x.minor + "." + x.patch + (x.prerelease.length ? "-" + x.prerelease.join(".") : "");
  }

  // ---- Reading a partial (the thing a shorthand is built from) ------------

  // A partial is a version where the minor and patch may be missing or a
  // wildcard (x, X or *): 1, 1.2, 1.2.x, 1.x, *. A missing or wild field reads
  // back as null here.
  var PARTIAL_RE = /^([0-9]+|[xX*])(?:\.([0-9]+|[xX*]))?(?:\.([0-9]+|[xX*]))?(?:-([0-9A-Za-z-.]+))?$/;
  function wild(s) { return s === undefined || s === "x" || s === "X" || s === "*"; }
  function parsePartial(str) {
    var m = PARTIAL_RE.exec(str.trim());
    if (!m) return null;
    return {
      major: wild(m[1]) ? null : Number(m[1]),
      minor: wild(m[2]) ? null : Number(m[2]),
      patch: wild(m[3]) ? null : Number(m[3]),
      pre: m[4] ? m[4].split(".") : []
    };
  }

  // ---- Expanding one token into one or two plain comparators --------------

  function anyComparator() { return [{ op: ">=", v: v(0, 0, 0) }]; }

  function expandCaret(p) {
    // Caret keeps the left-most non-zero number fixed. ^1.2.3 is >=1.2.3 <2.0.0,
    // but on 0.x it tightens: ^0.2.3 is >=0.2.3 <0.3.0 and ^0.0.3 is >=0.0.3 <0.0.4.
    if (p.major === null) return anyComparator();
    var lower = v(p.major, p.minor || 0, p.patch || 0, p.pre);
    var upper;
    if (p.major !== 0) upper = v(p.major + 1, 0, 0);
    else if (p.minor === null) upper = v(1, 0, 0);
    else if (p.minor !== 0) upper = v(0, p.minor + 1, 0);
    else if (p.patch === null) upper = v(0, 1, 0);
    else upper = v(0, 0, p.patch + 1);
    return [{ op: ">=", v: lower }, { op: "<", v: upper }];
  }

  function expandTilde(p) {
    // Tilde allows patch bumps when a minor is given, minor bumps when it isn't.
    // ~1.2.3 and ~1.2 are >=... <1.3.0; ~1 is >=1.0.0 <2.0.0.
    if (p.major === null) return anyComparator();
    var lower = v(p.major, p.minor || 0, p.patch || 0, p.pre);
    var upper = p.minor === null ? v(p.major + 1, 0, 0) : v(p.major, p.minor + 1, 0);
    return [{ op: ">=", v: lower }, { op: "<", v: upper }];
  }

  function expandPlain(p) {
    // No operator (or =). A missing field opens a range: 1.2 is >=1.2.0 <1.3.0,
    // 1 is >=1.0.0 <2.0.0, a full version is an exact match.
    if (p.major === null) return anyComparator();
    if (p.minor === null) return [{ op: ">=", v: v(p.major, 0, 0) }, { op: "<", v: v(p.major + 1, 0, 0) }];
    if (p.patch === null) return [{ op: ">=", v: v(p.major, p.minor, 0) }, { op: "<", v: v(p.major, p.minor + 1, 0) }];
    return [{ op: "=", v: v(p.major, p.minor, p.patch, p.pre) }];
  }

  function expandGt(p) {
    if (p.major === null) return anyComparator();
    if (p.patch !== null) return [{ op: ">", v: v(p.major, p.minor, p.patch, p.pre) }];
    if (p.minor !== null) return [{ op: ">=", v: v(p.major, p.minor + 1, 0) }];
    return [{ op: ">=", v: v(p.major + 1, 0, 0) }];
  }

  function expandGte(p) {
    if (p.major === null) return anyComparator();
    return [{ op: ">=", v: v(p.major, p.minor || 0, p.patch || 0, p.pre) }];
  }

  function expandLt(p) {
    if (p.major === null) return anyComparator();
    return [{ op: "<", v: v(p.major, p.minor || 0, p.patch || 0, p.pre) }];
  }

  function expandLte(p) {
    if (p.major === null) return anyComparator();
    if (p.patch !== null) return [{ op: "<=", v: v(p.major, p.minor, p.patch, p.pre) }];
    if (p.minor !== null) return [{ op: "<", v: v(p.major, p.minor + 1, 0) }];
    return [{ op: "<", v: v(p.major + 1, 0, 0) }];
  }

  var OP_RE = /^(\^|~|>=|<=|>|<|=)?\s*(.+)$/;
  function expandToken(token) {
    var m = OP_RE.exec(token.trim());
    if (!m) throw new Error("bad comparator: " + token);
    var op = m[1] || "";
    var p = parsePartial(m[2]);
    if (!p) throw new Error("bad version in comparator: " + token);
    switch (op) {
      case "^": return expandCaret(p);
      case "~": return expandTilde(p);
      case ">": return expandGt(p);
      case ">=": return expandGte(p);
      case "<": return expandLt(p);
      case "<=": return expandLte(p);
      default: return expandPlain(p);
    }
  }

  // ---- Expanding a whole range into sets of comparators -------------------

  // A hyphen range "1.2.3 - 2.3.4" fixes both ends at once. A partial on the low
  // end fills with zeros; a partial on the high end becomes a < on the next
  // field, so "1.2.3 - 2.3" is >=1.2.3 <2.4.0.
  var HYPHEN_RE = /^\s*([0-9xX*][0-9A-Za-z-.*]*)\s+-\s+([0-9xX*][0-9A-Za-z-.*]*)\s*$/;
  function expandHyphen(low, high) {
    var lo = parsePartial(low), hi = parsePartial(high);
    if (!lo || !hi) throw new Error("bad hyphen range");
    var lower = lo.major === null ? v(0, 0, 0) : v(lo.major, lo.minor || 0, lo.patch || 0, lo.pre);
    var upper;
    if (hi.major === null) return [{ op: ">=", v: lower }];      // "x - *" is just >=low
    if (hi.minor === null) upper = { op: "<", v: v(hi.major + 1, 0, 0) };
    else if (hi.patch === null) upper = { op: "<", v: v(hi.major, hi.minor + 1, 0) };
    else upper = { op: "<=", v: v(hi.major, hi.minor, hi.patch, hi.pre) };
    return [{ op: ">=", v: lower }, upper];
  }

  function parseSet(setStr) {
    var s = setStr.trim();
    if (s === "") return anyComparator();            // an empty set means any version
    var hy = HYPHEN_RE.exec(s);
    if (hy) return expandHyphen(hy[1], hy[2]);
    // Glue an operator to its version when a space was left between them
    // (">= 1.2.3"), then split the set on whitespace into one token each.
    s = s.replace(/(\^|~|>=|<=|>|<|=)\s+/g, "$1");
    var tokens = s.split(/\s+/);
    var out = [];
    for (var i = 0; i < tokens.length; i++) {
      if (tokens[i] === "") continue;
      out = out.concat(expandToken(tokens[i]));
    }
    return out.length ? out : anyComparator();
  }

  function parseRange(rangeStr) {
    if (typeof rangeStr !== "string") return null;
    var raw = rangeStr.trim();
    var parts = raw.split("||");
    try {
      var sets = parts.map(parseSet);
      return { sets: sets, raw: raw };
    } catch (e) {
      return null;
    }
  }

  function isValidRange(str) { return parseRange(str) !== null; }

  // ---- Does a version satisfy a range -------------------------------------

  function satisfiesSet(version, cmps, includePre) {
    for (var i = 0; i < cmps.length; i++) {
      if (!test(version, cmps[i].op, cmps[i].v)) return false;
    }
    // A prerelease version is held back unless a comparator in this same set is
    // itself a prerelease on the matching major.minor.patch. This is the rule
    // that stops 2.0.0-rc.1 from quietly satisfying ^1.0.0 or >=1.0.0.
    if (version.prerelease.length && !includePre) {
      var allowed = cmps.some(function (c) {
        return c.v.prerelease.length &&
          c.v.major === version.major && c.v.minor === version.minor && c.v.patch === version.patch;
      });
      if (!allowed) return false;
    }
    return true;
  }

  function satisfies(versionStr, rangeStr, opts) {
    var version = parse(versionStr);
    var range = parseRange(rangeStr);
    if (!version || !range) return false;
    var includePre = !!(opts && opts.includePrerelease);
    return range.sets.some(function (set) { return satisfiesSet(version, set, includePre); });
  }

  // ---- Reading a range back in plain words --------------------------------

  var SYM = { ">": "&gt;", ">=": "&ge;", "<": "&lt;", "<=": "&le;", "=": "=" };
  function symbol(op) { return SYM[op] || op; }

  function isZeroAny(cmps) {
    return cmps.length === 1 && cmps[0].op === ">=" && fmt(cmps[0].v) === "0.0.0";
  }

  // Turn one comparator set into a sentence, picking out its lower and upper end.
  function summarizeSet(cmps) {
    if (isZeroAny(cmps)) return "any version at all";
    if (cmps.length === 1 && cmps[0].op === "=") return "exactly " + fmt(cmps[0].v);
    var lower = null, upper = null;
    cmps.forEach(function (c) {
      if (c.op === ">=" || c.op === ">") lower = c;
      else if (c.op === "<" || c.op === "<=") upper = c;
      else if (c.op === "=") { lower = { op: ">=", v: c.v }; upper = { op: "<=", v: c.v }; }
    });
    var loText = lower ? (fmt(lower.v) + (lower.op === ">" ? " (not included)" : "")) : null;
    var hiText = upper ? fmt(upper.v) : null;
    if (lower && upper) {
      var hi = upper.op === "<" ? "up to, but not including, " + hiText : "through " + hiText;
      return "from " + loText + " " + hi;
    }
    if (lower) return (lower.op === ">" ? "newer than " : "") + fmt(lower.v) + (lower.op === ">=" ? " or newer" : "");
    if (upper) return (upper.op === "<" ? "anything before " : "up to and including ") + hiText;
    return "any version";
  }

  // When a version misses a range, work out which way: below the lowest it allows,
  // or at/past the top. Each set has a lower end (>= or >) and an upper end (< or
  // <=); the version misses the whole range only if it misses every set, so a
  // single clear reason is given only when it is below all of them or above all of
  // them. A version that falls in a gap between two OR'd ranges gets no one reason.
  function missReason(version, sets) {
    var belowAll = true, aboveAll = true, haveLower = false, haveUpper = false, lo = null, hi = null;
    sets.forEach(function (cmps) {
      var lower = null, upper = null;
      cmps.forEach(function (c) {
        if (c.op === ">=" || c.op === ">") lower = c;
        else if (c.op === "<" || c.op === "<=") upper = c;
        else if (c.op === "=") { lower = { op: ">=", v: c.v }; upper = { op: "<=", v: c.v }; }
      });
      if (lower) { haveLower = true; if (compare(version, lower.v) >= 0) belowAll = false; if (!lo) lo = lower; }
      else belowAll = false;
      if (upper) {
        haveUpper = true;
        var past = upper.op === "<" ? compare(version, upper.v) >= 0 : compare(version, upper.v) > 0;
        if (!past) aboveAll = false;
        if (!hi) hi = upper;
      } else aboveAll = false;
    });
    if (haveLower && belowAll) return "below " + fmt(lo.v) + ", the lowest this range allows";
    if (haveUpper && aboveAll) return "at or past " + fmt(hi.v) + ", the top of this range";
    return null;
  }

  function describe(rangeStr) {
    var range = parseRange(rangeStr);
    if (!range) return null;
    var sets = range.sets.map(function (cmps) {
      return {
        text: summarizeSet(cmps),
        comparators: cmps.map(function (c) { return { op: c.op, symbol: symbol(c.op), version: fmt(c.v) }; })
      };
    });
    var summary = sets.map(function (s) { return s.text; }).join(", or ");
    // Capitalise the first letter of the whole summary for the heading line.
    summary = summary.charAt(0).toUpperCase() + summary.slice(1) + ".";
    return { summary: summary, sets: sets, raw: range.raw };
  }

  // ---- The full version-against-range check with the notes people need ----

  function analyze(versionStr, rangeStr, opts) {
    var includePre = !!(opts && opts.includePrerelease);
    var version = parse(versionStr);
    var range = parseRange(rangeStr);
    var notes = [];

    if (versionStr && versionStr.trim() && !version) {
      return { ok: false, reason: "version", notes: [{ level: "bad", text: "That isn't a valid version. It needs three numbers: major.minor.patch, like 1.4.2, with an optional -prerelease." }] };
    }
    if (!range) {
      return { ok: false, reason: "range", notes: [{ level: "bad", text: "That isn't a range Rangewell can read. Try a comparator like >=1.2.0, a caret like ^1.2.3, or a wildcard like 1.2.x." }] };
    }

    var desc = describe(rangeStr);
    var result = { ok: true, version: version ? fmt(version) : null, describe: desc, notes: notes };

    if (version) {
      var pass = range.sets.some(function (set) { return satisfiesSet(version, set, includePre); });
      var passWithPre = range.sets.some(function (set) { return satisfiesSet(version, set, true); });
      result.satisfies = pass;
      // Say which way a release version misses, so a "no" is not just a dead end.
      if (!pass && !(passWithPre && version.prerelease.length)) {
        result.miss = missReason(version, range.sets);
      }
      // The prerelease trap: it would fit if prereleases were allowed, but by
      // default a prerelease is held back.
      if (!pass && passWithPre && version.prerelease.length) {
        notes.push({ level: "warn", text: fmt(version) + " is a prerelease. By the usual rule it does not satisfy this range, because no part of the range mentions a prerelease on " + version.major + "." + version.minor + "." + version.patch + ". A package manager would skip it unless you opt in to prereleases." });
      } else if (pass && includePre && version.prerelease.length) {
        notes.push({ level: "info", text: "Prereleases are being allowed, so this prerelease counts as a match. Off by default, it would not." });
      }
      if (version.build.length) {
        notes.push({ level: "info", text: "The +" + version.build.join(".") + " build metadata is ignored when versions are compared, so it never changes the answer." });
      }
    }

    // Notes about the range itself, whatever the version is.
    if (range.sets.some(isZeroAny)) {
      notes.push({ level: "warn", text: "This range matches any version, the next breaking major release included. A dependency left this open can change under you without warning." });
    }
    if (range.sets.length === 1 && range.sets[0].length === 1 && range.sets[0][0].op === "=") {
      notes.push({ level: "info", text: "This is pinned to exactly one version, so no updates, security fixes included, come through until you change it by hand." });
    }
    if (/\^\s*0\./.test(range.raw)) {
      notes.push({ level: "info", text: "A caret on a 0.x version is stricter than on 1.x and up: before 1.0.0 a minor bump is treated as a breaking change, so ^0.2.3 only allows 0.2.x, not 0.3.0." });
    }

    return result;
  }

  return {
    parse: parse,
    isValid: isValid,
    compare: compare,
    compareMain: compareMain,
    test: test,
    format: fmt,
    parseRange: parseRange,
    isValidRange: isValidRange,
    satisfies: satisfies,
    describe: describe,
    analyze: analyze
  };
});
