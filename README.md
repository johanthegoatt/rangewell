# Rangewell

[![test](https://github.com/johanthegoatt/rangewell/actions/workflows/test.yml/badge.svg)](https://github.com/johanthegoatt/rangewell/actions/workflows/test.yml)

Put in a version and a range, and Rangewell tells you whether the version fits,
then reads the range back in plain words. It's the same check a package manager
makes before it installs a dependency. It runs entirely in the browser.

A version is `major.minor.patch`, with an optional `-prerelease` and `+build`:

```
1.4.2            1.4.2-rc.1            2.0.0-alpha.3+build.57
```

A range is one or more comparator sets. The shorthands most lock files use are
just a shorter way of writing a floor and a ceiling, so Rangewell expands them
and shows you the real bounds:

```
^1.2.3   is   >=1.2.3  <2.0.0
~1.2.3   is   >=1.2.3  <1.3.0
1.2.x    is   >=1.2.0  <1.3.0
```

## What it tells you

- **Does it fit?** A plain yes or no for the version against the range.
- **What the range means.** The shorthand spelled out as a floor and a ceiling,
  so you can see exactly what it lets through.
- **Which way a no goes.** When a version doesn't fit, Rangewell says whether it
  is below the lowest the range allows or at or past the top, so the answer points
  somewhere instead of just stopping at "no".
- **The notes that save you.** A range left wide open (`*`) that can pull the
  next breaking major, a version pinned to exactly one release, the stricter way
  a caret behaves on `0.x`, and the prerelease rule below.

## The prerelease rule people trip on

A prerelease like `2.0.0-rc.1` does **not** satisfy `^2.0.0` by default, even
though the numbers are in range. A version with a prerelease tag only fits a
comparator set when some comparator in that set is itself a prerelease on the
same `major.minor.patch`. This is what stops a release candidate from quietly
installing in place of a stable release. Rangewell keeps this rule, points it
out when it's the reason for a no, and lets you turn it off with a checkbox when
you really do want prereleases.

## Where the rules come from

The behaviour follows the [Semantic Versioning](https://semver.org/) spec and
[node-semver](https://github.com/npm/node-semver), the library npm and yarn use
to resolve versions. The prerelease precedence chain
(`alpha` < `alpha.1` < `alpha.beta` < `beta` < `beta.2` < `beta.11` < `rc.1` <
the release) is checked against the spec's own example in the tests.

## How the check works

The version parser, the comparison, the range expansion and the satisfy logic
all live in [`src/core.js`](src/core.js) with no DOM and no network, so the same
file runs in the page and under `node --test`.

Worked example:

```js
const R = require("./src/core.js");
R.satisfies("1.4.2", "^1.2.3");                       // true
R.satisfies("2.0.0", "^1.2.3");                       // false
R.satisfies("1.2.3-rc.1", "^1.2.0");                  // false (prerelease held back)
R.satisfies("1.2.3-rc.1", "^1.2.0", { includePrerelease: true }); // true
R.describe("^1.2.3").summary;  // "From 1.2.3 up to, but not including, 2.0.0."
```

## Privacy

Everything happens in your browser. The page is served with a
Content-Security-Policy whose `connect-src 'none'` blocks every network
connection, so nothing you type can leave the page even by accident.

## Run the tests

```
npm test
```

## Licence

MIT.
