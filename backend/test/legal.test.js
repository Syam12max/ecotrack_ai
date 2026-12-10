
const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const LegalAct = require("../src/models/LegalAct");

const userId = new mongoose.Types.ObjectId();

function createValidAct(overrides = {}) {
  return new LegalAct({
    title: "Forest Conservation Act",
    shortTitle: "FCA",
    jurisdiction: "India Central",
    category: "forest",
    year: 1980,
    actNumber: "69 of 1980",
    summary: "Forest conservation legislation.",
    sourceAuthority: "Government of India",
    officialSourceUrl: "https://www.indiacode.nic.in/",
    sourceReference: "Official legislation reference",
    createdBy: userId,
    ...overrides
  });
}

test("LegalAct uses the legal_acts collection and timestamps", () => {
  assert.equal(LegalAct.collection.collectionName, "legal_acts");
  assert.equal(LegalAct.schema.options.timestamps, true);
});

test("valid India Central legal act passes schema validation", async () => {
  const act = createValidAct();

  await act.validate();

  assert.equal(act.jurisdiction, "India Central");
  assert.equal(act.category, "forest");
  assert.equal(act.sourceStatus, "pending");
  assert.equal(act.sourceVerifiedAt, null);
  assert.equal(act.sourceVerifiedBy, null);
});

test("valid Telangana legal act passes schema validation", async () => {
  const act = createValidAct({
    jurisdiction: "Telangana",
    category: "wildlife"
  });

  await act.validate();

  assert.equal(act.jurisdiction, "Telangana");
  assert.equal(act.category, "wildlife");
});

test("LegalAct rejects unsupported jurisdiction", async () => {
  const act = createValidAct({
    jurisdiction: "Andhra Pradesh"
  });

  await assert.rejects(act.validate(), error => {
    assert.ok(error.errors.jurisdiction);
    return true;
  });
});

test("LegalAct rejects unsupported category", async () => {
  const act = createValidAct({
    category: "agriculture"
  });

  await assert.rejects(act.validate(), error => {
    assert.ok(error.errors.category);
    return true;
  });
});

test("LegalAct rejects unsupported source verification status", async () => {
  const act = createValidAct({
    sourceStatus: "approved"
  });

  await assert.rejects(act.validate(), error => {
    assert.ok(error.errors.sourceStatus);
    return true;
  });
});

test("LegalAct requires official source metadata and creator", async () => {
  const act = new LegalAct({
    title: "Incomplete legal act",
    jurisdiction: "India Central",
    category: "forest"
  });

  await assert.rejects(act.validate(), error => {
    assert.ok(error.errors.sourceAuthority);
    assert.ok(error.errors.officialSourceUrl);
    assert.ok(error.errors.sourceReference);
    assert.ok(error.errors.createdBy);
    return true;
  });
});

test("LegalAct validates year boundaries", async () => {
  const invalidAct = createValidAct({
    year: 1700
  });

  await assert.rejects(invalidAct.validate(), error => {
    assert.ok(error.errors.year);
    return true;
  });

  const validAct = createValidAct({
    year: 1980
  });

  await validAct.validate();
});

test("LegalAct validates required section numbers", async () => {
  const invalidAct = createValidAct({
    sections: [
      {
        title: "Forest protection",
        summary: "Section summary"
      }
    ]
  });

  await assert.rejects(invalidAct.validate(), error => {
    assert.ok(error.errors["sections.0.sectionNumber"]);
    return true;
  });
});

test("LegalAct accepts valid sections and source verification metadata", async () => {
  const verifiedAt = new Date();

  const act = createValidAct({
    sourceStatus: "verified",
    sourceVerifiedAt: verifiedAt,
    sourceVerifiedBy: userId,
    sections: [
      {
        sectionNumber: "1",
        title: "Short title and commencement",
        summary: "Details of the section.",
        officialSourceUrl: "https://www.indiacode.nic.in/",
        sourceReference: "Section 1"
      }
    ]
  });

  await act.validate();

  assert.equal(act.sections.length, 1);
  assert.equal(act.sections[0].sectionNumber, "1");
  assert.equal(act.sourceStatus, "verified");
  assert.equal(String(act.sourceVerifiedBy), String(userId));
});

test("LegalAct declares jurisdiction and text-search indexes", () => {
  const indexes = LegalAct.schema.indexes();

  assert.ok(
    indexes.some(([fields]) =>
      fields.jurisdiction === 1 &&
      fields.category === 1 &&
      fields.year === -1
    )
  );

  assert.ok(
    indexes.some(([fields]) =>
      fields.title === "text" &&
      fields.shortTitle === "text" &&
      fields["sections.title"] === "text"
    )
  );
});
