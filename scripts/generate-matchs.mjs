import { promises as fs } from "fs";
import https from "https";

// Génère les deux fichiers JSON utilisés par le calendrier du site.
const API = "https://ffbb-api.desimone.fr/api/v1";
const PAGE_SIZE = 500;
const OUTPUT = "matchs.json";
const OUTPUT_NEW_COMPETITIONS = "ajout-competition.json";

// 10141 est Azurea. L'ancien code CTC SUD0006012 correspond à l'organisme 10145.
// Le second organisme contient d'autres équipes ; feminineOnly limite son résultat
// aux compétitions féminines, comme le filtre de sexe de l'ancienne API.
const organisations = [
  { id: 10141, feminineOnly: false },
  { id: 10145, feminineOnly: true },
];

// Ces noms doivent correspondre aux catégories prises en charge dans index.html.
// Les compétitions des routes /teams et /matches absentes de ces listes sont signalées.
const engagements_golfe = [
  "1/16 COUPE Sud U18M",
  "Coupe Sud U18M 1er Tour",
  "COUPE Sud Senior Masculin 1er tour",
  "NATIONALE MASCULINE 3",
  "Départementale Masculine U15-2 Phase 2",
  "Départementale masculine U15 - 1",
  "Départementale masculine U11 bra",
  "Départementale masculine U11",
  "Départementale masculine U11 - 3 phase ",
  "Départementale masculine U11 - Division 3",
  "Départementale masculine U13 - 2 poule B phase 2",
  "Départementale masculine U13 - 1",
  "Départementale masculine U13-2 poule A phase 2 ",
  "Départementale masculine U11 - Division 3 bra",
  "Départementale masculine U11 - Division 4",
  "Départementale masculine U18-2 phase 2 ",
  "Départementale masculine U18 - 2",
  "Phase 1 - Départemental Masculine U18 Division - 3",
  "Phase 1 - Départementale masculine U13 - 3",
  "Phase 1 - Départementale masculine U15 - 2",
  "Phase 1 - Pré Région masculine U18",
  "Phase 1 - Pré région masculine U13 - 1 bra",
  "Phase 1 - Pré région masculine U13 - 1",
  "Pré nationale masculine",
  "Pré régional masculine U13 phase 2 ",
  "Pré Régionale masculine U13",
  "Pré régionale masculine",
  "Pré régionale masculine U11 ",
  "Pré régionale masculine U11 bra",
  "Pré régionale masculine U18 phase 2 ",
  "Régionale masculine U13",
  "Régionale masculine U13 - Phase 2",
  "Régionale masculine U15",
  "Régionale masculine U15 - Phase 2",
  "Régionale masculine U18 - Division 2",
  "Régionale masculine U18 - Division 2 - Phase 2",
  "Régionale masculine U21",
];

const engagements_ctc = [
  "1/2 COUPE Sud U18F ",
  "1/2 COUPE Sud Senior Féminine ",
  "1/4 COUPE Sud Senior Féminine ",
  "1/4 COUPE Sud U18F ",
  "1/8 COUPE Sud Senior Féminine ",
  "1/8 COUPE Sud U18F ",
  "AMICAL NF1",
  "Départementale féminine U11",
  "Départementale féminine U11 - Division 2 - Phase 2",
  "Départementale féminine U13 - Division 2",
  "Départementale féminine U13 - Division 3",
  "Départementale féminine U15",
  "Départementale féminine U15 - Division 2",
  "Départementale féminine U18",
  "Départementale féminine U18 - Phase 2",
  "NATIONALE FEMININE 2",
  "Pré nationale féminine",
  "Pré régionale féminine",
  "Régionale féminine U13",
  "Régionale féminine U13 - Division 2",
  "Régionale féminine U15",
  "Régionale féminine U15 - Phase 2",
  "Régionale féminine U18",
  "Régionale féminine U18 - Phase 2",
];

const knownCompetitions = new Set(
  [...engagements_golfe, ...engagements_ctc].map(normalize)
);

