import { overrideDirectory, type Directory } from "./directory";

export const TEST_DIRECTORY: Directory = {
  offers: [
    {
      key: "kairo",
      canonical: "Kairo",
      aliases: ["kairo", "kairos", "kairos scales"],
      emails: ["founder@kairo.example"],
      domains: [],
    },
    {
      key: "sunny-image-media",
      canonical: "Sunny Image Media",
      aliases: ["sunny image media", "sunny media", "sunny imagemedia", "sim"],
      emails: [
        "owner@sunnyimagemedia.example",
        "community@sunnyimagemedia.example",
      ],
      domains: ["sunnyimagemedia.example"],
    },
    {
      key: "gymfit",
      canonical: "GymFit",
      aliases: ["gymfit", "gym fit"],
      emails: ["coach@gymfittraining.example"],
      domains: [],
    },
    {
      key: "qx9",
      canonical: "QX9 Creative Solutions",
      aliases: ["qx9", "qx9 creative solutions", "qx9 creative", "qx 9"],
      emails: [],
      domains: [],
    },
  ],
  pilotOfferKey: "sunny-image-media",
  callerEmailAliases: {
    "rebeccasmithee76@mail.example": "rebeccaeleven@mail.example",
  },
  callerNameAliases: {
    "rebecca smithee": "rebeccaeleven@mail.example",
    "smithee rebecca": "rebeccaeleven@mail.example",
    "ostra marcelin": "marcelin.ostra7009@mail.example",
    "marcelin ostra": "marcelin.ostra7009@mail.example",
    "marcele ostra": "marcelin.ostra7009@mail.example",
    marcele: "marcelin.ostra7009@mail.example",
  },
  tallyForms: {
    eod: ["EodF01"],
    handoff: ["HndF01"],
    playerHandoff: {
      formId: "PlrF01",
      offer: "GymFit",
    },
  },
};

export const PILOT_OFFER_KEY = TEST_DIRECTORY.pilotOfferKey;

overrideDirectory(TEST_DIRECTORY);
