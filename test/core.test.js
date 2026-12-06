"use strict";
const test = require("node:test");
const assert = require("node:assert");
const R = require("../src/core.js");

test("parses a plain version", () => {
  const v = R.parse("1.4.2");
  assert.strictEqual(v.major, 1);
  assert.strictEqual(v.minor, 4);
  assert.strictEqual(v.patch, 2);
  assert.deepStrictEqual(v.prerelease, []);
});

test("parses a prerelease and build, tolerates a leading v", () => {
  const v = R.parse("v2.0.0-rc.1+build.57");
  assert.strictEqual(v.major, 2);
  assert.deepStrictEqual(v.prerelease, ["rc", "1"]);
  assert.deepStrictEqual(v.build, ["build", "57"]);
});

test("rejects junk and a leading zero in a numeric prerelease", () => {
  assert.strictEqual(R.parse("1.2"), null);
  assert.strictEqual(R.parse("1.2.3.4"), null);
  assert.strictEqual(R.parse("banana"), null);
  assert.strictEqual(R.parse("1.0.0-01"), null);
  assert.ok(R.parse("1.0.0-0"));
  assert.ok(R.parse("1.0.0-alpha.0"));
});

test("compares by major, then minor, then patch", () => {
  assert.strictEqual(R.compare(R.parse("1.0.0"), R.parse("2.0.0")), -1);
  assert.strictEqual(R.compare(R.parse("1.2.0"), R.parse("1.1.9")), 1);
  assert.strictEqual(R.compare(R.parse("1.2.3"), R.parse("1.2.3")), 0);
});

test("a release outranks its own prerelease", () => {
  assert.strictEqual(R.compare(R.parse("1.0.0"), R.parse("1.0.0-rc.1")), 1);
  assert.strictEqual(R.compare(R.parse("1.0.0-rc.1"), R.parse("1.0.0")), -1);
});

test("prerelease precedence: numeric below text, longer wins when equal so far", () => {
  // From the semver spec's own example chain.
  const chain = ["1.0.0-alpha", "1.0.0-alpha.1", "1.0.0-alpha.beta", "1.0.0-beta",
    "1.0.0-beta.2", "1.0.0-beta.11", "1.0.0-rc.1", "1.0.0"];
  for (let i = 0; i < chain.length - 1; i++) {
    assert.strictEqual(R.compare(R.parse(chain[i]), R.parse(chain[i + 1])), -1, chain[i] + " < " + chain[i + 1]);
  }
});

test("build metadata does not change ordering", () => {
  assert.strictEqual(R.compare(R.parse("1.0.0+a"), R.parse("1.0.0+b")), 0);
});

test("caret on 1.x allows up to the next major", () => {
  assert.ok(R.satisfies("1.4.2", "^1.2.3"));
  assert.ok(R.satisfies("1.2.3", "^1.2.3"));
  assert.ok(!R.satisfies("2.0.0", "^1.2.3"));
  assert.ok(!R.satisfies("1.2.2", "^1.2.3"));
  assert.strictEqual(R.describe("^1.2.3").summary, "From 1.2.3 up to, but not including, 2.0.0.");
});

test("caret on 0.x is stricter", () => {
  assert.ok(R.satisfies("0.2.9", "^0.2.3"));
  assert.ok(!R.satisfies("0.3.0", "^0.2.3"));
  assert.ok(R.satisfies("0.0.3", "^0.0.3"));
  assert.ok(!R.satisfies("0.0.4", "^0.0.3"));
});

test("tilde pins the minor when it is given", () => {
  assert.ok(R.satisfies("1.2.9", "~1.2.3"));
  assert.ok(!R.satisfies("1.3.0", "~1.2.3"));
  assert.ok(R.satisfies("1.9.9", "~1"));
  assert.ok(!R.satisfies("2.0.0", "~1"));
});

test("x-ranges open a field", () => {
  assert.ok(R.satisfies("1.2.9", "1.2.x"));
  assert.ok(!R.satisfies("1.3.0", "1.2.x"));
  assert.ok(R.satisfies("1.9.9", "1.x"));
  assert.ok(!R.satisfies("2.0.0", "1.x"));
  assert.ok(R.satisfies("5.5.5", "*"));
});

