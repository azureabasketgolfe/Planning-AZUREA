import ExcelJS from "exceljs";
import { fileURLToPath } from "node:url";
import { apiGet, FFBBApiError } from "./ffbb-api.mjs";
import { loadCompetitionConfig, normalizeCompetition } from "./competition-config.mjs";

const WORKBOOK = fileURLToPath(
  new URL("../GRILLES_PAR_JOURNEE_2026-2027.xlsx", import.meta.url)
);

const MONTHS = new Map([
  ["JANVIER", 0],
  ["FEVRIER", 1],
  ["MARS", 2],
  ["AVRIL", 3],
  ["MAI", 4],
  ["JUIN", 5],
  ["JUILLET", 6],
  ["AOUT", 7],
  ["SEPTEMBRE", 8],
  ["OCTOBRE", 9],
  ["NOVEMBRE", 10],
  ["DECEMBRE", 11],
]);

function normalize(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
}

function dateToISO(year, month, day) {
  const date = new Date(Date.UTC(year, month, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month ||
    date.getUTCDate() !== day
  ) {
    throw new Error(`Date invalide dans le titre d'un onglet : ${day}/${month + 1}/${year}`);
  }

  return date.toISOString().slice(0, 10);
}

export function parseWeekRange(title) {
  const normalizedTitle = normalize(title);
  const match =
    /^SEMAINE DU (\d{1,2})(?: ([A-Z]+))?(?: (\d{4}))? AU (\d{1,2})(?: ([A-Z]+))? (\d{4})$/.exec(
      normalizedTitle
    );

  if (!match) {
    throw new Error(`Période de semaine illisible dans le titre : "${title}"`);
  }

  const startDay = Number(match[1]);
  const startMonthName = match[2] || match[5];
  const startYear = Number(match[3] || match[6]);
  const endDay = Number(match[4]);
  const endMonthName = match[5] || startMonthName;
  const endYear = Number(match[6]);
  const startMonth = MONTHS.get(startMonthName);
  const endMonth = MONTHS.get(endMonthName);

  if (startMonth == null || endMonth == null) {
    throw new Error(`Mois non reconnu dans le titre : "${title}"`);
  }

  return {
    start: dateToISO(startYear, startMonth, startDay),
    end: dateToISO(endYear, endMonth, endDay),
  };
}

function parisDateISO() {
  const parts = new Intl.DateTimeFormat("fr-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type) => parts.find((entry) => entry.type === type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function matchDate(match) {
  const result = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(
    String(match.date || "")
  );
  if (!result) {
    throw new Error(`Date de rencontre invalide (${match.id}) : "${match.date}"`);
  }

  const year = Number(result[1]);
  const month = Number(result[2]) - 1;
  const day = Number(result[3]);
  const date = new Date(Date.UTC(year, month, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month ||
    date.getUTCDate() !== day
  ) {
    throw new Error(`Date de rencontre invalide (${match.id}) : "${match.date}"`);
  }

  const hour = result[4] ? Number(result[4]) : null;
  const minute = result[5] ? Number(result[5]) : null;
  if (hour != null && (hour > 23 || minute > 59)) {
    throw new Error(`Heure de rencontre invalide (${match.id}) : "${match.date}"`);
  }

  return {
    iso: `${result[1]}-${result[2]}-${result[3]}`,
    date,
    time: hour == null ? "" : `${hour}H${result[5]}`,
    sortTime: hour == null ? "99:99" : `${result[4]}:${result[5]}`,
  };
}

function isFeminineCompetition(name) {
  const value = normalize(name).toLowerCase();
  return (
    /\bfemin(?:in|ine)\b/.test(value) ||
    /\bnf\s*\d+\b/.test(value) ||
    /\bu\d{1,2}\s*f\b/.test(value)
  );
}

function localClubLabel(match) {
  if (normalize(match.categorie) === "NATIONALE FEMININE 2") {
    return "IE OL ANTIBES";
  }
  return isFeminineCompetition(match.categorie)
    ? "CTC TEAM GOLFE ANTIBES"
    : "AC GOLFE JUAN VALLAURIS";
}

function displayTeam(name) {
  if (normalize(name) === "ADVERSAIRE INCONNU") return "EXEMPT";
  return String(name || "").trim().toLocaleUpperCase("fr-FR");
}

function displayPool(pool) {
  return String(pool || "")
    .trim()
    .replace(/^Poule\s*/i, "")
    .replace(/\s+/g, "")
    .toLocaleUpperCase("fr-FR");
}

function displayVenue(venue, hasExemptTeam) {
  if (hasExemptTeam || !venue || /^Extérieur\b/i.test(venue)) return "X";

  let name = String(venue).split(",")[0].trim();
  name = name
    .replace(/^GYMNASE JACQUES /i, "")
    .replace(/^GYMNASE COLLEGE /i, "")
    .replace(/^GYMNASE /i, "")
    .replace(/^GYMN\.\s*/i, "")
    .replace(/^SALLE (SALUSSE)\b/i, "$1")
    .replace(/^SALLE DU /i, "")
    .replace(/^SALLE BRANCOLAR$/i, "BRANCOLAR")
    .replace(/^COMPLEXE SPORTIF SERGE /i, "")
    .replace(/^COMPLEXE SPORTIF /i, "")
    .replace(/^COMPLEXE /i, "")
    .replace(/^CENTRE SPORTIF /i, "")
    .replace(/^HALL DES SPORTS /i, "");

  return name.toLocaleUpperCase("fr-FR");
}

function formatMatch(match, categoryLabels) {
  const date = matchDate(match);
  const localLabel = localClubLabel(match);
  const home = match.clubDomicile
    ? localLabel
    : displayTeam(match.domicile);
  const away = match.clubDomicile
    ? displayTeam(match.exterieur)
    : localLabel;
  const hasExemptTeam = home === "EXEMPT" || away === "EXEMPT";
  const category = categoryLabels.get(normalizeCompetition(match.categorie));

  if (!category) {
    console.warn(
      `[GRILLES] Catégorie sans abréviation connue, libellé complet conservé : "${match.categorie}".`
    );
  }

  return {
    sortDate: `${date.iso}T${date.sortTime}`,
    number: match.numero == null ? null : String(match.numero),
    category: category || String(match.categorie || "").trim(),
    pool: displayPool(match.poule),
    home,
    away,
    date: date.date,
    time: date.time || "X",
    venue: displayVenue(match.salle, hasExemptTeam),
  };
}

async function getMatchNumberFromApi(matchId) {
  if (matchId == null || String(matchId).trim() === "") {
    throw new Error("Identifiant FFBB absent pour une rencontre à numéroter.");
  }

  let detail;
  try {
    detail = await apiGet(
      `/rencontre/${encodeURIComponent(String(matchId))}`
    );
  } catch (error) {
    if (error instanceof FFBBApiError && error.status >= 500) {
      console.warn(
        `[GRILLES] API FFBB indisponible pour la rencontre ${matchId} : ` +
          error.message
      );
      return null;
    }
    throw error;
  }
  if (
    !detail ||
    typeof detail !== "object" ||
    Array.isArray(detail) ||
    !Object.prototype.hasOwnProperty.call(detail, "numero")
  ) {
    throw new Error(
      `Réponse invalide de l'API FFBB pour la rencontre ${matchId} : ` +
        `champ "numero" absent.`
    );
  }
  if (detail.id != null && String(detail.id) !== String(matchId)) {
    throw new Error(
      `L'API FFBB a renvoyé la rencontre ${detail.id} au lieu de ${matchId}.`
    );
  }

  if (detail.numero == null || String(detail.numero).trim() === "") {
    console.warn(
      `[GRILLES] Aucun numéro fourni par l'API pour la rencontre ${matchId}.`
    );
    return null;
  }
  return String(detail.numero).trim();
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (true) {
        const index = nextIndex;
        nextIndex += 1;
        if (index >= items.length) return;
        results[index] = await mapper(items[index], index);
      }
    })
  );
  return results;
}

