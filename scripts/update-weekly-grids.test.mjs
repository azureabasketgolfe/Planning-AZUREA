import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import ExcelJS from "exceljs";
import { parseWeekRange, updateWeeklyGrids } from "./update-weekly-grids.mjs";
import { loadCompetitionConfig, normalizeCompetition } from "./competition-config.mjs";

test("competition config centralizes labels and coaches", async () => {
  const competition = await loadCompetitionConfig();
  assert.equal(
    competition.categoryCodes.get(normalizeCompetition("Départementale masculine U15 - 1")),
    "DMU15-2-P2"
  );
  assert.equal(
    competition.coaches.get(normalizeCompetition("DMU15-2-P2")),
    "EVA"
  );
  assert.equal(
    competition.categoryCodes.get(normalizeCompetition("Pré régionale masculine U11 bra")),
    "PRMU11-P2"
  );
});

test("parseWeekRange handles same-month and year-crossing titles", () => {
  assert.deepEqual(
    parseWeekRange("SEMAINE DU 14 AU 20 DECEMBRE 2026"),
    { start: "2026-12-14", end: "2026-12-20" }
  );
  assert.deepEqual(
    parseWeekRange("SEMAINE DU 28 DECEMBRE 2026 AU 03 JANVIER 2027"),
    { start: "2026-12-28", end: "2027-01-03" }
  );
});