function normalize(value) {
  // Ignore les différences de casse, d'accents et d'espaces lors des comparaisons.
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function seasonDateRange() {
  const now = new Date();
  // L'API ne renvoie par défaut qu'une fenêtre historique courte. De juillet à
  // décembre, on demande la saison commençant en août de cette année ; de janvier
  // à juin, on demande celle commencée en août de l'année précédente.
  const seasonStartYear =
    now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;

  return {
    date_from: `${seasonStartYear}-08-01`,
    date_to: `${seasonStartYear + 1}-06-30`,
  };
}

function httpsGet(url) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      { headers: { Accept: "application/json" } },
      (response) => {
        // Accumule le corps complet avant de le transmettre au parseur JSON.
        let text = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          text += chunk;
        });
        response.on("end", () => {
          const status = response.statusCode || 0;
          resolve({ status, ok: status >= 200 && status < 300, text });
        });
      }
    );

    // Évite qu'une connexion bloquée empêche indéfiniment la génération quotidienne.
    request.setTimeout(30000, () => {
      request.destroy(new Error(`Délai dépassé lors de l'appel à ${url}`));
    });
    request.on("error", reject);
  });
}

async function apiGet(path, query = {}) {
  // Construit l'URL en encodant les paramètres (dates, pagination, etc.).
  const params = new URLSearchParams(query);
  const queryString = params.toString();
  const url = `${API}${path}${queryString ? `?${queryString}` : ""}`;
  const response = await httpsGet(url);

  let body;
  try {
    body = JSON.parse(response.text);
  } catch (error) {
    throw new Error(
      `Réponse non JSON de l'API FFBB (${response.status}) sur ${path}. ` +
        `Début de réponse : ${response.text.slice(0, 300)}`
    );
  }

  if (!response.ok || body.error || body.errors) {
    // Les erreurs HTTP et les erreurs applicatives de l'API interrompent la génération.
    throw new Error(
      `Erreur API FFBB ${response.status} sur ${path}: ` +
        JSON.stringify(body.error || body.errors || body)
    );
  }

  return body;
}

async function getAllMatches(organismeId) {
  const matches = [];
  const dates = seasonDateRange();
  let offset = 0;

  // L'API accepte au maximum 500 résultats par requête.
  while (true) {
    const response = await apiGet(`/club/${organismeId}/matches`, {
      ...dates,
      limit: String(PAGE_SIZE),
      offset: String(offset),
    });

    if (!Array.isArray(response.matches)) {
      throw new Error(
        `Réponse invalide de l'API FFBB : tableau "matches" absent pour ` +
          `l'organisme ${organismeId}.`
      );
    }

    matches.push(...response.matches);
    // Une page incomplète est la dernière ; sinon, offset passe après ses résultats.
    if (response.matches.length < PAGE_SIZE) break;
    offset += response.matches.length;
  }

  return matches;
}

function isFeminineCompetition(name) {
  const value = normalize(name);
  // Couvre les libellés complets, NF1/NF2 et les catégories abrégées U18F/U15F.
  return (
    /\bfemin(?:in|ine)\b/.test(value) ||
    /\bnf\s*\d+\b/.test(value) ||
    /\bu\d{1,2}\s*f\b/.test(value)
  );
}

function registerUnknownCompetition(club, name, newCompetitions) {
  const competition = (name || "").trim();
  const normalizedCompetition = normalize(competition);

  if (!competition || knownCompetitions.has(normalizedCompetition)) return;

  // Une seule alerte est conservée par club et nom de compétition normalisé.
  const key = `${club.nom}:${normalizedCompetition}`;
  if (!newCompetitions.has(key)) {
    newCompetitions.set(key, { club: club.nom, nom: competition });
    console.warn(`[COMPÉTITION INCONNUE] ${club.nom} : "${competition}"`);
  }
}

async function loadOrganisation(organisation) {
  // La fiche, les équipes engagées et les matchs sont des requêtes indépendantes.
  const [club, matches, teams] = await Promise.all([
    apiGet(`/club/${organisation.id}`),
    getAllMatches(organisation.id),
    apiGet(`/club/${organisation.id}/teams`),
  ]);

  if (!club || !club.id || !club.nom) {
    throw new Error(
      `Organisme ${organisation.id} introuvable dans l'API FFBB.`
    );
  }

  if (!teams || !Array.isArray(teams.teams)) {
    throw new Error(
      `Réponse invalide de l'API FFBB : équipes absentes pour ` +
        `l'organisme ${organisation.id}.`
    );
  }

  // /teams peut annoncer une compétition avant que /matches ne renvoie ses rencontres.
  const teamCompetitions = teams.teams
    .map((team) => team.competition)
    .filter((competition) => typeof competition === "string")
    .filter((competition) => !organisation.feminineOnly ||
      isFeminineCompetition(competition));

  // Le calendrier CTC ne conserve que les équipes féminines, comme l'ancien filtre FFBB.
  const competitionsFeminines = new Set(
    teamCompetitions.filter(isFeminineCompetition).map(normalize)
  );
  if (organisation.feminineOnly && competitionsFeminines.size === 0) {
    // Ne pas produire silencieusement un calendrier vide si le format API change.
    throw new Error(
      `Aucune compétition féminine détectée pour l'organisme ` +
        `${organisation.id}.`
    );
  }

  const filteredMatches = organisation.feminineOnly
    ? matches.filter((match) =>
        competitionsFeminines.has(normalize(match.competition))
      )
    : matches;

  console.log(
    `${filteredMatches.length} rencontres retenues pour ${club.nom} ` +
      `(organisme ${organisation.id}).`
  );

  return { club, matches: filteredMatches, competitions: teamCompetitions };
}

