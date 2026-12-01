# nexo

All your terminal AI agent sessions, in one place.

`/resume` and `codex resume` only show one agent, mostly one folder at a time.
`nexo` reads the session files on your machine and lets you find any session of
[Claude Code](https://claude.com/claude-code) or [Codex](https://openai.com/codex/),
reopen it in a new terminal, check token usage, look for leaked credentials and
ask your own agent about your work.

## Install

Requires [Node.js](https://nodejs.org) **22.13 or newer** and at least one of the
two agents.

```
git clone https://github.com/MerloFd/nexo-cli
cd nexo-cli
npm install --omit=dev
npm install -g .
```

Then run `nexo` from any folder.

The global command points to the cloned folder, so keep it. To update:
`git pull` and `npm install --omit=dev` inside it.

**Windows:** if PowerShell says running scripts is disabled, allow local scripts
for your user, or call `nexo.cmd` instead:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

## Quick start

```
nexo
```

```
  ╭──────────────────────────────────────────────────────────────╮
  │ » c  continue        3min · api · Fix the login redirect     │
  │   1  nexo sessions   browse and reopen sessions              │
  │   2  nexo usage      token usage by day and project          │
  │   3  nexo scan       find leaked credentials                 │
  │   4  nexo ask        ask your agent about your sessions      │
  ╰──────────────────────────────────────────────────────────────╯
```

Press **Enter** to resume your last session, or pick a screen. **Esc** goes back,
**q** quits from the menu, **Ctrl+C** quits from anywhere.

## Commands

| Command | What it does |
| --- | --- |
| `nexo` | home screen |
| `nexo sessions` | browse and reopen sessions |
| `nexo <term>` | session list, already filtered |
| `nexo usage` | token usage |
| `nexo scan` | look for credentials in the session logs |
| `nexo ask` | chat with your agent about your sessions |
| `nexo mcp` | MCP server with read-only session tools |
| `nexo --help` | help |

| Option | What it does |
| --- | --- |
| `--list` | print the sessions as text |
| `--json` | JSON output (sessions, `scan`, `usage`) |
| `--open <id>` | open one session (an id prefix is enough) |
| `--send <text>` | offer to send this text to each session you open |
| `--redact` | with `scan`: rewrite high-confidence secrets, no confirmation |
| `--week` | with `usage`: group by week |

`sessions`, `usage`, `scan`, `ask` and `mcp` are command names, so they can't be
the first search term. Without a terminal (pipe, script, CI) nexo prints plain
text.

## Sessions

```
╭─ PROJECTS ─────────╮╭─ SESSIONS · api ───────────────╮╭─ PREVIEW ───────────╮
│   All projects  11 ││ » Fix the login redirect       ││ you                 │
│ » api        ●●  3 ││   claude · 3min · 42 turns     ││ where did we stop?  │
│   web        ●   2 ││   Add rate limiting            ││                     │
╰────────────────────╯╰────────────────────────────────╯╰─────────────────────╯
```

| Key | Action |
| --- | --- |
| type | search title, folder, branch, agent and first message |
| ← → | switch between projects, sessions and preview |
| ↑ ↓, PgUp, PgDn | move, or scroll the preview |
| Enter | open the selected session |
| Tab | mark sessions; Enter then opens all of them |
| Ctrl+← → | filter by agent |
| Ctrl+A | current project / all projects |
| Ctrl+T | show or hide the preview |
| ? | help (while the search is empty) |
| Esc | clear the search, then leave |

- A **project** is the git repository a session ran in (subfolders and worktrees
  included). Outside git, it is the folder itself.
- The **preview** shows the end of the conversation, where you left off.
- The preview needs 110 columns to sit beside the list; on narrower terminals,
  focus it with →.

### Sending a message on open

```
nexo --send "where did we leave off?"
```

nexo asks before sending (the default is **No**). Sending works in Herdr, tmux,
WezTerm and kitty. Elsewhere the session opens normally and nexo tells you the
text was not sent.

### Where sessions open

A new tab in Herdr, WezTerm, kitty, iTerm2, Windows Terminal, GNOME Terminal,
Konsole or Xfce Terminal; a new window in tmux, classic cmd/PowerShell and
Terminal.app. Anywhere else, nexo prints the command for you to run.

- kitty needs `allow_remote_control yes`.
- Konsole needs "Run all Konsole windows in a single process".
- From the VS Code terminal, the session opens in an external terminal.

## Usage

Tokens by day or week (**Tab**), broken down by project, model and agent. There
are no money figures: on a subscription plan tokens are not billed per unit.

## Scan

Finds credentials that went through your conversations. Values are always masked.

| Confidence | Examples | Can be redacted |
| --- | --- | :-: |
| High | AWS, GitHub, GitLab, Anthropic, OpenAI, Google, Stripe, Supabase and other provider keys and webhooks, JWTs, private keys, connection strings with a password | yes |
| To review | password-like assignments, `Authorization` headers, URLs with a password, expired tokens | yes, in the screen |
| Low | random strings near a sensitive word | no |

In the screen, **Tab** marks a finding and **Enter** asks for confirmation; only
**Y** (or **S**) confirms. The result shows up right there, and the screen says
why when a finding can't be redacted. Detection is pattern based: it can miss
secrets and flag false ones, so check a "to review" finding before redacting it.

> **Rotate any leaked credential.** It was already sent to the provider.
> Redacting only removes the local copy.

**Redaction rewrites your session files and can't be undone.**

- The secret is replaced by `[REDACTED]` everywhere in that session. `--redact`
  only touches high-confidence findings.
- Sessions changed in the last 5 minutes are skipped.
- For Codex, both the session log and its SQLite index are cleaned; a database
  in use is skipped.

`nexo scan` opens the screen only when there is something to redact, and prints a
report otherwise (the home screen always opens it). For automation:

```
nexo scan --json || exit 1
```

Exit codes: `0` no high-confidence finding, `1` a redaction failed or left
something behind, `2` high-confidence findings.

## Ask

```
nexo ask
```

Ask things like "where did I stop?" or "which session talked about the
database?". **Tab** switches agent when both are installed.

- It runs **your** agent, on your account: it **uses tokens**, and parts of your
  conversations are sent to that provider.
- Credentials that nexo detects are masked before reaching the agent.
- Claude Code gets only three read-only nexo tools: no shell, files or web.
- Codex runs in its read-only sandbox, which can still read local files.
- Default Claude model: `sonnet` (`NEXO_ASK_MODEL`, `NEXO_ASK_CODEX_MODEL`).

### Use it from your own agent

Give the agent you already use the same search and read tools:

```
claude mcp add --scope user nexo -- nexo mcp
```

On Windows:

```powershell
claude mcp add --scope user nexo -- cmd /c nexo mcp
```

## Configuration

Nothing to set up. Optional environment variables:

| Variable | Effect |
| --- | --- |
| `NEXO_NO_PET=1` | hide the ant |
| `NO_COLOR=1` | no colors (also hides the ant) |
| `NEXO_NO_CACHE=1` | ignore the caches |
| `CODEX_HOME` | Codex folder (default `~/.codex`) |

Claude Code sessions are read from `~/.claude/projects/`. Caches live in
`~/.nexo-cache.json` and `~/.nexo-scan-cache.json`.

## The ant

A small ant carries a leaf across the home screen and keeps you company on the
other ones. It naps after a quiet day and panics if the scan finds a credential.
It hides when the terminal is too short.

## Status

Developed on Windows. Not yet tried against a real machine or install: the macOS
and Linux terminal integrations, and Codex in the preview and in `ask`. Issues
and pull requests are welcome.

## Development

```
npm install
npm test
```

Tests use `node:test`. Screen logic lives in pure functions
(`src/ui/state.js`, `src/ui/*State.js`); the [Ink](https://github.com/vadimdemedes/ink)
screens (`src/ui/*.mjs`) are rendered into a fake terminal.

## License

MIT