function worksheetCellText(cell) {
  const value = cell.isMerged ? cell.master.value : cell.value;
  if (value == null) return "";
  if (typeof value === "object" && Array.isArray(value.richText)) {
    return value.richText.map((part) => part.text).join("").trim();
  }
  return String(value).trim();
}

function findSections(worksheet) {
  const markers = [];
  for (let rowNumber = 1; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const type = normalize(worksheetCellText(worksheet.getCell(rowNumber, 1)));
    if (type === "DOMICILE" || type === "EXTERIEUR") {
      markers.push({ type, markerRow: rowNumber });
    }
  }

  return markers.map((marker, index) => {
    const endRow =
      index + 1 < markers.length
        ? markers[index + 1].markerRow - 1
        : worksheet.rowCount;
    let headerRow = null;
    let columns = null;

    // Quelques onglets historiques n'ont pas leur ligne d'en-tête : leurs données
    // gardent néanmoins les mêmes colonnes B à I que les autres semaines.
    for (let rowNumber = marker.markerRow + 1; rowNumber <= endRow; rowNumber += 1) {
      const candidate = new Map();
      for (let columnNumber = 1; columnNumber <= 9; columnNumber += 1) {
        const header = normalize(
          worksheetCellText(worksheet.getCell(rowNumber, columnNumber))
        );
        if (header) candidate.set(header, columnNumber);
      }

      const required = [
        "N° RENC",
        "CATEG",
        "POULE",
        "RECEVANT",
        "VISITEUR",
        "DATE",
        "HEURE",
        "LIEU",
      ];
      if (required.every((header) => candidate.has(normalize(header)))) {
        headerRow = rowNumber;
        columns = candidate;
        break;
      }
    }

    let dataStartRow;
    if (headerRow != null) {
      dataStartRow = headerRow + 1;
    } else {
      dataStartRow = marker.markerRow + 2;
      for (let rowNumber = marker.markerRow + 1; rowNumber <= endRow; rowNumber += 1) {
        let hasContent = false;
        for (let columnNumber = 1; columnNumber <= 9; columnNumber += 1) {
          if (worksheetCellText(worksheet.getCell(rowNumber, columnNumber))) {
            hasContent = true;
            break;
          }
        }
        if (hasContent) {
          dataStartRow = rowNumber;
          break;
        }
      }
      columns = new Map([
        [normalize("N° RENC"), 2],
        [normalize("CATEG"), 3],
        [normalize("POULE"), 4],
        [normalize("RECEVANT"), 5],
        [normalize("VISITEUR"), 6],
        [normalize("DATE"), 7],
        [normalize("HEURE"), 8],
        [normalize("LIEU"), 9],
      ]);
    }

    return {
      type: marker.type,
      markerRow: marker.markerRow,
      headerRow,
      dataStartRow,
      endRow,
      columns,
    };
  });
}

