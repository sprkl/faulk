/**
 * Claude Code `SessionStart` hook: records the fingerprint of the code when a
 * session starts (any source: startup, resume, clear, compact, fork), unless
 * the session already has one. With it, the Stop hook lets a session through
 * once it has undone its own changes.
 *
 * It also reminds the lead to re-arm the PO's session-bound daily cron (#1135).
 * Never fails the session start.
 *
 * @doc docs/agents/verification.md
 * @doc docs/agents/po-daily-run.md
 */

import { readFileSync } from "node:fs";
import { changeFingerprint, hookRoots } from "./fingerprint.mjs";
import { agentKey, ensureBaselines, sessionKey, sessionState, stateRoot } from "./session.mjs";

/** The reminder added to the lead's context (#1135): the PO's daily cron dies with its session. */
const PO_CRON_REMINDER =
  "The product owner's daily cron belongs to the session: run CronList, then, if no PO job exists, re-create it as docs/agents/po-daily-run.md says.";

try {
  const input = JSON.parse(readFileSync(0, "utf8"));
  // The reminder is for the lead, never for a subagent.  Printed first: a failing baseline must not hide it.
  if (!agentKey(input)) {
    process.stdout.write(
      JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: PO_CRON_REMINDER } }),
    );
  }
  const key = sessionKey(input);
  const state = key ? stateRoot(input) : null;
  // A subagent never writes the session's baselines (#392), whatever fires this hook.
  if (state && !agentKey(input)) {
    ensureBaselines(sessionState(state, key), hookRoots(input), changeFingerprint, `session-start:${input.source ?? "unknown"}`);
  }
} catch {
  // See above: never block a session start.
}