function convertMatch(match, competition) {
  // team, opponent et scoreLocal/scoreOpponent sont exprimés du point de vue du club.
  const isHome = match.isHome === true;
  const date = match.dateISO || "";
  const time = match.time || "";
  const domicile = isHome ? match.team : match.opponent;
  const exterieur = isHome ? match.opponent : match.team;

  // Le site attend toujours les scores et les équipes dans l'ordre domicile/extérieur.
  return {
    id: String(match.ffbbMatchId),
    categorie: competition,
    date: date ? `${date}${time ? `T${time}` : ""}` : "",
    // La nouvelle API fournit le numéro de journée, mais pas le champ numero historique.
    journee: match.round != null ? match.round : null,
    numero: null,
    domicile: domicile || "",
    exterieur: exterieur || "",
    scoreDomicile: isHome ? match.scoreLocal : match.scoreOpponent,
    scoreExterieur: isHome ? match.scoreOpponent : match.scoreLocal,
    joue: match.isPlayed != null ? match.isPlayed : false,
    clubDomicile: isHome,
    poule: match.poule || "",
    // location est le libellé complet de l'API ; elle ne sépare pas salle et ville.
    salle: match.location || null,
    ville: null,
  };
}

async function main() {
  // Charge les deux organismes en parallèle ; une erreur sur l'un bloque la génération.
  const organisationsChargees = await Promise.all(
    organisations.map(loadOrganisation)
  );
  const matches = new Map();
  const newCompetitions = new Map();

  for (const {
    club,
    matches: clubMatches,
    competitions: teamCompetitions,
  } of organisationsChargees) {
    // Vérifie toutes les équipes, même si aucune rencontre ne figure dans /matches.
    for (const competition of teamCompetitions) {
      registerUnknownCompetition(club, competition, newCompetitions);
    }

    for (const match of clubMatches) {
      // Sans identifiant ou date, la rencontre ne peut pas être affichée/dédupliquée.
      if (!match.ffbbMatchId || !match.dateISO) continue;

      const competition = (match.competition || "").trim();
      const normalizedCompetition = normalize(competition);
     console.log(`${club.nom} : ${competition} (${normalizedCompetition})`);
      registerUnknownCompetition(club, competition, newCompetitions);

      const id = String(match.ffbbMatchId);
      // Une Map évite les doublons si une même rencontre apparaît dans les deux organismes.
      matches.set(id, convertMatch(match, competition));
    }
  }

  // Les dates ISO se trient correctement par ordre alphabétique.
  const rencontres = [...matches.values()].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  const resultat = {
    genereLe: new Date().toISOString(),
    nombreRencontres: rencontres.length,
    rencontres,
  };

  await fs.writeFile(OUTPUT, JSON.stringify(resultat, null, 2), "utf8");
  console.log(`${rencontres.length} rencontres écrites dans ${OUTPUT}.`);

  const competitions = [...newCompetitions.values()];
  if (competitions.length > 0) {
    // Ne modifie le fichier d'alerte que lorsqu'une compétition nouvelle est trouvée.
    const competitionsResult = {
      genereLe: new Date().toISOString(),
      competitions,
    };

    await fs.writeFile(
      OUTPUT_NEW_COMPETITIONS,
      JSON.stringify(competitionsResult, null, 2),
      "utf8"
    );
    console.log(
      `${competitions.length} nouvelles compétitions écrites dans ` +
        `${OUTPUT_NEW_COMPETITIONS}.`
    );
  }
}

main().catch((error) => {
  console.error("Échec de génération du calendrier :", error.message);
  process.exitCode = 1;
});
