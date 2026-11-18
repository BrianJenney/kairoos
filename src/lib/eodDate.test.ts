import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { eodReportDateFromInstant, formatIsoDate, parseReportDate, reportDateForSubmission } from "./eodDate";

describe("end-of-day dates", () => {
  it("counts a submission before 6:00 AM New York as the previous day", () => {
    // 1:30 AM EST on Nov 19, 2026.
    const late = eodReportDateFromInstant(new Date("2026-11-19T06:30:00.000Z"));
    assert.equal(formatIsoDate(late), "2026-11-18");

    // 5:59 AM EDT on July 15, 2026.
    const beforeCutoff = eodReportDateFromInstant(new Date("2026-07-15T09:59:00.000Z"));
    assert.equal(formatIsoDate(beforeCutoff), "2026-07-14");
  });

  it("keeps a submission from 6:00 AM New York on that calendar day", () => {
    const est = eodReportDateFromInstant(new Date("2026-11-19T11:00:00.000Z"));
    assert.equal(formatIsoDate(est), "2026-11-19");

    const edt = eodReportDateFromInstant(new Date("2026-07-15T10:00:00.000Z"));
    assert.equal(formatIsoDate(edt), "2026-07-15");
  });

  it("prefers an explicit report date over the submission clock", () => {
    const explicit = parseReportDate("11/02/2026");
    const date = reportDateForSubmission({
      explicitDate: explicit,
      submittedAt: new Date("2026-11-19T06:30:00.000Z"),
    });
    assert.equal(formatIsoDate(date), "2026-11-02");
  });

  it("rejects impossible calendar dates", () => {
    assert.equal(parseReportDate("02/31/2026"), null);
    assert.equal(formatIsoDate(parseReportDate("2026-03-15")!), "2026-03-15");
  });
});
