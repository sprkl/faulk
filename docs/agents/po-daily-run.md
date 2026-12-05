---
type: Agent Configuration
title: "Product-owner daily run"
description: "How the lead schedules, launches and closes the daily product-owner run: the session cron to re-arm at every session, its prompt, the run's procedure and what the lead does afterwards."
status: draft
---

# Product-owner daily run

The product-owner agent (`.claude/agents/product-owner.md`) explores the latest `develop`, produces a track and logs the run in issue #362. The lead starts it once a day and closes the loop afterwards. This page is the lead's checklist; the agent's own method stays in its file.

## Schedule: a session cron the lead re-arms

The trigger is a `CronCreate` job: `cron: "23 8 * * *"`, `recurring: true`. That job belongs to the session: it vanishes when the session closes and expires after 30 days. Nothing in the repository or on GitHub restores it, so at every session start, resume, clear or compact (the hook fires on all four, and re-checking is harmless) the lead:

1. runs `CronList`;
2. if no job's prompt starts with the marker `Daily product-owner run.`, runs `CronCreate` with the prompt below. Keep that first sentence unchanged when editing the prompt; if the rest of the prompt changes, delete the old job (`CronDelete`) before creating the new one, or the PO runs twice a day.

A session that lives past 30 days loses the job: note the day it was armed in the cron job's own session and re-arm it on the 28th day (no hook fires mid-session, so this rests on the lead). If the lead's session opens after 08:23 and `<main checkout>/.qa/po-run-<date>/` does not exist for today, run it once at once (catch-up). Before every run, skip it if that folder already exists or the latest comment of #362 is dated today; otherwise the lead creates the folder itself first, which claims the day, then launches the agent (two sessions with two crons, or a re-arm after a compact, must not start a second run). Only one lead session should hold the cron. CronList cannot see another session's job, so the hook's reminder alone cannot tell: when the founder says another lead session is open, do not re-arm in this one. If the launch fails or the run dies after the folder was created, the lead removes the folder (nothing ran) or resumes the run in it (something ran), so a retry is possible.

The `SessionStart` hook (`scripts/agent-qa/session-start.mjs`) reminds the lead of this at the start of each session. Scheduled cloud agents do not fit: the PO builds `develop` locally, in the main checkout's environment.

Prompt of the cron (verbatim):

```
Daily product-owner run. Follow docs/agents/po-daily-run.md, section "The run", for today's date: at most 4 agents at once, launch the product-owner agent in the background on today's origin/develop, then do the "After the run" steps when it ends.
```

## The run

The 4-agent limit and the style rotation are the founder's rules for this run (stated in the task that created this page); the other steps follow `.claude/agents/product-owner.md`.

1. **Agent limit.** At most 4 agents run at once. If 4 are running, wait for one to end before launching the PO.
2. **Launch** the `product-owner` agent in the background, on the `origin/develop` of the day (`git fetch origin` first).
3. **Style profile.** Rotate through `morzak`, `drifting-cycles`, none (`.claude/skills/music-producer/references/styles/`). Find the last profile used in the `Form:` and style line of the latest journal comment of #362 (`gh issue view 362 --comments`), then take the next in the rotation.
4. **Form.** Pick a form from `.claude/skills/music-producer/references/forms.md` that differs from the last few runs' forms (also read in #362).
5. **Run folder.** `<main checkout>/.qa/po-run-<date>/`, in the main checkout and not in the agent's worktree.
6. **Brief.** The brief names the style profile and the form, lists the features merged since the last run (`git log <last run's develop commit>..origin/develop`, from the commit in the last journal comment) and the known limits (open issues the last run filed or confirmed).
7. **Lead check.** The brief tells the agent to apply `.claude/skills/music-producer/references/mix.md` > Levels in full (its paragraph "Measure every lead" included: every lead, the densest section, the end of any filter opening and the bars where the filter is closed, the compensation rule) and to put the figures in `analyse-wav.txt` and in the journal.

## After the run

1. **Triage** the issues the PO opened (`needs-triage`): settle, label or close each with a reason.
2. **Publish the day** in Journey, as in `docs/agents/journey.md`.
3. **Check the recorded notes against the sheet**: the journal states whether the clips built in Faulk match the sheet bar by bar; verify it from the saved project's `notes.tsv`.
4. **Send the founder an MP3** of the track.
5. **Release** from `develop` to `main` if `develop` moved since the last release (the lead does the release).
