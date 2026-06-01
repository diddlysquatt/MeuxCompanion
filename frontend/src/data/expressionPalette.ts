// Single source of truth for portrait expressions.
// Used by:
//  - LillyStage portrait variant resolver
//  - LookStudio expression strip
//  - useChat regex stripper for [face: X] / [face: X|talk] tokens
//  - HANDOFF_GPT5_v2 system-prompt injection (backend will surface via /api/expressions/palette)

export interface ExpressionDefinition {
  id: string;
  label: string;
  pack: ExpressionPackId;
  blurb: string;
  // Words the LLM should think of when picking this face — used by the system-prompt block.
  hints: string[];
}

export type ExpressionPackId = "foundation" | "after_dark" | "playful_trouble" | "story" | "full_set";

export const EXPRESSION_PALETTE: ExpressionDefinition[] = [
  { id: "neutral",     label: "Neutral",     pack: "foundation",      blurb: "Calm baseline",                hints: ["calm", "open", "default"] },
  { id: "soft_smile",  label: "Soft Smile",  pack: "foundation",      blurb: "Warm, gentle reaction",        hints: ["warm", "gentle"] },
  { id: "happy",       label: "Happy",       pack: "foundation",      blurb: "Bright, open joy",             hints: ["happy", "bright"] },
  { id: "laugh",       label: "Laugh",       pack: "foundation",      blurb: "Out-loud laugh",               hints: ["laughing", "haha"] },
  { id: "playful",     label: "Playful",     pack: "playful_trouble", blurb: "Light, mischievous spark",     hints: ["playful", "cheeky"] },
  { id: "teasing",     label: "Teasing",     pack: "playful_trouble", blurb: "Sly, taunting",                hints: ["tease", "taunt"] },
  { id: "smirk",       label: "Smirk",       pack: "playful_trouble", blurb: "Knowing half-smile",           hints: ["smirk", "smug", "knowing"] },
  { id: "blush",       label: "Blush",       pack: "after_dark",      blurb: "Flushed, embarrassed warmth",  hints: ["blush", "flush", "shy"] },
  { id: "flirty",      label: "Flirty",      pack: "after_dark",      blurb: "Inviting, charged",            hints: ["flirty", "inviting"] },
  { id: "sultry",      label: "Sultry",      pack: "after_dark",      blurb: "Heavy-lidded, hungry",         hints: ["sultry", "wanting"] },
  { id: "dreamy",      label: "Dreamy",      pack: "after_dark",      blurb: "Soft-focus, lost in it",       hints: ["dreamy", "drift"] },
  { id: "shy",         label: "Shy",         pack: "after_dark",      blurb: "Eyes down, vulnerable",        hints: ["shy", "small"] },
  { id: "wink",        label: "Wink",        pack: "playful_trouble", blurb: "Quick mischief flash",         hints: ["wink"] },
  { id: "surprised",   label: "Surprised",   pack: "story",           blurb: "Eyes wide, caught off-guard",  hints: ["surprised", "shock"] },
  { id: "excited",     label: "Excited",     pack: "playful_trouble", blurb: "Eager, can't sit still",       hints: ["excited", "eager"] },
  { id: "curious",     label: "Curious",     pack: "story",           blurb: "Head-tilt, listening in",      hints: ["curious", "interested"] },
  { id: "thinking",    label: "Thinking",    pack: "story",           blurb: "Considering",                  hints: ["thinking", "consider"] },
  { id: "focused",     label: "Focused",     pack: "story",           blurb: "Locked in",                    hints: ["focused", "dialed in"] },
  { id: "serious",     label: "Serious",     pack: "story",           blurb: "Steady, no jokes",             hints: ["serious", "level"] },
  { id: "tender",      label: "Tender",      pack: "foundation",      blurb: "Protective, soft",             hints: ["tender", "close"] },
  { id: "reassuring",  label: "Reassuring",  pack: "foundation",      blurb: "It's okay, breathe",           hints: ["reassure", "okay"] },
  { id: "proud",       label: "Proud",       pack: "foundation",      blurb: "Lit up by you",                hints: ["proud"] },
  { id: "mischievous", label: "Mischievous", pack: "playful_trouble", blurb: "Up to something",              hints: ["mischievous", "trouble"] },
  { id: "sleepy",      label: "Sleepy",      pack: "after_dark",      blurb: "Late-night drowsy",            hints: ["sleepy", "drowsy"] },
  { id: "pouting",     label: "Pouting",     pack: "playful_trouble", blurb: "Pretty pouting",               hints: ["pout"] },
  { id: "concerned",   label: "Concerned",   pack: "story",           blurb: "Worried for you",              hints: ["concerned", "worried"] },
  { id: "longing",     label: "Longing",     pack: "after_dark",      blurb: "Aching for closeness",         hints: ["longing", "ache"] },
  { id: "skeptical",   label: "Skeptical",   pack: "story",           blurb: "Brow up, not buying it",       hints: ["skeptical", "doubt"] },
  { id: "relieved",    label: "Relieved",    pack: "foundation",      blurb: "Exhale of relief",             hints: ["relieved"] },
  { id: "talking",     label: "Talking",     pack: "foundation",      blurb: "Generic talking pose",         hints: ["talking", "speech"] },
];

