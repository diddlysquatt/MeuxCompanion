import type { AvatarAsset, Character } from "../../types";

export interface CharacterAssetSummary {
  primary: AvatarAsset | null;
  readyAssets: number;
  expressionSlots: number;
  talkSlots: number;
  brokenAssets: number;
  ownerUnknown: number;
}

export function characterInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  const first = trimmed[Symbol.iterator]().next().value as string | undefined;
  return (first ?? "?").toUpperCase();
}

export function isPreviewUsable(status: string | undefined): boolean {
  if (!status) return true;
  const normalized = status.toLowerCase();
  return normalized !== "unavailable" && normalized !== "broken" && normalized !== "missing";
}

export function summarizeCharacterAssets(
  assets: AvatarAsset[] = [],
): CharacterAssetSummary {
  const usable = assets.filter((asset) => asset.image_usable !== false && !asset.hidden);
  const baseCandidates = usable.filter((asset) => !asset.expression_variant_of);
  const primary =
    baseCandidates.find((asset) => asset.is_primary) ??
    baseCandidates.find((asset) => asset.category === "canonical") ??
    baseCandidates[0] ??
    null;

  const expressionSlots = new Set(
    usable
      .filter((asset) => asset.expression_key && !asset.talk_variant)
      .map((asset) => asset.expression_key as string),
  ).size;
  const talkSlots = new Set(
    usable
      .filter((asset) => asset.expression_key && asset.talk_variant)
      .map((asset) => asset.expression_key as string),
  ).size;

  return {
    primary,
    readyAssets: usable.length,
    expressionSlots,
    talkSlots,
    brokenAssets: assets.filter((asset) => asset.image_usable === false || asset.image_status === "missing").length,
    ownerUnknown: assets.filter((asset) => !asset.character_id).length,
  };
}

export function resolveCharacterPortrait(
  character: Character,
  summary: CharacterAssetSummary,
): string | null {
  if (summary.primary?.local_url) return summary.primary.local_url;
  if (isPreviewUsable(character.preview_asset_status)) return character.preview_asset_url ?? null;
  return null;
}

export function formatCharacterTags(character: Character): string[] {
  return (character.tags ?? []).filter(Boolean).slice(0, 4);
}

export function characterMemoryLabel(character: Character): string {
  return character.id ? "local ready" : "unknown";
}

export function characterVoiceLabel(character: Character): string {
  return character.voice || "not set";
}

/** Stable string hash shared by the deck cards / casting wall for deterministic styling. */
export function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  return hash;
}

/* ── Archetype taxonomy ──────────────────────────────────────────────
   Derived from the tag vocabulary used across starterCharacters.ts and
   roster dossiers. Gender rows match on gender-ish tags; the rest match
   on themed tag clusters. Used for the deck-browse category chips, the
   casting-wall filters, and the rubber-stamp label on starter cards. */

export interface ArchetypeDef {
  id: string;
  label: string;
  /** Lowercased tags that place a character in this archetype. */
  tags: ReadonlySet<string>;
  gender?: "guys" | "girls" | "other";
}

const set = (...tags: string[]) => new Set(tags) as ReadonlySet<string>;

const GENDER_OTHER_TAGS = set("nonbinary", "robot", "android", "agender", "genderfluid", "enby");

export function characterGender(tags: string[]): "guys" | "girls" | "other" {
  const normalized = tags.map((tag) => tag.toLowerCase());
  if (normalized.includes("male")) return "guys";
  if (normalized.some((tag) => GENDER_OTHER_TAGS.has(tag))) return "other";
  return "girls";
}

export const ARCHETYPES: ArchetypeDef[] = [
  { id: "girls", label: "Girls", tags: set(), gender: "girls" },
  { id: "guys", label: "Guys", tags: set(), gender: "guys" },
  { id: "other", label: "Other", tags: set(), gender: "other" },
  { id: "anime", label: "Anime", tags: set("anime", "tsundere", "kuudere", "senpai", "nekomimi", "catgirl", "gyaru", "miko", "magical-girl", "hentai", "doujin", "2.5d", "game-waifu") },
  { id: "wholesome", label: "Wholesome", tags: set("wholesome", "sweet", "comfort", "gentle", "cozy", "warm", "girl-next-door", "boy-next-door", "cottagecore", "caregiver", "nurturing", "grounding", "golden-retriever") },
  { id: "flirty", label: "Flirty", tags: set("flirty", "teasing", "sultry", "seductive", "bombshell", "pinup") },
  { id: "goth", label: "Goth & Alt", tags: set("goth", "alt", "edgy", "tattooed", "moody", "e-girl") },
  { id: "yandere", label: "Yandere", tags: set("yandere", "yandere-light", "possessive", "obsessive") },
  { id: "vampire", label: "Vampire", tags: set("vampire", "immortal", "gothic", "dark-romance", "noir") },
  { id: "monster", label: "Monster", tags: set("succubus", "demon", "demon-lord", "oni", "monster-girl", "werewolf", "dark-elf", "fae") },
  { id: "fantasy", label: "Fantasy", tags: set("fantasy", "elf", "knight", "witch", "prince", "sorcerer", "magic", "royal", "pirate", "empress", "shrine-maiden", "sci-fi") },
  { id: "ceo", label: "CEO & Office", tags: set("ceo", "office", "boss", "powerful", "professor", "polished", "ice-queen", "assistant") },
  { id: "cowboy", label: "Cowboy", tags: set("cowboy", "cowgirl", "western", "country") },
  { id: "dominant", label: "Dominant", tags: set("femdom", "dominant", "dom-energy", "gentle-dom", "loving-dom", "alpha", "femdom-lite") },
  { id: "submissive", label: "Submissive", tags: set("submissive", "bratty-sub", "free-use", "praise-kink", "devoted") },
  { id: "group", label: "Group Play", tags: set("threesome", "group-friendly", "group-sex", "swinger", "poly", "poly-friendly", "unicorn", "harem", "mff-curious", "play-party") },
];

