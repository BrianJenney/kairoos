import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveEodClient } from "./eodAttribution";

const clients = [
  { id: "abcns", name: "ABCNS" },
  { id: "alvearium", name: "ALVEARIUM CYBER" },
  { id: "ricfit", name: "RICFIT" },
  { id: "society", name: "SOCIETY WEB SOLUTIONS" },
];

const offers = [
  { id: "abcns-offer", name: "Outbound", clientId: "abcns" },
  { id: "ricfit-offer", name: "Outbound", clientId: "ricfit" },
  { id: "society-offer", name: "Sites", clientId: "society" },
];

describe("end-of-day client attribution", () => {
  it("uses the named client even when the caller also works another account", () => {
    const result = resolveEodClient({
      clientName: "ABCNS",
      offerName: null,
      clients,
      offers,
      callerOfferIds: ["abcns-offer", "ricfit-offer"],
    });
    assert.deepEqual(result, { clientId: "abcns", offerId: "abcns-offer", warning: null });
  });

  it("does not guess a client when the name is unknown or ambiguous", () => {
    const unknown = resolveEodClient({
      clientName: "ABXNS",
      offerName: null,
      clients,
      offers,
      callerOfferIds: ["ricfit-offer"],
    });
    assert.equal(unknown.clientId, null);
    assert.match(unknown.warning ?? "", /Unknown client/);

    const ambiguous = resolveEodClient({
      clientName: "web",
      offerName: null,
      clients: [...clients, { id: "other-web", name: "WEB WIDGETS" }],
      offers,
      callerOfferIds: ["society-offer"],
    });
    assert.equal(ambiguous.clientId, null);
    assert.match(ambiguous.warning ?? "", /Ambiguous/);
  });

  it("uses the caller's only client when the report does not name one", () => {
    const result = resolveEodClient({
      clientName: null,
      offerName: null,
      clients,
      offers,
      callerOfferIds: ["ricfit-offer"],
    });
    assert.equal(result.clientId, "ricfit");
    assert.equal(result.offerId, "ricfit-offer");
  });

  it("leaves a multi-client caller unattributed when the report names nobody", () => {
    const result = resolveEodClient({
      clientName: null,
      offerName: null,
      clients,
      offers,
      callerOfferIds: ["abcns-offer", "ricfit-offer"],
    });
    assert.equal(result.clientId, null);
    assert.match(result.warning ?? "", /more than one/);
  });

  it("matches a shortened client name when only one client fits", () => {
    const result = resolveEodClient({
      clientName: "Alvearium",
      offerName: null,
      clients,
      offers: [{ id: "alv", name: "Retainers", clientId: "alvearium" }],
      callerOfferIds: [],
    });
    assert.equal(result.clientId, "alvearium");
    assert.equal(result.offerId, "alv");
  });
});
