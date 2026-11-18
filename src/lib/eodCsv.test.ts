import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseEodCsv } from "./eodCsv";
import { formatIsoDate } from "./eodDate";

const SHEET = `Kairo EOD Master
Date,Caller,Email,Client,Calls made,Contacts,Meetings booked,Conversions,Observations,Problems,Wins,Objections
11/18/2026,Ada,ada@kairo.example,ABCNS,"80","12",3,1,"Said ""not now""","No-shows","Booked COO","Price"
11/18/2026,Bea,bea@kairo.example,RICFIT,40,5,1,0,,,,
`;

describe("EOD CSV import", () => {
  it("reads a sheet export and keeps each row on its own client", () => {
    const rows = parseEodCsv(SHEET);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].error, null);
    assert.equal(formatIsoDate(rows[0].reportDate!), "2026-11-18");
    assert.equal(rows[0].clientName, "ABCNS");
    assert.equal(rows[0].dials, 80);
    assert.equal(rows[0].observations, 'Said "not now"');
    assert.equal(rows[1].clientName, "RICFIT");
    assert.equal(rows[1].sets, 1);
    assert.notEqual(rows[0].clientName, rows[1].clientName);
  });

  it("fills a blank client from the tab name without overwriting a named client", () => {
    const rows = parseEodCsv("Date,Email,Client,Calls\n2026-11-18,ada@kairo.example,,20\n2026-11-18,bea@kairo.example,RICFIT,10\n", {
      clientName: "ABCNS",
    });
    assert.equal(rows[0].clientName, "ABCNS");
    assert.equal(rows[1].clientName, "RICFIT");
  });

  it("reports a missing header instead of inventing rows", () => {
    const rows = parseEodCsv("hello\nworld\n");
    assert.equal(rows.length, 1);
    assert.match(rows[0].error ?? "", /header/i);
  });
});
