import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TEST_DIRECTORY } from "./testDirectory";
import {
  DirectoryEditError,
  removeCallerMatch,
  removeOffer,
  setCallerMatch,
  updateSettings,
  upsertOffer,
} from "./directoryEdits";
import { canonicalizeOfferName, offerFromClientEmail } from "./offers";
import { overrideDirectory } from "./directory";
import { resolveIdentity } from "./roster";

describe("directory editing", () => {
  it("adds a client that the lookups then find", () => {
    const next = upsertOffer(TEST_DIRECTORY, {
      canonical: "North Star Dental",
      aliases: "NSD, north star",
      emails: "Owner@NorthStar.example",
      domains: "@northstar.example",
    });
    const added = next.offers.find((offer) => offer.key === "north-star-dental");
    assert.deepEqual(added?.aliases, ["north star dental", "nsd", "north star"]);
    assert.deepEqual(added?.emails, ["owner@northstar.example"]);
    assert.deepEqual(added?.domains, ["northstar.example"]);
    overrideDirectory(next);
    try {
      assert.equal(canonicalizeOfferName("NORTH STAR")?.key, "north-star-dental");
      assert.equal(offerFromClientEmail("anyone@northstar.example")?.key, "north-star-dental");
    } finally {
      overrideDirectory(TEST_DIRECTORY);
    }
  });

  it("refuses a duplicate client or a name another client already uses", () => {
    assert.throws(
      () => upsertOffer(TEST_DIRECTORY, { canonical: "Sunny Image Media", aliases: "", emails: "", domains: "" }),
      DirectoryEditError,
    );
    assert.throws(
      () => upsertOffer(TEST_DIRECTORY, { canonical: "Brand New", aliases: "sunny media", emails: "", domains: "" }),
      /already used by Sunny Image Media/,
    );
    assert.throws(
      () => upsertOffer(TEST_DIRECTORY, { canonical: "Brand New", aliases: "", emails: "not an email", domains: "" }),
      /not an email/,
    );
  });

  it("renames a client and keeps the player handoff form pointing at it", () => {
    const next = upsertOffer(TEST_DIRECTORY, {
      key: "gymfit",
      canonical: "GymFit Pro",
      aliases: "gymfit, gym fit",
      emails: "coach@gymfittraining.example",
      domains: "",
    });
    assert.equal(next.offers.find((offer) => offer.key === "gymfit")?.canonical, "GymFit Pro");
    assert.equal(next.tallyForms.playerHandoff?.offer, "GymFit Pro");
  });

  it("will not remove the pilot client or the player form's client", () => {
    assert.throws(() => removeOffer(TEST_DIRECTORY, TEST_DIRECTORY.pilotOfferKey), /pilot client/);
    assert.throws(() => removeOffer(TEST_DIRECTORY, "gymfit"), /player handoff form/);
    assert.equal(removeOffer(TEST_DIRECTORY, "qx9").offers.some((offer) => offer.key === "qx9"), false);
  });

  it("adds caller matches by email or by name and removes them", () => {
    const byEmail = setCallerMatch(TEST_DIRECTORY, " Side.Inbox@Mail.example ", "jo@mail.example");
    assert.equal(byEmail.callerEmailAliases["side.inbox@mail.example"], "jo@mail.example");
    const byName = setCallerMatch(byEmail, "Jo  Smith!", "jo@mail.example");
    assert.equal(byName.callerNameAliases["jo smith"], "jo@mail.example");
    overrideDirectory(byName);
    try {
      assert.equal(resolveIdentity({ name: "jo smith" }, []).callerKey, "jo@mail.example");
    } finally {
      overrideDirectory(TEST_DIRECTORY);
    }
    const removed = removeCallerMatch(removeCallerMatch(byName, "jo smith"), "side.inbox@mail.example");
    assert.equal(removed.callerNameAliases["jo smith"], undefined);
    assert.equal(removed.callerEmailAliases["side.inbox@mail.example"], undefined);
    assert.throws(() => setCallerMatch(TEST_DIRECTORY, "jo", "nope"), /not an email/);
  });

  it("updates the pilot client and Tally forms", () => {
    const next = updateSettings(TEST_DIRECTORY, {
      pilotOfferKey: "kairo",
      eodForms: "A1, B2",
      handoffForms: "C3",
      playerFormId: "",
      playerOfferKey: "",
    });
    assert.equal(next.pilotOfferKey, "kairo");
    assert.deepEqual(next.tallyForms, { eod: ["A1", "B2"], handoff: ["C3"], playerHandoff: null });
    assert.throws(
      () => updateSettings(TEST_DIRECTORY, { pilotOfferKey: "missing", eodForms: "", handoffForms: "", playerFormId: "", playerOfferKey: "" }),
      /pilot client/,
    );
  });
});
