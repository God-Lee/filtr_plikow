const assert = require("node:assert/strict");
const test = require("node:test");
const namingStandards = require("../../shared/naming-standards.json");
const { buildAllowedSegmentValues, parseFileName } = require("./file-name-rules.cjs");

const allowedSegmentValues = buildAllowedSegmentValues(namingStandards);

test("accepts a valid project file name", () => {
  const result = parseFileName("25145-PW-AR-PRO-P0-A01-R00-S1.pdf", "25145", allowedSegmentValues);

  assert.equal(result.isValid, true);
  assert.equal(result.invalidReason, null);
  assert.equal(result.parsedSegments.projectNumber, "25145");
});

test("rejects a file name with wrong segment count", () => {
  const result = parseFileName("25145-PW-AR.pdf", "25145", allowedSegmentValues);

  assert.equal(result.isValid, false);
  assert.match(result.invalidReason, /Oczekiwano 8 segmentów/);
});

test("rejects a file name with a different project number", () => {
  const result = parseFileName("99999-PW-AR-PRO-P0-A01-R00-S1.pdf", "25145", allowedSegmentValues);

  assert.equal(result.isValid, false);
  assert.match(result.invalidReason, /Numer projektu/);
  assert.equal(result.parsedSegments.projectNumber, null);
});

test("rejects unknown phase, discipline and document type values", () => {
  const result = parseFileName("25145-QQ-ZZ-ABCDE-P0-A01-R00-S1.pdf", "25145", allowedSegmentValues);

  assert.equal(result.isValid, false);
  assert.match(result.invalidReason, /Faza/);
  assert.match(result.invalidReason, /Branża/);
  assert.match(result.invalidReason, /Typ/);
  assert.equal(result.parsedSegments, null);
});

test("rejects an invalid revision code", () => {
  const result = parseFileName("25145-PW-AR-PRO-P0-A01-X99-S1.pdf", "25145", allowedSegmentValues);

  assert.equal(result.isValid, false);
  assert.match(result.invalidReason, /Rewizja/);
  assert.equal(result.parsedSegments.revision, null);
});

test("rejects W00 revision", () => {
  const result = parseFileName("25145-PW-AR-PRO-P0-A01-W00-S1.pdf", "25145", allowedSegmentValues);

  assert.equal(result.isValid, false);
  assert.match(result.invalidReason, /Rewizja/);
  assert.equal(result.parsedSegments.revision, null);
});

test("rejects W0X revision", () => {
  const result = parseFileName("25145-PW-AR-PRO-P0-A01-W0X-S1.pdf", "25145", allowedSegmentValues);

  assert.equal(result.isValid, false);
  assert.match(result.invalidReason, /Rewizja/);
  assert.equal(result.parsedSegments.revision, null);
});

test("rejects a drawing number that does not match discipline prefix", () => {
  const result = parseFileName("25145-PW-AR-PRO-P0-K01-R00-S1.pdf", "25145", allowedSegmentValues);

  assert.equal(result.isValid, false);
  assert.match(result.invalidReason, /Numer/);
  assert.equal(result.parsedSegments.drawingNumber, null);
});

test("reports multiple segment issues together", () => {
  const result = parseFileName("99999-QQ-ZZ-ABCDE-P0-K01-X99-S9.pdf", "25145", allowedSegmentValues);

  assert.equal(result.isValid, false);
  assert.match(result.invalidReason, /Błędy w segmentach/);
  assert.match(result.invalidReason, /Numer projektu/);
  assert.match(result.invalidReason, /Faza/);
  assert.match(result.invalidReason, /Rewizja/);
  assert.equal(result.parsedSegments, null);
});
