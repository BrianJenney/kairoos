import { matchByName } from "@/lib/nameMatch";

export interface AttributionInput {
  clientName: string | null;
  offerName: string | null;
  clients: { id: string; name: string }[];
  offers: { id: string; name: string; clientId: string }[];
  callerOfferIds: string[];
}

export interface Attribution {
  clientId: string | null;
  offerId: string | null;
  warning: string | null;
}

// A named client always wins. A typo or an ambiguous name does not fall through
// onto whatever client the caller happens to be assigned to.
export function resolveEodClient(input: AttributionInput): Attribution {
  const callerOffers = input.offers.filter((offer) => input.callerOfferIds.includes(offer.id));
  let clientId: string | null = null;

  if (input.clientName?.trim()) {
    const matched = matchByName(input.clients, input.clientName);
    if (matched === "ambiguous") {
      return { clientId: null, offerId: null, warning: `Ambiguous client "${input.clientName.trim()}"` };
    }
    if (!matched) {
      return { clientId: null, offerId: null, warning: `Unknown client "${input.clientName.trim()}"` };
    }
    clientId = matched.id;
  } else {
    const clientIds = [...new Set(callerOffers.map((offer) => offer.clientId))];
    if (clientIds.length === 1) {
      clientId = clientIds[0];
    } else if (clientIds.length === 0) {
      return {
        clientId: null,
        offerId: null,
        warning: "No client on the report, and this caller is not assigned to one.",
      };
    } else {
      return {
        clientId: null,
        offerId: null,
        warning: "No client on the report, and this caller works more than one client.",
      };
    }
  }

  const offersForClient = input.offers.filter((offer) => offer.clientId === clientId);
  if (input.offerName?.trim()) {
    const matchedOffer = matchByName(offersForClient, input.offerName);
    if (matchedOffer && matchedOffer !== "ambiguous") {
      return { clientId, offerId: matchedOffer.id, warning: null };
    }
  }

  const callerOffersForClient = callerOffers.filter((offer) => offer.clientId === clientId);
  if (callerOffersForClient.length === 1) {
    return { clientId, offerId: callerOffersForClient[0].id, warning: null };
  }
  if (offersForClient.length === 1) {
    return { clientId, offerId: offersForClient[0].id, warning: null };
  }
  return { clientId, offerId: null, warning: null };
}