export interface ArchetypeChip {
  id: string;
  label: string;
  count: number;
}

/** "All" + every archetype with at least one match — themed groups first, gender rows last. */
export function buildArchetypeChips(tagLists: (string[] | undefined)[]): ArchetypeChip[] {
  const themed = ARCHETYPES.filter((def) => !def.gender);
  const gender = ARCHETYPES.filter((def) => def.gender);
  const chips: ArchetypeChip[] = [{ id: "all", label: "All", count: tagLists.length }];
  for (const def of [...themed, ...gender]) {
    const count = tagLists.filter((tags) => matchesArchetype(tags, def.id)).length;
    if (count > 0) chips.push({ id: def.id, label: def.label, count });
  }
  return chips;
}

export function matchesArchetype(tags: string[] | undefined, archetypeId: string): boolean {
  if (archetypeId === "all") return true;
  const def = ARCHETYPES.find((entry) => entry.id === archetypeId);
  if (!def) return true;
  const normalized = (tags ?? []).map((tag) => tag.toLowerCase());
  if (def.gender) return characterGender(normalized) === def.gender;
  return normalized.some((tag) => def.tags.has(tag));
}

/** First themed (non-gender) archetype a tag list matches — the "stamp" on casting cards. */
export function primaryArchetypeLabel(tags: string[] | undefined): string {
  const normalized = (tags ?? []).map((tag) => tag.toLowerCase());
  for (const def of ARCHETYPES) {
    if (def.gender) continue;
    if (normalized.some((tag) => def.tags.has(tag))) return def.label;
  }
  return "Wild Card";
}

/* ── Casting-wall physics ────────────────────────────────────────────
   Deterministic per-card tilt / pin / vertical drift so the corkboard
   reads hand-pinned but never reshuffles between renders. */

const TILT_STEPS = [-3.4, -2.2, -1.2, 1.3, 2.4, 3.5, -2.8, 1.8] as const;

export function castingTilt(seed: string): number {
  return TILT_STEPS[hashString(`tilt::${seed}`) % TILT_STEPS.length];
}

export function castingPinKind(seed: string): "pin" | "tape" {
  return hashString(`pin::${seed}`) % 3 === 0 ? "tape" : "pin";
}

/** Small vertical offset (px) so wall rows feel organically pinned, not grid-locked. */
export function castingDrift(seed: string): number {
  return hashString(`drift::${seed}`) % 15;
}

/* ── Personality stats ───────────────────────────────────────────────
   Playful 0-100 "vibe" bars for the detail panel, derived from tags with
   a deterministic per-character base so every character reads distinct. */

export interface PersonalityStat {
  label: string;
  value: number;
}

const STAT_BOOSTS: Record<string, Partial<Record<"Warmth" | "Boldness" | "Mischief" | "Intensity", number>>> = {
  warm: { Warmth: 28 }, sweet: { Warmth: 26 }, wholesome: { Warmth: 26 }, gentle: { Warmth: 22 },
  caregiver: { Warmth: 30 }, nurturing: { Warmth: 30 }, comfort: { Warmth: 26 }, cozy: { Warmth: 20 },
  affectionate: { Warmth: 24 }, devoted: { Warmth: 16, Intensity: 12 }, "secretly-soft": { Warmth: 18 },
  confident: { Boldness: 26 }, bold: { Boldness: 30 }, dominant: { Boldness: 28, Intensity: 14 },
  femdom: { Boldness: 26, Intensity: 10 }, wild: { Boldness: 22, Mischief: 16 }, alpha: { Boldness: 24 },
  spontaneous: { Boldness: 16, Mischief: 14 }, party: { Boldness: 12, Mischief: 18 },
  playful: { Mischief: 26 }, teasing: { Mischief: 26 }, witty: { Mischief: 22 }, "bratty-sub": { Mischief: 30 },
  trickster: { Mischief: 30 }, banter: { Mischief: 20 }, gamer: { Mischief: 14 },
  "yandere-light": { Intensity: 35 }, yandere: { Intensity: 38 }, possessive: { Intensity: 30 },
  intense: { Intensity: 30 }, "dark-romance": { Intensity: 24 }, moody: { Intensity: 16 },
  mysterious: { Intensity: 16 }, vampire: { Intensity: 18 }, "slow-burn": { Intensity: 12, Warmth: 8 },
  shy: { Boldness: -20 }, submissive: { Boldness: -14, Warmth: 10 }, stoic: { Mischief: -14 },
  cold: { Warmth: -18, Intensity: 12 }, "ice-queen": { Warmth: -16, Boldness: 14 },
};

const STAT_LABELS = ["Warmth", "Boldness", "Mischief", "Intensity"] as const;

export function personalityStatsFromTags(tags: string[] | undefined, seed: string): PersonalityStat[] {
  const normalized = (tags ?? []).map((tag) => tag.toLowerCase());
  return STAT_LABELS.map((label) => {
    let value = 32 + (hashString(`${seed}::${label}`) % 29); // 32-60 deterministic base
    for (const tag of normalized) {
      const boost = STAT_BOOSTS[tag]?.[label];
      if (boost) value += boost;
    }
    return { label, value: Math.max(12, Math.min(97, value)) };
  });
}