test("hyphen ranges set both ends, partials fill as the spec says", () => {
  assert.ok(R.satisfies("1.2.3", "1.2.3 - 2.3.4"));
  assert.ok(R.satisfies("2.3.4", "1.2.3 - 2.3.4"));
  assert.ok(!R.satisfies("2.3.5", "1.2.3 - 2.3.4"));
  assert.ok(R.satisfies("2.3.9", "1.2.3 - 2.3")); // "- 2.3" means < 2.4.0
  assert.ok(!R.satisfies("2.4.0", "1.2.3 - 2.3"));
});

test("comparators with partials round the open field", () => {
  assert.ok(R.satisfies("1.3.0", ">1.2"));   // >1.2 means >=1.3.0
  assert.ok(!R.satisfies("1.2.9", ">1.2"));
  assert.ok(R.satisfies("1.2.9", "<=1.2"));  // <=1.2 means <1.3.0
  assert.ok(!R.satisfies("1.3.0", "<=1.2"));
  assert.ok(R.satisfies("1.0.0", ">=1"));
});

test("and within a set, or across sets", () => {
  assert.ok(R.satisfies("1.5.0", ">=1.2.0 <2.0.0"));
  assert.ok(!R.satisfies("2.0.1", ">=1.2.0 <2.0.0"));
  assert.ok(R.satisfies("1.5.0", "^1.0.0 || ^2.0.0"));
  assert.ok(R.satisfies("2.5.0", "^1.0.0 || ^2.0.0"));
  assert.ok(!R.satisfies("3.0.0", "^1.0.0 || ^2.0.0"));
});

test("the prerelease trap: held back by default, allowed when the range names one", () => {
  assert.ok(!R.satisfies("1.2.3-rc.1", "^1.2.0"));
  assert.ok(R.satisfies("1.2.3-rc.1", "^1.2.0", { includePrerelease: true }));
  // A prerelease satisfies only on the tuple a range prerelease names.
  assert.ok(R.satisfies("1.2.3-rc.2", ">=1.2.3-rc.1 <2.0.0"));
  assert.ok(!R.satisfies("1.2.4-rc.1", ">=1.2.3-rc.1 <2.0.0"));
});

test("a release still satisfies a range even if written with a prerelease bound", () => {
  assert.ok(R.satisfies("1.5.0", ">=1.2.3-rc.1 <2.0.0"));
});

test("invalid input is reported, not crashed", () => {
  assert.strictEqual(R.analyze("not-a-version", "^1.0.0").reason, "version");
  assert.strictEqual(R.analyze("1.0.0", "@@@").reason, "range");
  assert.strictEqual(R.isValidRange("^1.2.3"), true);
  assert.strictEqual(R.isValidRange("<<"), false);
});

test("analyze flags a wide-open range and a pinned one", () => {
  const open = R.analyze("9.9.9", "*");
  assert.ok(open.satisfies);
  assert.ok(open.notes.some(n => /any version/.test(n.text)));
  const pinned = R.analyze("1.2.3", "1.2.3");
  assert.ok(pinned.notes.some(n => /pinned/.test(n.text)));
});

test("analyze explains the 0.x caret", () => {
  const a = R.analyze("0.3.0", "^0.2.3");
  assert.strictEqual(a.satisfies, false);
  assert.ok(a.notes.some(n => /stricter/.test(n.text)));
});

test("describe reads a range back in words", () => {
  assert.strictEqual(R.describe("~1.2.3").summary, "From 1.2.3 up to, but not including, 1.3.0.");
  assert.strictEqual(R.describe("1.2.3").summary, "Exactly 1.2.3.");
  assert.strictEqual(R.describe(">=1.2.0 <2.0.0").summary, "From 1.2.0 up to, but not including, 2.0.0.");
  assert.strictEqual(R.describe("*").summary, "Any version at all.");
});

test("analyze says which way a version misses", () => {
  var below = R.analyze("1.1.0", "^1.2.0");
  assert.strictEqual(below.satisfies, false);
  assert.match(below.miss, /below 1\.2\.0/);
  var above = R.analyze("2.0.0", "^1.2.0");
  assert.strictEqual(above.satisfies, false);
  assert.match(above.miss, /at or past 2\.0\.0/);
  var fits = R.analyze("1.5.0", "^1.2.0");
  assert.ok(!fits.miss);
});

test("a version in the gap between two OR'd ranges gets no single reason", () => {
  // 2.5.0 is above ^1 and below ^3, so neither 'below all' nor 'above all' holds.
  var mid = R.analyze("2.5.0", "^1.0.0 || ^3.0.0");
  assert.strictEqual(mid.satisfies, false);
  assert.strictEqual(mid.miss || null, null);
});
