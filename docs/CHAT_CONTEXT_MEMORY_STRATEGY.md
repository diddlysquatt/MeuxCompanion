# Chat Context and Memory Strategy

Last updated: 2026-05-28

Purpose: keep LillyCompanion's chat flow usable with long user messages without accidentally turning every turn into an enormous paid-context request.

## Current Behavior

- The composer allows up to 20,000 characters.
- The backend stores local per-character session history.
- Prompt assembly uses a bounded recent-history window plus character state and memory recall, not the whole transcript.
- Default prompt history is `20` recent messages and default memory recall is `4` relevant memory items.
- Pirate prompt drafting sends only the last six non-failed/non-streaming messages, capped to 500 characters each, and excludes private creator notes, raw memory, local paths, and keys.

This means a long single message can still be expensive, but old chat history is already bounded.

## Cost Policy

Use model-specific prompt budgets instead of one global maximum:

- Expensive premium models: keep recent raw history short, summarize older turns, and rely on retrieved memories.
- Cheaper large-context models: allow larger history windows only when the provider cost makes sense.
- Image prompt drafting: stay small and scene-focused; do not send full roleplay history.
- Voice/live mode: keep context concise because latency matters more than maximal recall.

## Next Controls

Add these as explicit settings before raising backend history limits:

- `premium_history_limit`: recent messages sent to expensive models.
- `budget_history_limit`: recent messages sent to cheaper large-context models.
- `max_user_message_chars`: visible composer/backend guard, currently 20,000.
- `auto_summarize_after_messages`: number of turns before creating a compact local summary.
- `summary_injection_enabled`: whether compact summaries are included in the prompt.
- `adult_memory_policy`: do not remember, summary only, milestone only, user-approved facts, or raw local journal.

## Branch/Edit Semantics

Current message-level actions are functional-first:

- Delete removes the selected visible message from the local session log.
- Branch truncates the current local session after the selected message.
- Edit rewrites a selected user message, truncates later turns, then regenerates from that edit.
- Regenerate on an older assistant reply truncates back to the prior user turn and resends that prior user message invisibly.

The current UI still labels this as "Main" because a richer branch picker is separate from the local truncate/regenerate behavior. The backend also has a conversation-branch API; wiring the chat panel to show named saved branches is the next UI slice.
