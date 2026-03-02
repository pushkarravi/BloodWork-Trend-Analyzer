import { db } from "./db";
import { canonicalBiomarkers, type CanonicalBiomarker } from "@shared/schema";

let cachedBiomarkers: CanonicalBiomarker[] | null = null;

async function loadBiomarkers(): Promise<CanonicalBiomarker[]> {
  if (cachedBiomarkers) return cachedBiomarkers;
  cachedBiomarkers = await db.select().from(canonicalBiomarkers);
  return cachedBiomarkers;
}

export function clearBiomarkerCache() {
  cachedBiomarkers = null;
}

export async function matchCanonicalBiomarker(
  name: string,
): Promise<CanonicalBiomarker | null> {
  const biomarkers = await loadBiomarkers();
  const lowerName = name.toLowerCase().trim();

  for (const b of biomarkers) {
    if (b.canonicalName.toLowerCase() === lowerName) {
      return b;
    }
  }

  for (const b of biomarkers) {
    if (b.aliases) {
      for (const alias of b.aliases) {
        if (alias.toLowerCase() === lowerName) {
          return b;
        }
      }
    }
  }

  for (const b of biomarkers) {
    const canonLower = b.canonicalName.toLowerCase();
    if (canonLower.includes(lowerName) || lowerName.includes(canonLower)) {
      return b;
    }
    if (b.aliases) {
      for (const alias of b.aliases) {
        const aliasLower = alias.toLowerCase();
        if (aliasLower.includes(lowerName) || lowerName.includes(aliasLower)) {
          return b;
        }
      }
    }
  }

  return null;
}
