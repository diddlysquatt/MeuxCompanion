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
