import { promises as fs } from "node:fs";
import { fileURLToPath } from "node:url";

export const COMPETITION_CONFIG_PATH = fileURLToPath(
  new URL("../competition-config.json", import.meta.url)
);

export function normalizeCompetition(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export async function loadCompetitionConfig(path = COMPETITION_CONFIG_PATH) {
  const text = await fs.readFile(path, "utf8");
  const config = JSON.parse(text);
  if (!Array.isArray(config.categories)) {
    throw new Error('competition-config.json doit contenir un tableau "categories".');
  }

  const byName = new Map();
  const categoryCodes = new Map();
  const coaches = new Map();
  const knownNames = new Set();

  for (const category of config.categories) {
    if (!category.group || !Array.isArray(category.names)) {
      throw new Error("Configuration de catégorie invalide.");
    }
    for (const name of category.names) {
      const key = normalizeCompetition(name);
      if (!key) continue;
      if (byName.has(key) && byName.get(key).group !== category.group) {
        throw new Error(`Compétition configurée dans deux groupes : "${name}".`);
      }
      byName.set(key, category);
      knownNames.add(key);
      if (category.categoryCode) {
        categoryCodes.set(key, category.categoryCode);
      }
      if (category.coach && category.categoryCode) {
        coaches.set(normalizeCompetition(category.categoryCode), category.coach);
      }
    }
  }

  return { config, byName, categoryCodes, coaches, knownNames };
}