function setCellValue(cell, value, state) {
  const current = cell.value;
  const sameDate =
    current instanceof Date &&
    value instanceof Date &&
    current.toISOString().slice(0, 10) === value.toISOString().slice(0, 10);
  if (current !== value && !sameDate) {
    cell.value = value;
    state.modified = true;
  }
}

function copyRowFormatting(worksheet, sourceRowNumber, targetRowNumber, state) {
  const sourceRow = worksheet.getRow(sourceRowNumber);
  const targetRow = worksheet.getRow(targetRowNumber);
  targetRow.height = sourceRow.height;
  targetRow.hidden = sourceRow.hidden;
  targetRow.outlineLevel = sourceRow.outlineLevel;

  // Copie aussi bien les formats d'insertion que les styles incomplets déjà présents.
  for (let columnNumber = 1; columnNumber <= worksheet.columnCount; columnNumber += 1) {
    const sourceStyle = sourceRow.getCell(columnNumber).style;
    targetRow.getCell(columnNumber).style = JSON.parse(
      JSON.stringify(sourceStyle || {})
    );
  }
  state.modified = true;
}

function hasCompleteScheduleFormatting(worksheet, rowNumber) {
  let formattedCells = 0;
  for (let columnNumber = 1; columnNumber <= 9; columnNumber += 1) {
    const style = worksheet.getCell(rowNumber, columnNumber).style;
    const hasSolidFill = style.fill && style.fill.pattern === "solid";
    const hasBorder = Object.keys(style.border || {}).length > 0;
    if (hasSolidFill || hasBorder) {
      formattedCells += 1;
    }
  }
  return formattedCells === 9;
}