export const EXPRESSION_IDS = EXPRESSION_PALETTE.map((expression) => expression.id);

export const EXPRESSION_BY_ID = new Map(EXPRESSION_PALETTE.map((expression) => [expression.id, expression]));

export interface ExpressionPackDefinition {
  id: ExpressionPackId;
  label: string;
  blurb: string;
  promptSuffix: string;
}

export const EXPRESSION_PACKS: ExpressionPackDefinition[] = [
  {
    id: "foundation",
    label: "Foundation",
    blurb: "Core expressions for everyday conversation and soft connection.",
    promptSuffix: "clean portrait continuity, natural skin texture, cinematic polish, expressive eyes",
  },
  {
    id: "after_dark",
    label: "After Dark",
    blurb: "Sensual late-night chemistry: flirty, adult, magnetic, confident.",
    promptSuffix: "adult after-dark energy, magnetic eye contact, glossy lips, warm low light, tasteful boudoir mood",
  },
  {
    id: "playful_trouble",
    label: "Playful Trouble",
    blurb: "Teasing, bratty, bright, mischievous energy with a sexy edge.",
    promptSuffix: "playful teasing energy, cheeky attitude, lively eyes, feminine confidence",
  },
  {
    id: "story",
    label: "Story Beats",
    blurb: "Useful reactions for real conversations and roleplay turns.",
    promptSuffix: "cinematic reaction shot, strong readability, same outfit and framing",
  },
  {
    id: "full_set",
    label: "Full Set",
    blurb: "Everything: build the whole portrait library plus talking variants.",
    promptSuffix: "maintain exact character continuity across the full portrait library",
  },
];

export const EXPRESSION_PACK_BY_ID = new Map(EXPRESSION_PACKS.map((pack) => [pack.id, pack]));

export const LOOK_PACK_REQUIRED_EXPRESSIONS = [
  "neutral",
  "soft_smile",
  "happy",
  "playful",
  "teasing",
  "flirty",
  "sultry",
  "tender",
  "curious",
  "talking",
] as const;

export function expressionsForPack(packId: ExpressionPackId): ExpressionDefinition[] {
  if (packId === "full_set") return EXPRESSION_PALETTE;
  return EXPRESSION_PALETTE.filter((expression) => expression.pack === packId);
}

// Match `[face: X]`, `[face:X|talk]`, `[expr: X]`, `[expression: X]`, `[face]`.
// Used to strip these markers from the chat bubble while still letting the SSE
// expression event drive the stage. See useChat for the consumer side.
export const FACE_TOKEN_REGEX = /\[(?:face|expr|expression)(?:\s*:\s*([a-z_][a-z0-9_]*))?(?:\s*\|\s*([a-z_]+))?\s*\]/gi;
