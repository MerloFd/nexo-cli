# nexo

Sessions from terminal AI agents, all in one place.

Claude Code's `/resume` and `codex resume` each only see their own agent. If you
run more than one agent across several repositories, nothing shows you the whole
picture — and after a weekend nobody remembers where they stopped.

`nexo` reads the local session files of each agent, puts everything in one
searchable list, and opens the one you pick **in a new terminal**, without
taking down what you already have open.

## Highlights

- One list for every agent and every repository on the machine — no more
  hopping between `/resume` and `codex resume` one project at a time.
- Opens sessions in a **new terminal tab**, never replaces the one you're
  typing in.
- **Tab** marks several sessions, **Enter** reopens all of them at once.
- **`--send`** asks each reopened session "where did we leave off?" for you,
  after confirming — no more retyping the same question into every tab.
- Built-in **credential scanner** (`nexo scan`) that never prints the value it
  found, and a redaction pass that cleans every place the secret is stored —
  for Codex, the rollout log *and* the SQLite index.
- **Token usage breakdown** (`nexo usage`) by day, agent, model and project.
- Projects, sessions and a live conversation preview side by side.
- **continue**: one Enter on the home screen resumes your last session.
- **`nexo ask`**: ask your own agent about your sessions, through read-only tools.
- An ant carrying a leaf keeps you company.
- 11 terminal environments detected automatically (see [Where the session
  opens](#where-the-session-opens)), Windows included — most competing tools
  are Unix-only.

## Supported agents

| | List, search, resume | `usage` | `scan` | `scan --redact` | Preview |
| --- | :-: | :-: | :-: | :-: | :-: |
| [Claude Code](https://claude.com/claude-code) | yes | yes | yes | yes | yes |
| [Codex](https://openai.com/codex/) | yes | yes | yes | yes | yes |

Every cell above is exercised by a test.

[opencode](https://opencode.ai) was supported until it was dropped — its
2.0 release renamed the `session` table to `session_v2`, so the adapter
silently returned nothing on any current install, and `scan`/`usage` could
never work at all because opencode keeps conversations in a `session_message`
table rather than a file. Rather than ship a third agent that reads as
supported and isn't, it was removed.

## Install

```
git clone https://github.com/MerloFd/nexo-cli
cd nexo-cli
npm install --omit=dev
npm install -g .
```

Node 22.13+ (it uses the built-in `node:sqlite`). The interactive screens are
built with [Ink](https://github.com/vadimdemedes/ink); `--list`, `--json` and
the plain-text reports do not load it.

## Usage

```
nexo                open the home screen
nexo sessions       list the sessions and open the one you pick
nexo <term>         open the session list already filtered
nexo scan           look for credentials leaked into the session logs
nexo usage          token usage overview
nexo ask            ask your agent about your sessions
nexo mcp            serve the read-only session tools to an agent (MCP, stdio)
nexo --help         this help

Options:
  --list              just print the sessions, no interactive list
  --json              JSON output (works for scan and usage too)
  --open <id>         open that session directly (a prefix of the id is enough)
  --send <text>       ask to send this text to every session you open (Herdr, tmux, WezTerm, kitty)
  --redact            in scan, remove high-confidence secrets (no confirmation)
  --week              in usage, group by week instead of day

In the list:
  type                searches right away, no prefix needed
  left/right          switch between projects, sessions and preview
  up/down, ctrl+p/n   move, or scroll the preview
  pgup/pgdn/home/end  jump
  ctrl+left/right     cycle the agent filter tab
  ctrl+a              switch between every project and the current one
  ctrl+t              show or hide the preview
  tab                 mark the session (repeat on more), enter opens them all
  enter               open the session
  ?                   help (while the search is empty)
  esc                 clears the search; with it empty, quits
```

## Home screen

Typing `nexo` alone opens a centered menu:

```
       sessions from terminal AI agents, all in one place

  ╭──────────────────────────────────────────────────────────────╮
  │ » c  continue        3min · api · Fix the login redirect     │
  │   1  nexo sessions   browse and reopen sessions              │
  │   2  nexo usage      token usage by day and project          │
  │   3  nexo scan       find leaked credentials                 │
  │   4  nexo ask        ask your agent about your sessions      │
  ╰──────────────────────────────────────────────────────────────╯
           11 sessions · 7 projects · last activity 3min

     ↑↓ move   enter open   c continue   1-4 screens   q quit

           [ a small ant walking along a dotted trail ]
```

**continue** is selected when you open nexo, so `nexo` + Enter resumes your most
recent session. Arrows and **Enter**, or **c** and **1**–**4**, open an option.
**Esc** inside a screen comes back to the menu; **q** or Esc on the menu quits,
and Ctrl+C quits from anywhere. Opening a session or redacting a credential
closes nexo so you see the result.

`nexo sessions`, `nexo usage`, `nexo scan` and `nexo ask` go straight to each
screen. A search term or an output flag (`--list`, `--json`) also skips the menu,
and so does running without a terminal (pipe, script, CI). `sessions`, `usage`,
`scan`, `ask` and `mcp` are command names, so they can't be used as the first
search term.

### The ant

A small pixel art ant, in the same blue tones as the interface, carries a leaf
along a dotted trail below the menu, from left to right. It stops to sleep after a
day without activity, and panics when `scan` (opened from the menu) finds a
high-confidence credential. It hides on short terminals (it needs about 22 rows)
and with `NO_COLOR`; `NEXO_NO_PET=1` turns it off.

Inside the screens a smaller one sits at the bottom left, when there is height to
spare: it eats its leaf in the session list, searches with a magnifying glass in
`scan`, and puzzles over the numbers in `usage`.

## nexo ask

A chat with **your own agent** about your sessions: "where did I stop?", "which
session talked about supabase?", "summarize this week by project".

- Uses Claude Code (`claude -p`), or Codex (`codex exec`) when installed; **Tab**
  switches between them. It runs on your account and **consumes tokens**.
- Claude runs with **no built-in tools** (no shell, no files, no web), no user
  settings or skills, and without saving a session. It can only call nexo's three
  read-only tools: list, search and read sessions.
- Codex runs in its read-only sandbox, which still lets it read local files. This
  path is covered by tests with sample events but has **not been tried against a
  real Codex install**.
- Credentials that nexo detects are replaced with `[REDACTED]` before the text
  reaches the agent. Detection is pattern based, so it can miss one.
- Claude uses the `sonnet` model; set `NEXO_ASK_MODEL` (or
  `NEXO_ASK_CODEX_MODEL`) to change it.

### Using the same tools from your agent

`nexo mcp` is an MCP server, so the agent you already use can search your
sessions without parsing CLI output:

```
claude mcp add --scope user nexo -- nexo mcp
# Windows
claude mcp add --scope user nexo -- cmd /c nexo mcp
```

## Session list


```
╭─ PROJECTS ─────────╮╭─ SESSIONS · nexo-cli ──────────╮╭─ PREVIEW ───────────╮
│   All projects  11 ││ » Session switcher tool        ││ you                 │
│ » nexo-cli   ●●  3 ││   claude · 1h · 42 turns       ││ where did we stop?  │
│   web        ●   2 ││   Fix recurrences              ││                     │
╰────────────────────╯╰────────────────────────────────╯╰─────────────────────╯
```

A **project** is the root of the git repository the session ran in, so
subfolders and worktrees are grouped with it. Outside git, the project is the
folder itself. Projects are ordered by latest activity; folders that no longer
exist are dimmed and listed last. Two projects with the same folder name also
show the parent folder.

Type anything and the search starts — no prefix. It ignores accents and case,
treats several terms as AND, looks at agent, branch, title, directory and
summary, and narrows the project column too. Esc clears it and, once empty,
quits.

**Tab** marks the highlighted session (✓) and moves to the next one — it opens
nothing by itself. Mark as many as you like, then **Enter** opens all of them
at once. Marks survive searching and switching project. With nothing marked,
Enter opens the highlighted session and closes the list.

The label is the session's real name: the one you set with `/rename`, or the one
the agent generated, or your first message — in that order.

All three columns show from 110 terminal columns up. Narrower than that, the
preview takes the place of the sessions when focused, and below 70 columns only
the focused column is on screen.

The preview opens at the **end** of the conversation, where you left off, with
Markdown formatted (headings, lists, code blocks, tables). Focus it and scroll up
to read back; it loads the last ~8000 characters. It works for Claude Code
and Codex sessions (the Codex format is covered by tests, not yet tried against a
real install).

Session age is color coded: green under an hour, cyan under a day, yellow under
a week, and dim beyond that.

### `--send`, resuming several sessions at once

```
nexo --send "where did we leave off?"
```

Closing several agents and having to open each one back up just to ask it
where it stopped gets old fast. With `--send`, opening a session (or a whole
batch marked with Tab) asks first — a modal, defaulting to **No** — and only
sends the text once you confirm with **S**:

```
┌───────────────────────────────────────────────────────┐
│ Send this message to these 3 sessions about to open?  │
│                                                        │
│ "where did we leave off?"                             │
│                                                        │
│ [Enter] No (default)    [S] Yes    [Esc] cancel       │
└────────────────────────────────────────────────────────┘
```

Supported by **Herdr, tmux, WezTerm and kitty** — every backend that has its
own way to type into a specific pane after opening it. Herdr knows exactly
when the agent finished booting before it sends anything; the other three
don't expose that, so they wait a fixed ~2.5s instead — a best-effort
estimate, not a guarantee, on a slow machine the agent might not be ready
yet. On any other backend (Windows Terminal, plain cmd/PowerShell, GNOME
Terminal, Konsole, Xfce Terminal, iTerm2, Terminal.app), the session still
opens normally and `nexo` tells you the text wasn't sent, instead of staying
quiet about it.

### Where the session opens

From the most capable option to the least:

| Environment | Result |
| --- | --- |
| Herdr | new tab, labeled with the session's title |
| WezTerm | new tab |
| kitty | new tab (needs `allow_remote_control yes` in kitty.conf) |
| iTerm2 | new tab |
| Windows Terminal | new tab |
| tmux | new window |
| classic cmd / PowerShell | new window |
| GNOME Terminal | new tab |
| Konsole | new tab (needs "Run all Konsole windows in a single process") |
| Xfce Terminal | new tab |
| Terminal.app | new window (no reliable way to force a tab without extra permissions) |
| anything else | prints the ready command |

WezTerm, kitty and iTerm2 are detected by an environment variable that only
exists when you're actually running inside them — a near-certain match.
GNOME Terminal, Konsole and Xfce Terminal are only detected by checking if
the program is installed, which is a guess if more than one is present.
None of them is required, and if one fails the next takes over.

Inside the VS Code integrated terminal the session opens in an external
terminal: VS Code exposes no API to create a tab from the command line
([vscode#238786](https://github.com/microsoft/vscode/issues/238786)).

## Configuration

No setup required — everything below has a sane default and is optional.

| What | Where | Override |
| --- | --- | --- |
| Session cache | `~/.nexo-cache.json` | `NEXO_NO_CACHE=1` disables it |
| Scan cache | `~/.nexo-scan-cache.json` | `NEXO_NO_CACHE=1` disables it too |
| Claude sessions | `~/.claude/projects/` | — |
| Codex sessions | `~/.codex/` | `CODEX_HOME=/some/path` |
| Color output | on when the terminal supports it | `NO_COLOR=1` turns it off |

Everything else nexo reads from the environment (`WT_SESSION`, `TMUX`,
`WEZTERM_PANE`, `KITTY_WINDOW_ID`, `TERM_PROGRAM`, `HERDR_ENV`) is for
*detecting* which terminal is running — you don't set those, your terminal
does. `NEXO_FORCE_FALLBACK=1` exists so the test suite never opens real
terminal windows.

The cache is keyed by each session file's mtime and size, so it only re-reads
what actually changed — that's what keeps the list opening in about 100ms
even with hundreds of sessions on disk. Delete `~/.nexo-cache.json` (or run
with `NEXO_NO_CACHE=1`) if a session ever shows stale data.

## nexo scan

Scans the session logs for credentials that went through the chat. The value
is always masked — the report never shows what it found, only that it found
something and where.

**What it looks for.** High confidence (can be redacted): AWS, GitHub, GitLab,
Anthropic, OpenAI, Google, Stripe, Slack, npm, Hugging Face, Groq, Replicate,
Supabase, SendGrid, Mercado Pago, DigitalOcean, Shopify, Telegram and Discord
keys, tokens or webhooks; JWTs; private keys with their body; connection strings
with a password; Laravel `APP_KEY`. To review: password-like assignments
(including JSON and PHP arrays), `Authorization` headers, URLs with a password, a
key header without its body, expired JWTs, and random strings near a sensitive
word. A Supabase-style `anon` JWT is public and listed as low confidence. Code
references (`process.env.X`), placeholders and validation rules are ignored.
Whole lines are read, however long.

Opened from the home screen, or by `nexo scan` in a terminal when there is at
least one high-confidence finding to act on. Findings on the left, colored by
confidence, and the details of the highlighted one on the right (session, folder,
line and file), from 100 terminal columns up.

```
╭─ FINDINGS ─────────────────────────────╮╭─ DETAILS ─────────────────╮
│ » HIGH AWS access key  AKI********QQ   ││ AWS access key            │
│   claude · Templates for EN            ││ HIGH  AKI********QQ       │
│   HIGH GitHub token  ghp********ZZ (4x)││ Found in                  │
│   claude · Fix recurrences             ││ line 1292                 │
╰────────────────────────────────────────╯╰───────────────────────────╯
 ↑↓ move   tab mark (high-confidence only)   enter redact   esc quit
```

**Tab** marks a finding (only high-confidence ones — the same ones `--redact`
targets), **Enter** asks for confirmation, listing the masked credentials about to
be rewritten and defaulting to **No**. Only **S** confirms. Only the findings you
actually picked get touched — everything else in that session file, and every
other session, is left alone. With nothing marked, Enter acts on the highlighted
row instead.

Piped, scripted, or with `--json`, the output stays the static grouped report
of always:

```
34 high-confidence finding(s) and 66 to review, across 22 session(s).

HIGH CONFIDENCE - this shape only exists in real credentials:

  Templates for EN
    claude · 4d ago · C:\DEV\Project
      AWS access key: AKI********GZ (56x)  line 1292
```

Two things the static report makes explicit:

1. **Rotate the credential.** It was already sent to the provider along with the
   conversation; deleting the local file undoes nothing.
2. Then clean the log, which sits in plain text in your profile and can be read
   by any process running as you.

`nexo scan --json` returns metadata only — type, count and location. Never the
secret itself. It's cached the same way the session list is (see
[Configuration](#configuration)): a session that hasn't changed since the last
scan isn't re-read.

**Exit code**: `0` clean, `1` a `--redact` failed on a file, `2` at least one
high-confidence finding — medium and low confidence never fail the command,
so a CI or pre-commit hook can gate on `nexo scan --json` without getting
noisy false positives from a stray hash or an example password:

```
nexo scan --json || exit 1
```

### `--redact`

```
nexo scan --redact
```

Same rewrite as picking every high-confidence finding in the interactive
table, but non-interactive and unconditional — for automation, where nothing
is there to confirm a modal. Replaces the value in place with `[REDACTED]`,
keeping the line valid JSON.

**Codex sessions store the same secret twice**, so both are cleaned in one go
and the report says how much came out of each:

```
REDACTING (high-confidence findings only):
  0199aaaa: 2 occurrence(s) removed (1 in the session log, 1 in the Codex index)
```

The session log is the rollout JSONL; the index is the `first_user_message`
column of `state*.sqlite`, which is also what nexo shows as the session
summary in the list. Cleaning only the log would leave a readable copy in the
database — and still show it on screen.

Deliberately narrow:

- **High-confidence findings only** (a real key/token shape). Medium and low
  confidence findings can be quoted code or noise, and rewriting one by
  mistake is not reversible — those are left alone; review them by hand.
- **A session changed in the last 5 minutes is skipped**, since a live agent
  may still be appending to that same file — rewriting under it could
  corrupt the next write. This is a heuristic, not a guarantee.
- **A Codex database being written to right now is skipped too** — and that
  one is not a heuristic. Before touching anything, nexo asks SQLite for the
  write lock (`BEGIN IMMEDIATE`); if another process holds it, the session is
  skipped whole, log included. The database goes first precisely so a refusal
  leaves nothing half-cleaned. This also covers WAL mode, where the main
  `.sqlite` file's mtime can sit still while writes are happening.
- For a private key, the **whole PEM block** is removed, not just the
  `-----BEGIN...-----` marker line the report shows.
- If the log write fails *after* the database was already committed, the
  report says `PARTIAL` instead of reporting success — a half-clean session
  that reads as done is the one outcome worth shouting about.

This only removes the **local copy**. The secret was already sent to the
provider with the conversation — rotate it; `--redact` does not undo that.

## nexo usage

An interactive dashboard when run in a terminal, a static report otherwise
(piped, scripted, or with `--json`).

```
╭──────────────────────────────────────────────────────────────────────╮
│ Total: 528.8M tokens across 1932 turns · All time                    │
│ input 4k 0%   output 4.1M 1%   cache read 507.1M 96%   ...           │
╰──────────────────────────────────────────────────────────────────────╯
╭─ DAYS ───────────────────────╮╭─ BREAKDOWN ──────────────────────────╮
│ » All time   528.8M          ││ By project                           │
│   2026-11-30 329.6M ████████ ││ api    364.7M ███████████████   69%  │
│   2026-11-25  41.5M █        ││ web     99.9M ████              19%  │
╰──────────────────────────────╯╰──────────────────────────────────────╯
 ← → column   ↑↓ move or scroll   tab day/week   esc back or quit
```

The breakdown by project, model and agent follows the highlighted day or week.
**Tab** switches between days and weeks, **→** or **Enter** focuses the breakdown
to scroll it, and **Esc** goes back, then quits. "By project" groups folders the
same way the session list does.

## Similar projects

- [fast-resume](https://github.com/angristan/fast-resume) — same idea, in Rust,
  with more agents. Ships no Windows binary and uses `exec()`, replacing your
  current session instead of opening another one.
- [ccusage](https://ccusage.com) — token and cost accounting for ~18 agents.
  More thorough than `nexo usage`, but it neither lists nor resumes sessions.

## Tests

```
npm test
```

320 tests on `node:test`, with no test framework. Keyboard handling lives in
pure functions (`src/ui/state.js` and `src/ui/*State.js`)
that take state and return state; the Ink screens (`src/ui/*.mjs`) are rendered
into a fake terminal, so nothing needs a real one. The redact tests spawn a real
competing process holding a SQLite write lock, to prove the session is skipped
instead of half-cleaned.

## License

MIT