function findStyleTemplateRow(worksheet, section) {
  const candidates = [section, ...findSections(worksheet)];
  for (const candidate of candidates) {
    if (candidate !== section && candidate.type === section.type) continue;
    for (
      let rowNumber = candidate.dataStartRow;
      rowNumber <= candidate.endRow;
      rowNumber += 1
    ) {
      if (hasCompleteScheduleFormatting(worksheet, rowNumber)) return rowNumber;
    }
  }
  return null;
}

function writeSection(worksheet, section, matches, state) {
  const dataStartRow = section.dataStartRow;
  const capacity = Math.max(0, section.endRow - dataStartRow + 1);
  const separatorRows = section.type === "DOMICILE" ? 1 : 0;
  const requiredCapacity = matches.length + separatorRows;
  let styleTemplateRow = findStyleTemplateRow(worksheet, section);

  if (styleTemplateRow == null) {
    throw new Error(
      `Aucune ligne de format trouvée pour la section "${section.type}" ` +
        `de l'onglet "${worksheet.name}".`
    );
  }

  if (requiredCapacity > capacity) {
    const rowsToInsert = requiredCapacity - capacity;
    const insertAt = section.endRow + 1;
    worksheet.insertRows(
      insertAt,
      Array.from({ length: rowsToInsert }, () => []),
      "i"
    );
    if (styleTemplateRow >= insertAt) styleTemplateRow += rowsToInsert;
    for (let offset = 0; offset < rowsToInsert; offset += 1) {
      copyRowFormatting(
        worksheet,
        styleTemplateRow,
        insertAt + offset,
        state
      );
    }
    state.modified = true;
    return false;
  }

  // La colonne A reçoit l'entraîneur et les colonnes B à I les données du match.
  for (let index = 0; index < capacity; index += 1) {
    const match = matches[index];
    const rowNumber = dataStartRow + index;
    const values = match
      ? new Map([
          [normalize("N° RENC"), match.number],
          [normalize("CATEG"), match.category],
          [normalize("POULE"), match.pool],
          [normalize("RECEVANT"), match.home],
          [normalize("VISITEUR"), match.away],
          [normalize("DATE"), match.date],
          [normalize("HEURE"), match.time],
          [normalize("LIEU"), match.venue],
        ])
      : null;

    if (match && !hasCompleteScheduleFormatting(worksheet, rowNumber)) {
      copyRowFormatting(worksheet, styleTemplateRow, rowNumber, state);
    }

    setCellValue(
      worksheet.getCell(rowNumber, 1),
      match ? match.coach : null,
      state
    );

    for (const [header, columnNumber] of section.columns) {
      if (columnNumber === 1) continue;
      setCellValue(
        worksheet.getCell(rowNumber, columnNumber),
        values ? values.get(header) : null,
        state
      );
    }
  }

  return true;
}