test("updateWeeklyGrids fills coaches and preserves old tabs", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "azurea-grids-"));
  t.after(async () => rm(directory, { recursive: true, force: true }));
  const workbookPath = path.join(directory, "grids.xlsx");
  const workbook = new ExcelJS.Workbook();

  const makeSchedule = (name, title, coach) => {
    const worksheet = workbook.addWorksheet(name);
    worksheet.getCell("A3").value = title;
    worksheet.getCell("A5").value = "DOMICILE";
    worksheet.getRow(6).values = [
      "ENTRAINEUR",
      "N° RENC",
      "CATEG",
      "POULE",
      "RECEVANT",
      "VISITEUR",
      "DATE",
      "HEURE",
      "LIEU",
    ];
    worksheet.getCell("A7").value = coach;
    worksheet.getCell("B7").value = "ancien numéro";
    worksheet.getRow(7).height = 20.4;
    for (let columnNumber = 1; columnNumber <= 9; columnNumber += 1) {
      const cell = worksheet.getCell(7, columnNumber);
      cell.font = { bold: true };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFFFFFFF" },
      };
      cell.border = {
        top: { style: "thin" },
        right: { style: "thin" },
        bottom: { style: "thin" },
        left: { style: "thin" },
      };
      cell.alignment = { horizontal: "center", vertical: "middle" };
    }
    worksheet.getCell("C7").fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFFF0000" },
    };
    worksheet.getCell("G7").numFmt = "dd/mm/yyyy";
    worksheet.getCell("A8").value = "EXTERIEUR";
    worksheet.getRow(9).values = [
      "ENTRAINEUR",
      "N° RENC",
      "CATEG",
      "POULE",
      "RECEVANT",
      "VISITEUR",
      "DATE",
      "HEURE",
      "LIEU",
    ];
    worksheet.getCell("A10").value = "AUTRE COACH";
    worksheet.getCell("G10").numFmt = "dd/mm/yyyy";
    worksheet.getRow(10).height = 16;
    for (let columnNumber = 1; columnNumber <= 4; columnNumber += 1) {
      worksheet.getCell(10, columnNumber).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFFF0000" },
      };
    }
    return worksheet;
  };

  const pastSheet = makeSchedule(
    "Past",
    "SEMAINE DU 14 AU 20 DECEMBRE 2026",
    "ANCIEN COACH"
  );
  pastSheet.getCell("C7").value = "NE PAS MODIFIER";
  const currentSheet = makeSchedule(
    "Current",
    "SEMAINE DU 28 DECEMBRE 2026 AU 03 JANVIER 2027",
    "COACH CONSERVE"
  );
  currentSheet.getCell("A10").value = "AUTRE COACH CONSERVE";
  await workbook.xlsx.writeFile(workbookPath);

  const matches = [
    {
      id: "1",
      date: "2026-12-30T14:30",
      numero: null,
      categorie: "Départementale masculine U15 - 1",
      domicile: "U15 M1",
      exterieur: "OLYMPIQUE CARROS BASKET BALL",
      clubDomicile: true,
      poule: "Poule A",
      salle: "GYMNASE JACQUES ALLINEI, adresse",
    },
    {
      id: "3",
      date: "2026-12-30T09:00",
      numero: null,
      categorie: "Départementale masculine U15 - 1",
      domicile: "U15 M1",
      exterieur: "BASKET AZUR CLUB",
      clubDomicile: true,
      poule: "Poule A",
      salle: "SALLE BRANCOLAR, adresse",
    },
    {
      id: "4",
      date: "2026-12-30T10:00",
      numero: null,
      categorie: "Pré nationale féminine",
      domicile: "SENIOR F1",
      exterieur: "US CAGNES SUR MER",
      clubDomicile: true,
      poule: "Poule A",
      salle: "SALLE SALUSSE SANTONI, adresse",
    },
    {
      id: "5",
      date: "2026-12-30T11:00",
      numero: null,
      categorie: "Départementale masculine U11 - Division 4",
      domicile: "U11 M3",
      exterieur: "BASKET AZUR CLUB",
      clubDomicile: true,
      poule: "Poule A",
      salle: "GYMNASE JACQUES ALLINEI, adresse",
    },
    {
      id: "6",
      date: "2026-12-30T15:00",
      numero: null,
      categorie: "Régionale masculine U18 - Division 2 - Phase 2",
      domicile: "U18 M1",
      exterieur: "TOULON BASKETBALL",
      clubDomicile: true,
      poule: "R3-Ph2 B",
      salle: "GYMNASE JACQUES ALLINEI, adresse",
    },
    {
      id: "2",
      date: "2027-01-02",
      numero: null,
      categorie: "NATIONALE FEMININE 2",
      domicile: "Adversaire Inconnu",
      exterieur: "SENIOR F1",
      clubDomicile: false,
      poule: "Poule A",
      salle: "Extérieur (Adversaire Inconnu)",
    },
  ];

  const requestedNumbers = [];
  const getMatchNumber = async (id) => {
    requestedNumbers.push(String(id));
    return `N-${id}`;
  };
  const result = await updateWeeklyGrids(matches, {
    workbookPath,
    today: "2026-12-21",
    getMatchNumber,
  });
  assert.equal(result.updatedSheets, 1);
  assert.equal(result.matchesWritten, 6);
  assert.equal(result.modified, true);
  assert.deepEqual(requestedNumbers.sort(), ["1", "2", "3", "4", "5", "6"]);

  const output = new ExcelJS.Workbook();
  await output.xlsx.readFile(workbookPath);
  const past = output.getWorksheet("Past");
  const current = output.getWorksheet("Current");
  assert.equal(past.getCell("C7").value, "NE PAS MODIFIER");
  assert.equal(past.getCell("A7").value, "ANCIEN COACH");
  assert.equal(current.getCell("A7").value, "EVA");
  assert.equal(current.getCell("A8").value, "TOM");
  assert.equal(current.getCell("A9").value, "REMY");
  assert.equal(current.getCell("A10").value, "EVA");
  assert.equal(current.getCell("A11").value, "JEROME");
  assert.equal(current.getCell("A12").value, null);
  assert.equal(current.getCell("A13").value, "EXTERIEUR");
  assert.equal(current.getCell("A15").value, "CARLO");
  assert.equal(current.getCell("B7").value, "N-3");
  assert.equal(current.getCell("B8").value, "N-4");
  assert.equal(current.getCell("B9").value, "N-5");
  assert.equal(current.getCell("B10").value, "N-1");
  assert.equal(current.getCell("B11").value, "N-6");
  assert.equal(current.getCell("B15").value, "N-2");
  assert.equal(current.getCell("C7").value, "DMU15-2-P2");
  assert.equal(current.getCell("D7").value, "A");
  assert.equal(current.getCell("E7").value, "AC GOLFE JUAN VALLAURIS");
  assert.equal(current.getCell("F7").value, "BASKET AZUR CLUB");
  assert.equal(current.getCell("H7").value, "9H00");
  assert.equal(current.getCell("I7").value, "BRANCOLAR");
  assert.equal(current.getCell("C8").fill.fgColor.argb, "FFFF0000");
  assert.equal(current.getCell("G8").numFmt, "dd/mm/yyyy");
  assert.equal(current.getCell("C9").fill.fgColor.argb, "FFFF0000");
  assert.equal(current.getCell("G9").numFmt, "dd/mm/yyyy");
  assert.equal(current.getCell("C10").fill.fgColor.argb, "FFFF0000");
  assert.equal(current.getCell("G10").numFmt, "dd/mm/yyyy");
  assert.equal(current.getCell("C11").fill.fgColor.argb, "FFFF0000");
  assert.equal(current.getCell("G11").numFmt, "dd/mm/yyyy");
  assert.equal(current.getCell("C15").fill.fgColor.argb, "FFFF0000");
  assert.equal(current.getCell("G15").numFmt, "dd/mm/yyyy");
  assert.equal(current.getRow(15).height, 20.4);
  assert.ok(
    Array.from({ length: 9 }, (_, index) => current.getCell(15, index + 1)).every(
      (cell) =>
        cell.fill.pattern === "solid" ||
        Object.keys(cell.border || {}).length > 0
    )
  );
  assert.ok(current.getCell("G7").value instanceof Date);
  assert.equal(current.getCell("C7").fill.fgColor.argb, "FFFF0000");
  assert.equal(current.getCell("C8").value, "PNF");
  assert.equal(current.getCell("H8").value, "10H00");
  assert.equal(current.getCell("I8").value, "SALUSSE SANTONI");
  assert.equal(current.getCell("C9").value, "DMU11-3-P2");
  assert.equal(current.getCell("H9").value, "11H00");
  assert.equal(current.getCell("C10").value, "DMU15-2-P2");
  assert.equal(current.getCell("F10").value, "OLYMPIQUE CARROS BASKET BALL");
  assert.equal(current.getCell("H10").value, "14H30");
  assert.equal(current.getCell("I10").value, "ALLINEI");
  assert.equal(current.getCell("C11").value, "RMU18-2");
  assert.equal(current.getCell("D11").value, "R3-PH2B");
  assert.equal(current.getCell("E15").value, "EXEMPT");
  assert.equal(current.getCell("F15").value, "IE OL ANTIBES");
  assert.equal(current.getCell("H15").value, "X");
  assert.equal(current.getCell("I15").value, "X");

  const secondRun = await updateWeeklyGrids(matches, {
    workbookPath,
    today: "2026-12-21",
    getMatchNumber,
  });
  assert.equal(secondRun.modified, false);
});
