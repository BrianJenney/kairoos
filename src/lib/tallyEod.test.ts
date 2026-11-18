import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_TALLY_FORM_ID, parseTallyPayload } from "./tallyEod";

describe("Tally end-of-day payload", () => {
  it("reads the Kairo form fields, including a multiple-choice client", () => {
    const parsed = parseTallyPayload({
      eventId: "evt-1",
      eventType: "FORM_RESPONSE",
      data: {
        responseId: "resp-1",
        formId: DEFAULT_TALLY_FORM_ID,
        createdAt: "2026-11-19T06:30:00.000Z",
        fields: [
          { label: "Email", type: "INPUT_EMAIL", value: "ada@kairo.example" },
          { label: "Client", type: "MULTIPLE_CHOICE", value: ["opt_abc"], options: [{ id: "opt_abc", text: "ABCNS" }] },
          { label: "Calls made", type: "INPUT_NUMBER", value: 80 },
          { label: "Contacts", type: "INPUT_NUMBER", value: "12" },
          { label: "Set calls", type: "INPUT_NUMBER", value: 3 },
          { label: "Conversions", type: "INPUT_NUMBER", value: 1 },
          { label: "Observations", value: "Gatekeeper heavy" },
          { label: "Problems", value: "Bad numbers" },
          { label: "Wins", value: "Booked the COO" },
          { label: "Objections", value: "Send info" },
          { label: "Notes", value: "Follow up Friday" },
        ],
      },
    });

    assert.ok(!("error" in parsed));
    if ("error" in parsed) return;
    assert.equal(parsed.formId, "Y5XvbB");
    assert.equal(parsed.responseId, "resp-1");
    assert.equal(parsed.email, "ada@kairo.example");
    assert.equal(parsed.clientName, "ABCNS");
    assert.equal(parsed.dials, 80);
    assert.equal(parsed.pickups, 12);
    assert.equal(parsed.sets, 3);
    assert.equal(parsed.leads, 1);
    assert.equal(parsed.observations, "Gatekeeper heavy");
    assert.equal(parsed.objections, "Send info");
    assert.equal(parsed.notes, "Follow up Friday");
  });

  it("does not treat a caller name as the client", () => {
    const parsed = parseTallyPayload({
      data: {
        fields: [
          { label: "Caller name", value: "Ada Lovelace" },
          { label: "Client name", value: "RICFIT" },
          { label: "Calls", value: 10 },
        ],
      },
    });
    assert.ok(!("error" in parsed));
    if ("error" in parsed) return;
    assert.equal(parsed.callerName, "Ada Lovelace");
    assert.equal(parsed.clientName, "RICFIT");
    assert.equal(parsed.dials, 10);
  });
});