export async function updateWeeklyGrids(
  matches,
  {
    workbookPath = WORKBOOK,
    today = parisDateISO(),
    getMatchNumber = getMatchNumberFromApi,
  } = {}
) {
  if (!Array.isArray(matches)) {
    throw new Error("Les rencontres à écrire dans le classeur doivent être un tableau.");
  }
  if (typeof getMatchNumber !== "function") {
    throw new Error("La fonction de récupération des numéros FFBB est invalide.");
  }

  const competitionConfig = await loadCompetitionConfig();
  const categoryLabels = competitionConfig.categoryCodes;
  const coachesByCategory = competitionConfig.coaches;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(workbookPath);

  const state = { modified: false };
  const assignedMatches = new Set();
  const unmappedCoaches = new Map();
  let updatedSheets = 0;
  let matchesWritten = 0;

  for (const worksheet of workbook.worksheets) {
    const sections = findSections(worksheet);
    if (sections.length === 0) continue;
    if (sections.length !== 2) {
      throw new Error(
        `Les sections DOMICILE et EXTERIEUR sont incomplètes dans l'onglet "${worksheet.name}".`
      );
    }

    const title = worksheetCellText(worksheet.getCell(3, 1));
    const week = parseWeekRange(title);
    if (week.end < today) continue;

    const matchesForWeek = matches.filter((match) => {
      const date = matchDate(match).iso;
      return date >= week.start && date <= week.end;
    });
    const weekMatches = await mapWithConcurrency(
      matchesForWeek,
      8,
      async (source) => {
        const hasNumber =
          source.numero != null && String(source.numero).trim() !== "";
        const number = hasNumber
          ? source.numero
          : await getMatchNumber(source.id);
        const formatted = formatMatch(
          number == null ? source : { ...source, numero: number },
          categoryLabels
        );
        const key = normalizeCompetition(formatted.category);
        const coach = coachesByCategory.get(key);
        if (coach) {
          formatted.coach = coach;
        } else {
          formatted.coach = null;
          const unmapped = unmappedCoaches.get(key) || {
            category: formatted.category,
            count: 0,
          };
          unmapped.count += 1;
          unmappedCoaches.set(key, unmapped);
        }
        return { source, formatted };
      }
    );

    const homeMatches = weekMatches
      .filter(({ source }) => source.clubDomicile === true)
      .sort((a, b) => a.formatted.sortDate.localeCompare(b.formatted.sortDate));
    const awayMatches = weekMatches
      .filter(({ source }) => source.clubDomicile !== true)
      .sort((a, b) => a.formatted.sortDate.localeCompare(b.formatted.sortDate));

    // Étendre la section du bas en premier afin de conserver les repères de lignes du haut.
    for (const section of sections.slice().reverse()) {
      const sectionMatches =
        section.type === "DOMICILE" ? homeMatches : awayMatches;
      const complete = writeSection(
        worksheet,
        section,
        sectionMatches.map(({ formatted }) => formatted),
        state
      );
      if (!complete) {
        // Recalculer les limites après insertion, puis écrire avec les lignes disponibles.
        const refreshed = findSections(worksheet).find(
          (candidate) => candidate.type === section.type
        );
        writeSection(
          worksheet,
          refreshed,
          sectionMatches.map(({ formatted }) => formatted),
          state
        );
      }
    }

    weekMatches.forEach(({ source }) => assignedMatches.add(String(source.id)));
    updatedSheets += 1;
    matchesWritten += weekMatches.length;
    console.log(
      `[GRILLES] Onglet "${worksheet.name}" : ${homeMatches.length} à domicile, ` +
        `${awayMatches.length} à l'extérieur.`
    );
  }

  const unassignedCount = matches.filter((match) => {
    const date = matchDate(match).iso;
    return date >= today && !assignedMatches.has(String(match.id));
  }).length;
  if (unassignedCount > 0) {
    console.warn(
      `[GRILLES] ${unassignedCount} rencontre(s) à partir du ${today} ` +
        `ne correspondent à aucun onglet du classeur.`
    );
  }

  for (const { category, count } of unmappedCoaches.values()) {
    console.warn(
      `[GRILLES] Aucun entraîneur trouvé pour "${category}" ` +
        `(${count} rencontre(s)).`
    );
  }

  if (state.modified) {
    await workbook.xlsx.writeFile(workbookPath);
    console.log(`[GRILLES] Classeur mis à jour : ${workbookPath}.`);
  } else {
    console.log("[GRILLES] Aucune modification nécessaire dans le classeur.");
  }

  return { updatedSheets, matchesWritten, modified: state.modified };
}
