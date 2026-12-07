# Bounded braces fork

Upstream: micromatch/braces 3.0.3, MIT (original LICENSE retained).
Advisory: https://github.com/advisories/GHSA-vfj7-8cjw-p6xm (no published fix when checked 2026-10-03).

This is a local security fork, not an upstream version upgrade. The root override
uses this package wherever dependencies request `braces`. Changes are visible in
Git: input nesting and public AST depth are bounded to 128 before recursive
walkers run, cyclic/shared ASTs are rejected, ranges cannot exceed 1,000 items,
and expansion append operations enforce output and memory bounds. Patterns within
these bounds retain the upstream implementation and API. Extremely deep/large
patterns now fail with an explicit RangeError.

The root explicitly includes `fill-range` because npm file overrides resolve this
fork through a local link; its recursive helpers must resolve their dependency
from the workspace in both full and production-only installs.

Run `node scripts/test-braces-safety.mjs` for compatibility and adversarial cases.
Keep this local component in the SBOM. Registry audit does not independently
certify a local fork; these tests are a separate mandatory security gate. Replace
the fork when a reviewed upstream fix is available and passes the same tests.
