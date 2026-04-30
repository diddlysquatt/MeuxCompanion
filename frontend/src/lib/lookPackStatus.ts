import type { AvatarOutfit } from "../types";

export type LookPackStatus = "ready" | "partial" | "missing" | "broken" | string;

export function normalizeLookPackStatus(outfit: AvatarOutfit): LookPackStatus {
  const faceCount = Object.keys(outfit.expression_variants ?? {}).length;
  const talkCount = Object.keys(outfit.talk_variants ?? {}).length;
  return (outfit.look_pack_status ?? (faceCount || talkCount ? "partial" : "missing")) as LookPackStatus;
}

export function getLookPackStatusLabel(status: LookPackStatus): string {
  if (status === "ready") return "ready";
  if (status === "partial") return "partial";
  if (status === "missing") return "missing";
  if (status === "broken") return "broken";
  return status;
}
