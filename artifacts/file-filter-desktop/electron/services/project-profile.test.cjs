const assert = require("node:assert/strict");
const test = require("node:test");
const namingStandards = require("../../shared/naming-standards.json");
const { buildProjectProfilePayload } = require("./project-profile.cjs");

test("exports v3 project profile without buildings", () => {
  const profile = buildProjectProfilePayload("25145 Projekt", "25145", 3, namingStandards, {
    buildingMode: "multi",
    buildingCount: 4,
  });

  assert.equal(profile.projectNumber, "25145");
  assert.equal(profile.namingStandardVersion, 3);
  assert.deepEqual(profile.allowedValues.buildings, []);
  assert.equal(profile.defaults.building, "");
});

test("exports v4 project profile for a single building", () => {
  const profile = buildProjectProfilePayload("25145 Projekt", "25145", 4, namingStandards, {
    buildingMode: "single",
    buildingCount: 9,
  });

  assert.equal(profile.namingStandardVersion, 4);
  assert.deepEqual(profile.allowedValues.buildings.map((building) => building.code), ["A", "X"]);
  assert.equal(profile.defaults.building, "A");
});

test("exports v4 project profile for multiple buildings", () => {
  const profile = buildProjectProfilePayload("25145 Projekt", "25145", 4, namingStandards, {
    buildingMode: "multi",
    buildingCount: 3,
  });

  assert.equal(profile.namingStandardVersion, 4);
  assert.deepEqual(profile.allowedValues.buildings.map((building) => building.code), ["A", "B", "C", "X"]);
  assert.equal(profile.defaults.building, "A");
});
