# Glue

A local browser page that shows every Claude Code session on this machine and lets you answer
them without switching terminals.

## Get started

**On Linux,** download the app: see [The Linux app](#the-linux-app). The rest of this section is for a Mac.

You need a Mac (macOS 14 or newer) with Node 20 or newer, and Claude Code 2.1.303 or newer.

```bash
git clone https://github.com/IcyDingo/agent-control-panel.git
cd agent-control-panel
./install.sh
```

`install.sh` checks for Node 20+ and Apple's Command Line Tools (`xcode-select --install`; Xcode
itself isn't needed), tells you what to install if something is missing, and builds **Glue.app**
into `~/Applications`. Then:

1. Open **Glue**. macOS may ask whether it may use your Documents folder: the panel reads the
   repositories your sessions work in.
2. The first time, **Settings** opens by itself on **Live updates**. Open it yourself any time with the gear (⚙)
   in the top bar, **⌘,** in the app (**Glue › Settings…**), or `,` in a browser when you aren't typing. It is where
   everything is set, for every workspace and for Glue itself (see [Settings](#settings)). A first run needs two things,
   for the workspace in view, marked **Needed**:
   - **Sign in to Claude.** The panel has no login of its own: the overseer and new agents run on the
     profile's Claude Code login. **Sign in in Terminal…** opens Terminal running `claude auth login` on that
     profile (or copy the command).
   - **Turn on live updates.** It adds the panel's hooks to that profile's `settings.json` (and keeps a copy of
     the old file). Sessions you start after that show up on the board; one already running keeps asking in its
     terminal until it restarts.

   If you use more than one Claude Code profile, each is a Claude login, and Settings does both steps for every one of
   them, without switching (see [Workspaces](#workspaces)). **Done** at the foot of the dialog (or **Skip for now**) ends
   the first run, remembered in `prefs.json`. Esc or ✕ just closes it, and it opens again the next time the page loads,
   until you press one. Everything else in Settings is optional: GitHub, desktop alerts, naming and colouring the
   workspaces. Then start your first agent, with **New agent** or `claude` in any terminal.

   Later on, a lapsed login shows by itself. Signed out of Claude, an amber banner says so with **Sign in in
   Terminal…**, **Copy command** and **Open Settings**, and goes once you're back in. The banner names the login, among
   those the workspace in view uses. A login without the hooks gets a "Live updates are off" banner with **Turn on live updates** the same way. With `gh` signed out, the
   GitHub button turns amber and its panel has the same Terminal sign-in. The panel looks every few minutes while a page
   is open, when you come back to its window, while Settings is open, and at once when the overseer, a launch or a reply
   fails with a login error.
3. The first **Done** starts a short tour: the rail, **Settings**, **New agent**, Ask Glue, GitHub and the
   keys, one at a time (→ or Enter next, ← back, Esc ends it). **Take the tour**, under Settings › Glue › Look & keys,
   runs it again.

`install.sh` also installs a background service, so the panel keeps holding requests and answering hooks when the app
isn't open; `./install.sh --no-daemon` skips it.

Keep the folder where you cloned it: the service and the app run the panel from there. To update, `git pull`
and run `./install.sh` again: it rebuilds the app and restarts the service on the new code. To use it without the app,
see [Run it](#run-it). To take it out again, see [Uninstall](#uninstall).

**Coming from Agent Panel?** Glue is its new name. Pull and run `./install.sh` once: it builds **Glue.app**, removes
**Agent Panel.app** and the `local.agent-panel` service, and moves `~/Library/Application Support/Agent Panel` (your
profile choice, the overseer's conversation, the PR watcher's memory) and `~/Library/Logs/Agent Panel` across to
`Glue`. Your hooks need nothing: they point at the port, not the name. The new app is a new app to macOS, so it asks
again for your Documents folder and for notifications, and the app's own view settings (theme, folded queues) start
fresh. The `ACP_*` environment variables keep their names. The repository is still `agent-control-panel`.

Everything stays on your computer: the server listens on 127.0.0.1 only, and the page fetches nothing from anywhere
else (its typeface, Geist, comes with it).

**The board** is a rail on the left: **Needs you**, then your **spaces**, a section for each repository agents
work in, **Other folders** and **Finished** (see [The rail](#the-rail)). Needs you is always open. Click any other
section's header to fold it to one line, which keeps its count and the name of its newest session.
Finished starts folded; Settings › Glue › Look & keys offers Other folders and Finished, and what you
fold there is the same in every window. A repository's or space's section you fold stays folded in that browser
(or the app) only. Drag the rail's right edge to widen it (double-click for the default).
The **+** on a space's or repository's header starts a new agent there: New agent opens with that space and folder
filled in, asking only what it should do (**More options** shows the rest).
Each session is one row: its state square, its name, what it is doing (the tool it runs, or what it asks
for: `Bash`, `Asks`, `Plan`, with `sub:` in front when a subagent is asking) and its age. Hover a row for its
branch, folder and the full text; hover its right end for Interrupt, End or Remove. A session with
subagents gets a chevron, and while one of them runs or waits its tree is open under the row: each
subagent with its own square, title and age, `asks you` in amber when a request waits on it, and
`done` when it has finished. The tree folds by itself 20 seconds after the last one finishes; the chevron
(or → and ←) wins until a new subagent starts. Click a subagent row to open its session with that
subagent marked in the details.

The keys move you: ↑ and ↓ step through the rows and open each session as they go (into an open tree
too), → and ← unfold and fold the selected session's subagents, `n` jumps to the next session that
needs you, `/` opens a find field that filters the rows by name (Esc clears it), and `[` collapses the rail to a
slim strip or shows it again (so does the button at the top of the rail). None of them fire
while you type. Click a row to open its panel in the rest of the window. The
panel reads like a chat: one line on top with its name, state, kind, mode and age (Close is the icon
at its right), the conversation in the middle, and what it's asking and the box to
write in pinned along the bottom. The box carries one chip for its mode, model and effort; click it to
change any of them. What the box will do is the Send button's tooltip. The chat keeps
to reading width on a big screen. Its details sit in a column on the right: its folder and branch, the
command that reopens it, its subagents (each titled with the task its parent gave it) and the buttons that
stop it. The column's **Details** tab folds it to a strip, and dragging its left edge widens it (double-click
for the default). On a narrow panel a **Details** button in the header slides the same column in over the chat;
the button again, its ✕, Esc or a click outside closes it. Collapsed, the rail is a
44px strip with one state light per session (amber when it needs you, the name in its tooltip), so the panel
gets nearly the whole window and nothing that needs you drops out of sight. When the open session goes away, the top of Needs you takes its place;
close it yourself and the space offers that one instead. On a narrow window the rail takes the width
and an open session covers it.

Each row's tooltip names the session's **branch**: which branch, in a repository's main checkout or in a
worktree. The panel says which worktree of which repository, and
names the other live sessions in the same checkout, since they share its branch and files (one that
switches the branch switches it for all of them). Where a session works comes from its transcript, so it
follows a session that moves into a worktree after it starts, which `claude agents` doesn't (it keeps the
folder the session started in). When a session edits files in other checkouts, its panel lists those too
("Also edits files in agent-control-panel (main)"). Branches are read from the files under `.git`, never
by running git.

When a session or subagent asks for something, the request appears in its panel:

- **Permission:** allow it, edit the command first, allow and remember, or deny with a reason.
- **Question** (`AskUserQuestion`): pick an option per question, or type your own answer.
- **Plan** (`ExitPlanMode`): read the plan, then approve it (in auto mode, or asking before edits)
  or send it back with what to change.

**New agent** launches a background session (`claude --bg`) with a prompt, folder, name, agent type,
model and permission mode (rows of buttons), and effort (a slider; **Default** leaves it to your profile's
own default). The folder can be any folder: **Choose…** opens the Mac's folder
dialog, and typing a path suggests the folders under it. A folder Claude Code hasn't been trusted in
yet needs `claude` run there once first, to accept its trust prompt.

**Its own worktree** launches it with `claude --worktree`: Claude Code makes
`.claude/worktrees/<name>` on a new branch `worktree-<name>`, starting from the remote's default
branch (`origin/main`, say), or from the current commit when the repo sets
`worktree.baseRef: "head"`. The name follows the agent's name unless you type one; left blank,
Claude picks one. The launcher says where it will land before you launch. The switch is off for a
folder outside git. For the first few seconds the session is still in the folder you picked, while
Claude Code fetches and makes the worktree. Removing the session later removes its worktree too,
unless the worktree holds work.

The panel is dark unless you pick otherwise: the moon button, top right, offers **Dark**, **Light** or **Match
the Mac**, remembered in that browser (or the app).

It fills the gaps in `claude agents` (agent view): agent view can't answer a permission prompt
without attaching, it doesn't list sessions in other terminals until you `/bg` them, and it gives
subagents no rows of their own.

## Run it

```bash
node server.mjs            # or: npm start
open http://127.0.0.1:4747
```

Node 20+, and `python3` (it comes with macOS's command-line tools) for the helpers that work a background
session's screen: switching its mode, answering a question it no longer holds, running a `/command`. Nothing to
install. `ACP_PORT` changes the port; if you change it, change the hook URLs too.

This works on Linux as well (`xdg-open` in place of `open`): the server keeps its data in `~/.config/glue` there, and
opens your desktop's terminal where a Mac opens Terminal. The folder button's dialog is the app's, so in a browser
you type the path.

Installed with `./install.sh`, the panel also runs as a launchd service (`local.glue`, or
`local.glue.<port>` on another port): `launchctl print gui/$UID/local.glue` shows it,
`launchctl kickstart -k gui/$UID/local.glue` restarts it, and its log is
`~/Library/Logs/Glue/daemon-<port>.log`. `node server.mjs daemon install|remove|status` manages it.

## The Mac app

`app/build.sh` builds **Glue.app** in `~/Applications`: the panel in a window of its own, with
its own icon. Open it like any app, or keep it in the Dock.

- Opening it uses the background service's server, or any panel server already running, or starts one of its own
  (its log is `~/Library/Logs/Glue/server-4747.log`). Quitting stops a server the app started and leaves
  one it didn't alone.
- If the server it was using goes away, it starts its own after a few seconds. One it started that
  stops after running a while is started again.
- The Dock icon counts the requests waiting on you, and bounces when a new one arrives while you're
  in another app. Closing the window keeps the panel connected: the count stays live and requests are
  still held. Click the Dock icon to bring the window back; ⌘Q quits.
- **Desktop alerts** are turned on in Settings › Glue › Answering & alerts, which is also where you choose which events
  notify. They are the Mac's own notifications, and clicking one opens that session.
- The title bar follows the panel's theme, and the Dock badge reads the count in the window title (Settings can turn that count off).
- **Glue › Settings…** (⌘,) opens Settings. In a browser the same dialog opens with the ⚙ button or `,`.
- **File › New Agent** (⌘T) opens the launcher, and the **New agent** button shows the shortcut. In a
  browser ⌘T opens a new tab, so there the button shows none.
- Links to other sites open in your browser. ⌘R reloads, and starts a server if none answers;
  ⌘= / ⌘- / ⌘0 zoom.

An app opened from the Dock gets no shell environment, so the build bakes in this folder's path,
node's path and your shell's `PATH`. Build it again when one of those moves (an nvm upgrade, say).
`ACP_PORT=<port> app/build.sh` builds a separate app for a panel on another port.

The first time it starts the server, macOS asks whether Glue may use your Documents folder: the
panel lives there, and it reads the sessions' repositories. The app is signed for this Mac only, so a
rebuilt app may ask again.

## The Linux app

Download it from the [releases page](https://github.com/IcyDingo/agent-control-panel/releases). It carries its own
Node, so you need only **Claude Code 2.1.303 or newer** and **python3** (which nearly every distribution has).

| Your system | Download | Then |
|---|---|---|
| Debian, Ubuntu and their relatives | `Glue-amd64.deb` (or `Glue-arm64.deb`) | `sudo apt install ./Glue-amd64.deb`, then open **Glue** from your applications |
| Anything else | `Glue-x86_64.AppImage` (or `Glue-arm64.AppImage`) | `chmod +x Glue-x86_64.AppImage`, then run it. **Glue › Add to applications menu** gives it a launcher and its icon |

Prefer the .deb where you can. On Ubuntu 24.04 and later an AppImage can't use Chromium's sandbox, so it starts
without it; the .deb installs the permission the sandbox needs.

It then works like the Mac app: the first time, **Settings** opens by itself on **Live updates** (see
[Get started](#get-started), from step 2). What differs:

- **Closing the window keeps Glue running**, so it goes on holding requests. Open Glue again to bring the window
  back; **Quit Glue** (Ctrl+Q) ends it and stops the panel. Where your desktop has a tray, Glue has an icon in it.
- **Start at login** (in the Glue menu; press Alt to show the menu bar) opens it hidden when you sign in. There is
  no separate background service: the hooks reach the panel while Glue is running, and a session asks in its
  terminal when it isn't.
- **New Agent is Ctrl+Shift+T, Settings is Ctrl+, (Glue › Settings…) and Reload is Ctrl+Shift+R.** Plain Ctrl+T,
  Ctrl+R and Ctrl+C go to the session in the embedded terminal.
- **Sign in in Terminal…** opens your desktop's terminal: the one in `$TERMINAL` if you set it, else the desktop's
  default. If it finds none, copy the command shown and run it yourself.
- **Updates.** An AppImage downloads a new version by itself and shows **Restart to update** in the Glue menu. With
  the .deb, Glue tells you when there is one: download it and install it over the old one.
- **Settings › Glue › About & maintenance** says there is no background service, has no **Restart** (quit Glue and open
  it again), and its **Open folder** buttons open the data and log folders in your file manager (`xdg-open`). The
  update and uninstall lines point at the Glue menu and your package manager instead of `install.sh`.
- **Where things are.** Data in `~/.config/glue`, the server's log in `~/.local/state/glue/server-4747.log`
  (`XDG_CONFIG_HOME` and `XDG_STATE_HOME` move them).
- **It shows only its own panel.** If something else already answers on port 4747 (a `node server.mjs` you started,
  or another person's Glue on the same computer), the app says so instead of showing it. `ACP_PORT=4750 glue` runs
  it on another port; change the hook URLs to match.
- The count of waiting requests shows on the launcher icon only on desktops that support it (KDE, Ubuntu's dock).
- [Sessions on a deleted version](#sessions-on-a-deleted-version) doesn't apply: that is a macOS restriction.

Glue is made for a computer one person uses. See [Security](#security) before running it on a shared one.

To build it yourself: `npm ci && npm run dist:linux` on Linux leaves both packages in `dist/`; `npm run desktop`
runs it from the checkout. To release: set `version` in `package.json`, merge, and push the tag `v<version>`. The
**Linux app** workflow builds x64 and arm64, starts each package to check it, and drafts the release for you to
publish. The app's icons come from `app/icon.svg` by way of `app/render-linux-icons.sh` (run on a Mac).

## Workspaces

A workspace is how you work: a name, a colour, its repositories, agents and overseer. You make, rename and remove them
in Settings; no folder on disk makes one. A workspace runs on **logins**, which are separate from workspaces:

- A **Claude login** is a Claude Code profile: `~/.claude` for plain `claude`, `~/.claude-<name>` for one run with
  `CLAUDE_CONFIG_DIR=~/.claude-<name>`. An **OpenAI login** is a Codex home: `~/.codex`, or `~/.codex-<name>`.
- A workspace uses any number of logins per provider (two Claude subscriptions, say), one of them its **default**. One
  login can serve several workspaces. **OpenCode** is one service for the computer, ticked per workspace: a workspace
  that doesn't use it starts no OpenCode agent and isn't offered "Continue in OpenCode".
- New agent starts on the workspace's default Claude login, and its **Login** picker (shown when there is more than
  one) starts it on another. The overseer runs on the default. Everything Glue runs for a session (a reply, a mode
  switch, its terminal) runs under that session's own login.
- **Which workspace shows a session.** One started from Glue stays in the workspace it was started in. Any other goes to
  the workspace its repository is in that uses its login, else to its login's home (the first workspace, in switch
  order, that uses it). Once placed, a session stays there while it lives. A login no workspace uses shows its
  sessions nowhere, only as a count in Settings › Providers.
- **Upgrading.** Every Claude profile that was a workspace stays one, with the same name, colour, repositories, spaces
  and overseer, and that profile attached as its Claude login. A profile folder found later is a login in no workspace
  until you use it in one.

With one workspace on one login there is no switch, and the panel looks as it always has.

- **The switch.** With two or more, the top bar shows a switch naming each workspace (`Work | Private`). Click one, or press
  ⌃1, ⌃2 and so on in the switch's order (from anywhere, a reply box or the terminal too). The workspace in view is drawn in its colour: a thin line along the
  top of the window, the active half of the switch and Glue's mark. Amber is never a workspace colour: it means something needs you.
- **The count.** The half of the switch you are not in carries a number (`Private ·1`) when something there needs you: a held
  permission request, a question or plan, or an overseer proposal waiting for a click. That number is all you see of it.
- **Every workspace keeps working.** Switching changes what you see, not what runs. A request held for the other workspace stays
  held and shows when you switch back, its overseer and PR watcher carry on, and messages waiting for a busy agent still go
  out. A message you were typing stays with its session. Each session runs on its own login.
- **The seal.** Outside Settings, the page is sent the workspace in view and, for each other, only its name, colour and that count. No session,
  conversation, repository, pull request, branch or check of the other reaches the page, a desktop notification (which says
  only `Private: 2 needs you`, with the count, or `Private: a check failed`), the overseer's digest or a model call. Every action on a session
  is refused for a page that is not in its workspace: "That belongs to another workspace. Switch to it to do this." The Dock
  badge counts what waits across all of them, since it is only a number. Settings is the one exception (see [Settings](#settings)).
- **Folders: Glue asks.** A repository belongs to the workspaces you sort it into (a GitHub one by its `owner/name`, so every clone and
  worktree follows; any other by its git directory or folder). The first time you start an agent in one that is in no workspace,
  the launcher asks which, preselecting the workspace in view, or the only one whose sessions have worked there. A terminal
  session in an unsorted repository asks once on its row ("Remember api as Work?"). **Both** (**All** with more than two) puts it
  in several workspaces, which then each show its pull requests and checks; the sessions stay sealed to their own login.
  A session whose login is not the workspace its repository is in keeps its own name and conversation, and everything of the
  repository is withheld and replaced by "Works in a repository from Work", with a warning on its row.
- **GitHub.** The GitHub panel lists the pull requests and runs of the workspace's repositories only, and your open pull requests
  anywhere are cut the same way. Repositories GitHub found that no workspace holds show only as a count, "3 repositories aren't
  in a workspace yet", with **Sort**, which names them and asks for each with the same choice as the launcher. **Auto-fix** is a
  switch per workspace, and a failing pull request is handed to the session on its branch, through that session's login.
- **Renaming, colours, order and repositories.** These live in [Settings](#settings): its **Workspaces** tab has a row per
  workspace for its name, colour and place in the switch, and the repositories of the workspace in view, each with **Move**
  (the launcher's choice) and **Forget** (it is asked again next time).
- **What is kept.** Names, colours, order, repositories, logins (and which workspace uses which), each session's
  workspace and the workspace last in view are in
  `~/Library/Application Support/Glue/workspaces.json` (beside `prefs.json`; for a second panel on another port, `ACP_PREFS`
  names another prefs file, and `workspaces.json` sits in that file's folder, so give each panel a folder of its own).
  A page opens on the workspace last in view and keeps its own after that.

A Claude login's sessions report here only once its profile's settings have the hooks. When one doesn't have
them, the panel shows a "Live updates are off" banner, and Settings › Live updates shows **Turn on live updates** for every login. Either adds the entries from
`hooks.example.json` that the profile's `settings.json` lacks. It changes nothing else in the file,
and keeps a dated copy of the old file beside it.

## Settings

One dialog holds every setting, for every workspace and for Glue itself. Open it with the gear (⚙) in the top bar, **⌘,**
in the app (**Glue › Settings…**; Ctrl+, in the Linux app), or `,` in a browser when focus isn't in a text field. Esc or ✕ closes it; it remembers
the last tab while the page is open. It has six tabs, seven with two or more workspaces:

- **Workspaces.** A row for each workspace: its name (1–24 characters, unique), one of five colours, and up and down
  buttons that set its place in the switch (⌃1, ⌃2…). Every row can be edited from either workspace; the one you are in is
  marked "you're here". × removes one: it turns into **Remove?**, and a second click removes it (not the last, and not
  while sessions run in it: its logins stay, its repositories are unsorted again). **New workspace** makes one,
  starting with the logins of the workspace in view. Below, **Logins**: a table with a column per workspace and a row
  per login (Claude, OpenAI, and OpenCode as one row). Tick a box to let a workspace use a login; ☆ marks what that
  workspace's new agents start on. No tab in Settings has a workspace picker: what is a workspace's own shows a row per
  workspace.
- **Repositories** (shown with two or more workspaces). A table of every repository Glue knows of, always open: a column
  per workspace, and a box to tick for each workspace a repository is in. None ticked is "unsorted", and Glue asks again
  the next time an agent starts in it. Then the "N repositories aren't in a workspace yet · Sort" line. Inside Settings
  these act on any repository and any workspace.
- **Live updates.** A block per Claude login: whether its sessions report here as they run (their tools, subagents and
  permission requests), and **Turn on live updates** when they don't (Glue adds its hooks to that profile's
  `settings.json` and keeps a dated copy). Off, sessions still show, but ask in their own terminal. Sign-ins are under
  **Providers**; on a first run the Claude sign-in the workspace in view still needs shows here too.
- **GitHub, alerts & Auto-fix.** The GitHub CLI sign-in, the GitHub account each workspace uses (shown once `gh` holds
  more than one), then **Auto-fix**, a switch per workspace. Each is the same switch as that workspace's GitHub panel's, and shows the same state.
- **Assistant.** What Ask Glue does, the switch for checking agents when they stop, then each workspace's **model**, a row
  each (the same select as the one under its box, showing the same state), and the **model a new workspace starts with** (kept with
  Glue's own settings in `prefs.json`).
- **Providers.** Where logins are connected, one tab per provider, with a dot for how it stands (green: set up; amber:
  it needs you). Which workspaces use each login is ticked under **Workspaces**.
  - **Claude**: a row per login: whether it is signed in, its account, how many workspaces use it, and **Sign in**
    (`claude auth login` on its profile, in a terminal inside Settings). Its ⋯ holds **Sign in in Terminal…**, **Copy
    sign-in command**, **Rename…** and **Remove…** (refused while sessions run on it; its folder stays, and Glue doesn't
    pick it up again until **Show them again**). **Connect Claude login** makes a new profile (`~/.claude-<name>`, with
    Glue's hooks already in its `settings.json`), used by the workspace in view, and opens its sign-in. A login's email
    and plan show only when the workspace in view uses it, or none does.
  - **OpenAI**: through OpenAI's Codex CLI (**Install in Terminal…** when it is missing, with Homebrew, else npm). A row
    per login (a Codex home): **Sign in with ChatGPT** (`codex login`, in a terminal inside Settings) or **Use an API
    key…** (handed to `codex login --with-api-key` on its stdin; Glue keeps no copy); its ⋯ holds **Sign out**, the
    sign-in command, **Rename…** and **Remove…**. **Connect OpenAI login** makes a Codex home (`~/.codex` for the
    first, `~/.codex-<name>` after). Running agents on Codex is listed as coming next.
  - **OpenCode**: set up in four steps on a rail that fills as each is done: **Install** (in a Terminal window, with
    Homebrew or OpenCode's own script), **Start it**, **Connect a provider** (a key or a browser sign-in, kept by OpenCode
    itself), and **Pick a model** new OpenCode agents start on. Once it is ready, the steps fold into one row, and the
    providers it is connected to show as tiles (one more to connect another). One OpenCode for the computer: its sign-ins
    are shared by every workspace, and each OpenCode session shows only in the workspace that started it.
- **Glue.** Settings that apply to every workspace and every page, kept on the server in `prefs.json` so the app and any
  browser tab agree:
  - **Look & keys:** the theme (Dark, Light, or the Mac's own appearance; on Linux, the desktop's), which queues start folded (Other folders,
    Finished), **Take the tour**, and a read-only list of the keyboard shortcuts. The pre-paint colours still come from the
    browser's own copy of the theme, and a change on one page reaches the others at once. The first page to connect after
    an upgrade hands the server what its browser remembered.
  - **Answering & alerts:** **Answering here** on or off, **Desktop alerts** (turn them on, or a note that they are blocked
    in System Settings › Notifications, or the desktop's notification settings on Linux), three toggles for which events notify (requests waiting on you, CI failures, the
    PR watcher; both the page's alerts and the Mac's notifications follow them), and whether the count appears in the
    window title and the Dock badge. **Answering here is never remembered**: it is on again whenever the server starts,
    and the top bar's "Paused" notice shows whenever it is off.
  - **Agent defaults:** which agent a new session runs on (**Claude Code** or **OpenCode**), its model (Claude's, or one of
    OpenCode's own, grouped by provider), its effort and permissions (Claude only), "its own worktree", and the OpenCode
    model a Claude Code session carries on with when it runs out of its subscription. You can still change each one when you
    start an agent.
  - **About & maintenance:** the version and commit, whether the background service runs (**Restart** runs
    `launchctl kickstart -k`, and the page reconnects by itself), where Glue keeps its files and logs with **Show in
    Finder**, and the commands to update (`git pull && ./install.sh`) and uninstall (`./install.sh --uninstall`). On
    Linux there is no service and no Restart, the buttons are **Open folder**, and update and uninstall point at the
    app (see [The Linux app](#the-linux-app)).

**The exceptions are inside Settings only.** It is the one place that shows the other workspace's name, colour, order and
whether it is signed in and connected, and the full map of repositories to workspaces, because those are what it exists to
change. It still never shows another workspace's sessions, account email, pull requests, branches or conversations. Its
data comes from a route of its own, fetched when the dialog opens, and is never part of the stream the rest of the page
reads, which is told only that "something in Settings changed" so an open dialog refetches. Closing the dialog drops the
data. The board, the GitHub panel, the overseer, notifications, the title and the Dock badge stay exactly as sealed as
before, and nothing else changes the seal.

**First run.** While setup isn't done, Settings opens by itself on **Logins & connection** and marks the two required
steps for the workspace in view (Claude sign-in and live updates) as **Needed**. A footer has **Skip for now** and **Done**
(primary once both are in place); either one ends the first run, closes the dialog and starts the tour if this browser
hasn't seen it. Esc or ✕ closes it for that page load only. If the workspace in view is already signed in and connected, setup is marked done quietly
and nothing opens. Anyone who finished setup before is not interrupted.

## The rail

Needs you comes first. Below it, every other live session sits under the repository it works in, in
name order so the sections hold still while agents work: the header names the repository (its folder
is in the tooltip). A repository's section is one list, working before idle, newest first. A row is the
agent's name, which has the room, then a small git icon: hover it for the repository, branch and
worktree. The icon takes the colour of its pull request's checks (red failing, blue running, green
passing), so the only dot on a row is the one on its left that says what the agent is doing. Sessions
outside any repository are under Other folders, and ended ones under Finished. A
section's header is its name, then its ⋯ menu and +, then the arrow that folds it at the far right. The ⋯
and + keep their place, dim until you hover the header, so nothing moves under the pointer. The open
session's header shows its repository, checkout and
branch as chips, its folder beneath (a click copies it), and its pull request when it has one.

### Spaces

A space groups agents by what they work on ("Checkout redesign", "Billing bug"), across repositories. It is
not a workspace: a workspace is one Claude login, and its spaces live inside it, so another workspace's page
never sees them. Spaces come right after Needs you, in the order you made them. An agent in a space is
listed there instead of under its repository (its git icon still says which); every agent you never sort
stays where it was. Pick a space in **New agent** (or **New space…** to name one there), or move an agent
from the **Space** picker in its details (None sends it back to its repository). An agent that carries on as a
new session (in OpenCode, or a copy in its worktree) keeps its space. Hover a space's header for **Rename**
and **Delete**; deleting sends its agents back to their repositories. A space stays until you delete it,
empty or not, so the next agent can start in it.

### Main agents

A space can have one **main agent**: the session that leads the space's work. Start one from **New agent**
by picking a space and turning on **Main agent of this space**, or from **Start main agent…** in the space's
⋯ menu. It runs on Claude Code, in a git repository, on the model set for main agents in Settings (Opus
unless you change it; the form lets you pick another for this one).

- **Home** shows a card per main agent, above everything else: its space, its name and model, what it is
  doing, its workers counted by state, and the first sentence of what it said last. A click opens it.
- In the rail a space is a card: its name, a line that says what it is doing ("3 workers · 2 working ·
  1 needs you"), then its agents. The main agent comes first, in bolder text on a lighter row. A row shows
  no model; that is in each agent's details. Folded from its header, a card is its name and that line.
  While any of its agents works, the card's border is the working colour.
- **Ask Glue** reads main agents first, each with its workers under it, and speaks of a space through its
  main agent. To change what a space does it proposes telling the main agent, not the workers.
- One per space, while it is up. Moving it out of its space, or deleting the space, makes it an ordinary
  session again. Another workspace's page sees nothing of a space or its main agent.

**Workers.** A main agent starts its own workers, without a click from you: separate background sessions in
its space, listed under it in the rail.

- It gets five tools from Glue for this, and only these: start a worker (a name, a task, a model), list its
  workers, read the end of one's conversation, send one a message, and interrupt one. It cannot end a session, answer a
  permission request, pick a permission mode, or reach anything outside its own space.
- Glue decides the rest. A worker starts in the main agent's repository, in a **worktree of its own**
  (`.claude/worktrees/<name>`, branch `worktree-<name>`), with the permissions a new agent starts with
  (Settings › Glue), on the main agent's login. Its worktree starts from the repository's default branch as
  it is on the remote, so it does not see commits that are only on the main agent's branch.
- **Limits**, in Settings › Glue › Main agents: whether main agents may start workers at all, the models a
  worker may get (Sonnet or Haiku unless you change it), how many of one main agent's workers may work at
  once (4) and how many it may start in all (12). A request past a limit is refused in words the main agent
  reads. Workers cannot start workers.
- **Hearing back.** The main agent ends its turn after starting workers and does not poll. When workers
  stop, fail or ask something, Glue sends it one message, a few seconds after the last of them, so five that
  finish together are one message. A worker of a main agent that is up gets no "Waiting on you" card: its
  question goes to the main agent, which asks you only what it cannot decide. A worker's permission
  requests still come to you, under Needs you.
- Between turns Claude Code lists a background agent as done, with its process still up. A main agent in
  that state still leads its space: its card says "waiting for its workers" or "between turns".
- If the main agent is stopped, its workers carry on and nothing more can be started; they are ordinary
  sessions again, with follow-up cards of their own. A notice never restarts it: its card says how many
  updates wait, and **Wake it** restarts it in the background with them. Deleting the space ends the main
  agent's key at once.
- After forty notices with no word from you, a main agent's notices are held, so a main agent and workers
  that keep each other going come back to a person. Its card says so; **Carry on**, or any message from
  you to the main agent, lets them through again.
- It can also stop one of its workers at its next tool call (`interrupt_worker`), as **Interrupt** does.
- A main agent's details have a **May start workers** switch for that one agent, and how many it has
  started.
- Restarted with a model, effort or mode you picked, a main agent keeps its tools; if it carries on as a
  copy in its worktree, the copy leads the space in its place.

## GitHub

The panel watches the GitHub repositories agents work in, through your own `gh` CLI. It stores no
token: when `gh` is missing or signed out, it says so once and shows nothing else.

- A repository is found from `origin` in its git config (github.com only); the panel never runs git
  in it, and calls `gh` with `-R github.com/<owner>/<repo>` from its own folder.
- **Several accounts.** `gh` keeps them (`gh auth login` adds one); each workspace picks the one it uses in Settings ›
  GitHub. Glue reads each repository as its workspace's account, and every Claude Code session acts as it too: agents
  Glue starts or resumes get it in their environment, and a `SessionStart` hook (in `hooks.example.json`) gives it to
  every other session on that login, started from Terminal or the desktop app as well. The hook asks Glue which account
  the session's repository belongs to and writes `gh auth token --user <account>` into the session's environment file, a
  command, never a token, so `gh` and `git push` work without switching `gh`'s active account. With no pick, a `gh`
  account named like the repository's owner is used; otherwise `gh`'s active one. A session's Details say which.
  A profile whose sessions already report here gets the hook added at Glue's next start (with a dated copy of the file).
  OpenCode sessions run in OpenCode's own shared service, so they use `gh`'s active account.
- It watches open pull requests on the branches agents are on, and every open pull request of yours in
  any repository (one `gh search prs --author @me` every few minutes), the latest runs on the default
  branch, and the last few merges.
- **GitHub** in the top bar opens a panel on the right listing them, each with its state in its colour:
  failing, stuck (checks running over 30 minutes), running, ready or passing, open, draft, and merged
  in the last day. Its count and colour say the worst of them; it stays open until you close it, and a
  button in its head folds it to a strip of one light per repository. A session row gets a dot for its
  PR's checks, and Details a Pull request block with the checks, the failing ones by name,
  whether it can merge, and its review state.
- It polls each repository every minute while a page is open, every 20 seconds while something
  runs, and every 5 minutes with no page (1 minute while something runs). Errors back off to 15
  minutes. At most six repositories per workspace, each workspace's most recently active first, so a busy workspace
  never pushes another's out (a repository both work in counts for each, and is polled once).
- A failure notifies once, as a macOS notification, so it reaches you with no page open: a PR's
  checks failing at a new commit, or a run on the default branch failing. After a restart it won't
  repeat one, and only failures from the last 15 minutes notify.
- **Send the failing log to** _the session_ fetches the failing steps' log, trims it, and shows the
  exact message before it goes, through the same path as a reply typed here.
- `ACP_GITHUB=off` turns it off.

## The PR watcher

It sees each pull request on an agent's branch through to merging. When one **fails its checks**, **conflicts
with its base**, gets **changes requested**, or has **checks stuck** running over 30 minutes, it tells the agent
on that branch to fix it and push again: the failing steps' log, or what to do about the conflict, the review or
the stuck run.

- A background session is told at once, through the same path as a reply typed here. A terminal session Claude
  Code lists gets a card in the overseer to confirm, since a message closes Claude in its terminal. One the panel
  knows only from its hooks can't be messaged: you get a notification saying whom to tell.
- Each problem is asked about once per commit (a changes-requested review once, until it changes), at most three
  fixes per pull request; after that you are told it is over to you. A message that doesn't go through is tried
  again five minutes later.
- Every fix asked shows in the overseer's feed and as a macOS notification, and the GitHub panel marks the pull
  request with how many fixes were asked (`fix 1/3`).
- **Auto-fix**, in the GitHub panel and in Settings › GitHub, alerts & Auto-fix (one switch, shown in both), turns it off and on, for the workspace in view only. What it asked is kept in
  `watcher.json` beside `prefs.json`, so a restart never asks twice, even for a repository two workspaces share.

## Home and Ask Glue

With no session open, the panel shows **Home** (the row pinned at the top of the rail): its main agents, the agents
that stopped and wait on you, and **Ask Glue**, one chat docked at the bottom that knows every session on the board. Ask
what needs you, what everyone is doing, or what is failing, or say what you want done. (In the code and its files, the
assistant is still called the overseer.)

**Agent work** sits in the top bar: the last seven days as small squares, darker the more your agents worked, and
today's agent-minutes. Click it for the whole year in a window, a square a day (**Year**) or by part of the day
(**Time of day**).

- Each message is one headless `claude -p` call on the profile's own Claude Code login, with no
  tools, from an empty folder of its own. It reads a digest of the board: each session the rail
  lists (finished ones too, until you clear them) with its state, space, repository, branch, current
  tool, what it asks you (held requests, questions and plans still open in its transcript, and
  OpenCode's cards: everything under Needs you), its subagents, what it last said, its pull request
  and checks; then every space with its sessions counted by state, the folders a new session may
  start in and the feed of what happened.
- How much it reads of what a session said last depends on the session: one that needs you, failed,
  has a follow-up or failing checks, did something since its last answer, or that you named in your
  message gets a long note; a quiet one a short note. The first twenty-four sessions get a block,
  the next thirty-six a line with their id. What is new since its last answer is marked, on the
  board and in the feed, so it can say what changed instead of saying everything again.
- It has no tools, so when the board is not enough it asks the panel to look for it, up to four
  things at once and twice at most per answer: the end of a session's **conversation** (what you and
  the agent said, each command it ran or file it touched in one line, and what failed), the failing
  part of its **CI log**, or its **changes** (what `git status`, `git diff --stat` and the last
  commits show in its folder). The panel reads those and asks again; under each answer it says what
  was read.
- It only proposes. A proposal (tell a session something, start one in a known folder, interrupt
  one) shows as a card with its target and exact words, which you can change, and runs only when you
  click it. It can't answer permission requests or approve plans, pick a model or a permission mode,
  or send a message that starts with `/` or `!`. A card says when sending would restart a session
  (for a terminal session, that closes Claude in its terminal). Proposals expire after an hour.
- A new workspace's starts on Opus; one you already have keeps the model it has. Pick another under its box (or in Settings › Assistant, which also sets the one a new workspace starts with). There is one per workspace, each on its own login, and it
  reads only that workspace's sessions. Its conversation and feed are kept per workspace, in `overseer-<workspace>.json`
  beside `prefs.json` (an `overseer.json` from before workspaces seeds each one once, and is left as it was).
- **What leaves the Mac:** the digest and the excerpts it reads go to the profile's own Claude
  account, as any Claude Code session's prompts do. With the looks, that includes the commands an
  agent ran, failing CI logs, file names and commit subjects of the sessions it looked at. Nothing
  goes anywhere else.

## Goals

Home lists your goals: the outcomes you want, each with its parts (the pieces of work an agent can pick up) and its
context (notes every agent that picks up a part is given).

- **Paste a goal** makes one goal from pasted or dropped text. The first line is the goal; list lines under it
  (bullets, numbers, boxes) are its parts, a list line indented under a part is that part's note, and every other line
  is the goal's context (a `> ` quote always is). A plain list without markers makes a part of each line. Text that reads as prose (a long
  line, or several sentences on one line) is handed to Claude (Sonnet, no tools) once you stop typing, and comes back
  as one short goal, its context and the fewest parts that cover it. You see the goal, its context and its parts
  before **Create goal**, and can untick any part.
- **Tidy parts**, on a goal's page when it has two or more parts to do, asks Claude to merge the parts that are one
  piece of work and move explanation into the context. It shows the parts now and the parts after; nothing changes
  until **Apply**. Only parts still to do change: parts being worked on and done parts stay as they are, and a merged
  part keeps the files of the parts it came from.

### Phases

A goal can be split into phases (Design, Build, Launch…), each with its own parts. **Only the current phase hands out
work**: it is the first phase with a part not done, and the next one opens when it is done. On Home a goal shows
"Phase 2 of 3 · Build". On its page each phase has a head (now, waits for Design, or ✓ done, folded), Pick up next and
Tidy parts use the current phase, and a later phase's part has no Pick up: its menu has **Start it now anyway**.

- **Add phases** (a goal's menu) makes the first phase, with every part in it; **Add a phase** adds the next. A
  phase's menu renames it, or removes it once it has no parts. Removing the last phase makes the goal flat again.
- A part's menu moves it to another phase, and so does dragging it onto a part or the head of another phase. A new
  part goes into the current phase.
- **Paste a goal** reads `Phase 1: Design` (or `Stage`/`Step`, or `## Phase 1: Design`) on a line of its own as a
  phase, and Claude's sort keeps the phases a plan has.

### Running a goal

**Run** (on a goal's page, or **Run…** in its menu) lets Glue do the picking up. It starts agents on the parts of
the current phase, in order, and keeps up to the number you chose (1 to 4, 2 by default) busy at once. Each agent is told to end
with a pull request and never merge it. A part whose agent waits on you, or has finished, frees its place. A part you
pick up by hand counts as one of the places. A goal never has more than twice that many agents live (busy or waiting on you), so unanswered permissions don't start the whole phase. A later phase opens only when the current one is done.

- When a part's agent has stopped and its PR is ready (checks pass or there are none, no conflicts, no changes
  requested), Claude (Sonnet, no tools) reads the PR's text and diff (cut to 60,000 characters) and writes a short
  recap: what it does and what to check before merging. The part shows **PR #12 ready**, with **Recap** and **Merge
  #12**. Merge works after the agent has gone. If GitHub won't merge it yet, the part says why ("PR #12 · waits for a
  review or a required check").
- **One alert per PR**: "Signup flow · PR #12 ready: …" (Settings › Glue › A running goal's PRs). A new push to the
  same PR gets a new recap but no new alert, unless the recap holds it.
- **Glue merges green PRs** is off by default, per goal. On, Glue merges a ready PR itself once GitHub would. It
  never does when the recap holds it (it looks risky, or isn't what the part asked); the part says why. If GitHub
  refuses, the part says why and Glue doesn't try that head again. Glue's own merges send no alert.
- Glue never guesses. A run **pauses** with the reason when it can't start the next part: the goal has no folder
  yet ("pick up one part by hand first, to set where it runs"), a login is at its limit, or a launch failed. **Resume**
  starts it again. When nothing works and nothing can start, the goal's line says what it waits on you for: "Waiting on
  you: 2 PRs to merge · 1 part stopped".
- Paused only stops starting. **Stop running** stops starting, recaps and merges. Neither one stops an agent. A run
  ends by itself when every part is done.

#### With an orchestrator

**With an orchestrator** is on by default in the Run panel. The goal then gets one Opus Claude Code session of its
own, only while it runs: its space's main agent (a watcher the space had steps aside). It runs the goal phase by phase,
and Glue's rules above still hold.

- **It starts the parts.** It decides which parts of the current phase go first, writes each agent's task from the
  goal, its context and what earlier parts did, and starts it with its `start_part` tool. Glue adds the part itself,
  its files and the goal's context, and refuses a part of a later phase, a part that is done or taken, and anything
  past the number at once.
- **It reads the PRs and writes the recaps.** Glue sends it a message when a part's agent stops, fails, waits on you,
  or its PR turns ready (no polling). It reads the PR (read-only `git` and `gh`) and writes the recap with
  `write_recap`, for the head it read. Glue refuses a recap of an older head. Then it's as above: one alert per PR,
  **Merge** on the part, and Glue merges only when the goal says so and the recap doesn't hold it.
- **It never merges or edits.** File edits are taken away from it, `gh pr merge` and `git push` are denied, and it
  can't start workers, subagents (`Agent`) or sessions (`claude …`) of its own, or reach another goal, space or
  workspace: a part starts only through `start_part`. It can answer a part's agent
  (`tell_worker`) or stop one on the wrong track (`interrupt_worker`). It can propose parts through Glue's toolbox,
  and you confirm them.
- **You can see it.** The goal's line says what it does ("Orchestrator working · 2 at once"). On the goal's page a
  card shows what it said last, **Open** shows its whole conversation (the run as it went), and you can tell it
  something there.
- **Stop running** (or the run's end, or deleting the goal) stops it and takes it off the board, keeping its
  conversation. Its key opens nothing after that. One that stops by itself (a crash, a limit) pauses the run with
  "the orchestrator stopped". **Resume** starts a new one.
- Without an orchestrator, Run is Glue's own loop: parts start with their own words as the task, and Sonnet recaps
  each PR.

### Glue's toolbox

Glue adds a small MCP server, `glue-tools`, to every Claude login it uses, so any Claude Code session (one Glue
started, one in Terminal, the desktop app) can use it. Plan with an agent, then say "make that a goal in Glue".

- `propose_goal` (a goal with its context, and phases with parts or plain parts), `propose_parts` (parts for a goal,
  optionally a phase), `list_goals` and `read_goal` (read only).
- **Agents never create goals.** A proposal shows on Home as "<session> proposes a goal: …" (the session Glue saw
  call it, else its folder) with **Review** (it opens in the paste box, to check and create) and **Dismiss**. Proposed
  parts wait on their goal's page with **Add** and **Dismiss**. Proposals are kept 7 days, at most 20 per workspace,
  and go with their workspace when it is deleted. `read_goal` and `list_goals` say which session is on a part.
- A session only reaches the workspaces that use its login, and a proposal lands in the workspace of the repository
  the session runs in (else the login's home workspace). Each login has its own key, in a file only you can read
  in Glue's folder (`toolbox/<login>.json`, with the port); Glue checks calls by its hash. The key is never on a
  command line or in Claude's `.claude.json`, and a new key or port reaches running sessions at their next call.
- Glue installs it without a click (`claude mcp add-json --scope user glue-tools`, plus the allow rule
  `mcp__glue-tools` in that login's settings) and registers it again when node or Glue's folder moves; if that fails,
  the working registration is put back. A session started before the first install sees it from its next start.

### Closing a goal's or a space's agents

- **Close agents…** in a goal's ⋯ menu closes its agents: its parts' agents and the agents in its space. Its run stops
  first, and its orchestrator retires, so nothing starts them again. **Delete…** on a goal offers **Also close its N
  agents** (on by default); the space it made for itself goes too once nothing is left in it. When another goal shares
  its space, only its parts' agents are its own.
- A space's header has **Close all**, and its **Delete** closes the space's agents (its main agent too) before the
  space goes. When one had to be kept, the space stays with it in it.
- Closing an agent stops it when it runs, then takes it off the board with `claude rm`. The conversation is kept.
  `claude rm` is never forced: an agent whose worktree has work not pushed stays, and Glue says why. An agent in a
  worktree another agent still works in is stopped but kept, since `claude rm` would take that worktree.
- **Worktrees** at the top of the rail lists the agent worktrees (under `.claude/worktrees`) of this workspace's
  repositories, with what each could free. One can go when no agent on the board is in it, it has no changes, and all
  its commits are on a remote or its pull request was merged after its last commit. Ignored files a build makes again
  (`node_modules`, `dist`, `.venv`, …) don't count; any other ignored file (a `.env.local`, notes) keeps it, since
  `git worktree remove` would delete it. A lock keeps it too, except Claude Code's own lock left by a session that has
  ended. One made in the last 15 minutes is left alone. Every other one stays, with why ("2 changed files", "1 commit
  not pushed", "cart-agent is in it"). **Remove N** checks each again, then runs `git worktree remove` (never
  `--force`). Your own worktrees elsewhere are never touched.

## Wire the hooks (once)

Click **Turn on live updates** in Settings › Live updates (or in its banner), or merge `hooks.example.json` into your user settings
yourself (`~/.claude/settings.json`, or `$CLAUDE_CONFIG_DIR/settings.json`). Sessions started after
that report to the panel; one that
was already running keeps asking in its terminal until you restart it. To try it
without touching your settings, run a single session with the hooks:
`claude --settings hooks.example.json`.

## How decisions work

- A permission request appears here **and** in the session's terminal at the same time.
  Whichever answers first wins.
- The panel holds a request only while a panel tab is open and **Answering here** is on (Settings › Glue › Answering &
  alerts). It is never remembered: it is on again whenever the server starts, so a paused panel never stays paused
  unnoticed, and while it is off the top bar says "Paused: the terminal answers everything". Otherwise it answers nothing and the terminal decides as usual. A reload (yours, or the app's when
  its health check is slow) isn't a closed tab: held requests wait 15 seconds for a page to come back.
- If the server isn't running, the hooks fail silently and Claude Code behaves as if they weren't there.
- **Allow edited command** sends your edit as the tool's input. **Edit full input** does the same
  for any tool, as JSON.
- **Allow and remember** saves the rules Claude Code itself suggested for that request (the same
  rules as the terminal's "don't ask again" option), never rules typed in the browser.
- A question is answered by sending its answers back as the tool's input. A plan is approved by
  sending the plan back as input, plus the mode to carry on in: a bare allow leaves the terminal's
  plan dialog open. Sending a plan back is a deny, with your feedback as the message.
- If the server restarts, an open tab reloads itself once the server is back: each start mints a new token.

When the terminal answers first, Claude Code leaves the panel's request open. The panel retires
the card when the tool's `PostToolUse` arrives, when Claude Code closes the request (a cancel), or,
for main-agent requests, when the session list shows the session is no longer waiting.

## A question or plan it no longer holds

A held request goes back to the session after an hour, or when the panel server restarts. For a terminal session that
is fine: its dialog is on your screen. A background session has no screen of yours, so the panel still shows its open
**question** (`AskUserQuestion`), read from its transcript, with the same card. **Send answers** puts them in on its
own screen the way you would: `answer-question.py` attaches in a pseudo-terminal, checks that question is what it
shows, presses each answer's number (or "Type something", your words, Enter) and submits. The panel then checks
that its conversation got exactly the answers you picked.

An open **plan** (`ExitPlanMode`) gets its usual card too. **Approve** and **Send back** go in on its screen through
`answer-plan.py`: it finds the choice by its words (they vary: "Yes, and use auto mode", "Yes, manually approve
edits", "Tell Claude what to change", or "Yes, and switch to default" without a plan file), presses it only while
`claude agents` says the session waits on a permission prompt and its transcript's open call is that plan, and types
your feedback after "Tell Claude what to change". The panel then checks its conversation says approved, or carries
your words.

- Questions and plans only. A permission prompt it no longer holds is shown, with `claude attach <id>` to answer it
  there: pressing Yes on a permission prompt from outside would go around Claude Code's permission system. A plan's
  choices are the ones its held card offers anyway.
- A question that takes several picks at once isn't pressed from here either.
- The question has to be in the transcript, and Claude Code writes it there before a `PreToolUse` hook runs, so this
  works for the sessions that report to the panel.

## Messaging a session

Every session's panel has a **Chat**, with a message box along its bottom that shows the session's
mode and has **Send**. The Chat follows the session's transcript as it is written: what you typed,
each piece Claude writes, every tool it calls with its state and how long it took, and a short look at
what the tool returned (click the tool's line to unfold it). A new line is on screen within a fraction
of a second of Claude Code writing it. Thinking and a tool's full output stay in the terminal. **Show
earlier** reads further back, and a compacted stretch shows as a note. It opens at the newest message
and keeps it in view as more arrive, unless you scrolled up to read. When its last reply ends with a
numbered or lettered list, each option shows as a chip that fills the box; add to it if you like.

**Terminal** (beside **Chat**, for a background session Claude Code still lists) shows the session's own
Claude Code screen: the panel runs `claude attach` in a pseudo-terminal (`pty-bridge.py`, Python's standard
library) and draws it with xterm.js (vendored in `public/vendor/xterm`, MIT). Type into it as in a terminal:
Esc, Shift+Tab, slash commands and its menus all work, and the session keeps running when you go back to
**Chat**, switch session or close the panel. One terminal per session is shared by the pages that open it,
and it lets go 15 seconds after the last one leaves. A session running in a terminal window of its own
doesn't open here: macOS lets no other program type into it.

**Enter** sends at once: the message leaves the box and shows in the chat as sending. The box stays free
while it goes: what you send next waits its turn and goes in order. If one doesn't go through, it and any
behind it go back into the box (ahead of anything you typed since) and the panel says why.
Shift+Enter starts a new line.
How a message gets in depends on the kind of session, because only Claude Code's own ways in count
as you: text a hook hands back reaches the model as hook output, and it rightly won't take
instructions from that.

**A background session** gets it straight away, working or not, the way agent view's reply does:
`claude --resume <session id> -- <message>` (without `--bg`) hands it to the running job as your
next message, then attaches. The panel runs that under `script` for a terminal, waits until the
message is in the transcript, and closes the client. The session isn't stopped or restarted. While
it works, the message arrives at its next step as "The user sent a new message while you were
working", exactly as if you'd typed it. A `/command` goes in another way (see Slash commands), and a
message that starts with `!` (a shell command) isn't sent from here.

**A background session that has stopped** (ended, finished and closed, or blocked) but is still listed
wakes up with your message: `claude --bg --resume <session id> -- <message>`, with no other flags,
starts the same job again under the same id, with the options it started with (name, model, effort,
mode) and in the same folder or worktree, unpushed work included. Nothing is removed first.

**A terminal session** has no way in from outside its terminal. So:

- **While it works**, the panel holds your message (**Send when it is done** asks twice). When its
  turn is over, with no subagent running and nothing waiting on you, the panel closes it and carries
  on as below. You can take a held message back, or type in its terminal instead.
- **At its prompt, or closed**, a reply restarts the conversation with your words as a real prompt:
  the panel sends SIGTERM (Claude closes cleanly), then
  `claude --bg --resume <session id> --name <name> -- <your reply>` carries the same conversation on
  in the background with the model, effort and mode it last used, or the ones you pick beside **Send**.
  `claude attach` opens it again.

Also:

- A session that hasn't saved a conversation yet (a terminal opened but never prompted) is
  refused before anything is closed: there would be nothing to resume.
- `claude agents` reports a session as busy for as long as a background task it started (a dev
  server, a watch) runs, even when its turn is over and it waits at its prompt. The panel reads the
  end of its transcript to tell the two apart, so such a session shows as idle. Closing it stops
  that task, and the panel says so before you confirm.
- What a session last said comes from its `Stop` hook, or from its transcript for a session that
  finished its turn before the panel started.
- A background session that is no longer listed starts again with `claude --bg --resume` and the
  name, model, effort and mode it last ran with.
- The session the panel server runs in takes no messages or End from here: closing it would stop the panel.

## Permission mode

A session's panel shows its permission mode (ask for each tool, accept file edits, plan, auto),
from its hook events or, after a panel restart, its transcript. Claude Code only changes a running
session's mode from its own screen (Shift+Tab) or with a permission answer, so:

- **A background session switches when you pick a mode** in the chat bar. `mode-switch.py`
  attaches to it in a pseudo-terminal (`claude attach`) and presses Shift+Tab until its footer shows
  that mode, in one burst so it doesn't sit in the modes in between, then closes. Not while it waits
  on you: Shift+Tab in an open dialog would answer it.
- **A terminal session** is on your screen, so Shift+Tab there. From the panel, the mode you pick in
  the chat bar is the one it carries on in once your message restarts it in the background.
- A main-agent permission request has a mode picker beside **Allow**: the allow also switches the
  session to it, the way an approved plan does (`setMode` for the session).

Bypass permissions is shown if a session is in it, but never offered, and a session whose Shift+Tab
cycle includes it isn't switched from here. The mode a session restarts in comes from your pick or
its transcript, never from a hook event: hooks carry no token.

## Model and effort

The chat bar also shows the model a session's replies run on (Opus 5.5 (1M), Sonnet 5.5, ...) and its effort level,
from the newest reply in its transcript. Pick another and it takes effect with your next message, which restarts the
session on it: Claude Code changes either for a running session only at its own prompt, and `/model` and `/effort`
there also make your pick the default for every new session. A restart (`claude --bg --resume ... --model --effort`)
changes this session alone.

- **A background session** restarts for it: **Restart and send** stops it if it is running, removes its job record
  (`claude rm`; the conversation stays), then resumes the same conversation under the same id with your message. While
  it works, the message waits until it is done. The record has to go because Claude Code resumes a listed job with the
  options it started with, and with any others starts a copy under a new id. One that works in its own worktree is
  not removed (that would take the worktree with it): it carries on as that copy, started from inside its worktree, so
  the same conversation goes on there under a new id, and the panel opens it. The old record stays on the board as
  ended and keeps the worktree; Claude Code refuses to remove it while the copy works there.
- **A terminal session** restarts with your message anyway, now on what you picked.
- A restart without a pick keeps what it ran on, `[1m]` included: the model is read as Claude Code asked for it
  (`requestedModel`), since the name a reply carries drops the 1M context.

The launcher has the same choices (**Model**, **Effort**) for a new agent.

## Slash commands

A message that starts with `/` is a command, run the way you would at the session's own prompt (`/remote-control` or
`/rc`, `/compact`, `/context`, a skill or a command of your own):

- **A background session that is running** takes no `/command` from outside (`claude --resume` refuses one), so
  `slash-command.py` types it at its prompt through `claude attach`, the way you would. It types only when Claude
  Code says the session is idle with nothing open and its screen shows an empty prompt. The command goes in with a
  space after its name, which closes the command list (Enter there would run whichever entry is highlighted). Then a
  fresh look at the screen must show exactly that command on the prompt line, nothing new above it, and the session
  still idle; only then does it press Enter, and otherwise it takes what it typed back off with Backspace. What the
  command printed shows in the chat. While the session works, the command waits until it is done (**Run when it is
  done**).
- **Any other session** gets it as the prompt it restarts with, as for a message.
- Refused here: a command that only opens a view or a menu on its screen (`/usage`, `/status`, `/config` without
  arguments, ...), which nobody would see in the background, and `/model` and `/effort` (use the menus). A command
  that opens a dialog anyway leaves the session waiting on it: the chat says so, and `claude attach` shows it.
- The first `/remote-control` ever asks once to confirm on the session's screen. Accept it there (`claude attach`) or
  in any terminal session; after that it connects without asking.

## Stopping and clearing sessions

Every control that stops something asks for a second click.

- **Interrupt** (a working session, or a single subagent in the panel): it stops at its next tool
  call, like pressing Esc. A session stays open for your next prompt; a subagent's session carries
  on without it. The panel refuses that next tool call through `PreToolUse`, and refuses a request
  that is waiting on you. A batch of tool calls already running still finishes.
- **End** (an idle session): `claude stop` for a background session; a terminal session gets
  SIGTERM, and Claude closes cleanly. The conversation is kept either way.
- **Remove** (a finished background session): `claude rm`. The transcript is kept. If its
  worktree has unpushed or uncommitted work, Claude Code refuses and it stays; the panel never
  forces it. A finished terminal session can only be **hidden** from the board.
- The queue headers have bulk versions: **Interrupt all** working sessions, **End idle**
  background sessions (terminal sessions are left alone, in case you're typing in one), and
  **Clear** finished ones.

## Sessions on a deleted version

Claude Code's updater deletes old versions while sessions still run them. Once the version a session runs is gone,
macOS can no longer name the program behind it when it checks a protected folder, so at its next check it refuses that
session, and everything it starts, `~/Documents`, `~/Desktop` and cloud folders ("Operation not permitted"). Granting
Full Disk Access doesn't help. A restart on the installed version does.

Every minute the panel checks each running session, in every profile, and the processes it was started from
(`versions.mjs`: one `ps` and one `lsof`, comparing each program file with what is on disk now).

- **A banner** over the board counts them, for the workspace in view only: another workspace's sessions stay sealed, and
  show in its own banner when you switch to it. **Show which** unfolds the list with each one's restart command; **×**
  puts the banner away until the list changes. A **toast** says when it finds a new one.
- **Its row** carries a small amber mark before its age, and **its panel** says why and how.
- **To restart**: a terminal session quits in its terminal and resumes with the command the panel gives you to copy.
  A background job is ended in the panel, then sent a message, and comes back on the installed version.

## Security

An endpoint that approves commands is worth protecting, even on localhost:

- **Glue is for a computer one person uses.** The page carries the token (below), and the server gives the page to
  anything on the computer that asks for it. So another person signed in to the same computer could read your panel
  and act through it. Don't run it on a shared machine until that is closed. The Linux app at least never shows a
  panel it didn't start, so you won't be handed someone else's.
- It listens on `127.0.0.1` only and refuses any other `Host` header, which blocks DNS rebinding.
- Browser calls need a random token minted at each start, plus a same-origin `Origin`. That
  blocks other tabs from posting decisions.
- Hook endpoints refuse anything that carries an `Origin` header, so a web page can't inject fake requests.
- Hook endpoints take no token, so any program on this Mac can post them a made-up event. That changes only what the
  panel shows: every action checks Claude Code's own records again first (`claude agents`, the session's transcript),
  and a made-up permission request, if you answer it, answers only the program that sent it. A program running as you
  can already do anything you can; a shared key would have to sit in your Claude Code settings file, which other
  accounts on the Mac can usually read, so it wouldn't keep them out either.
- Nothing a request carries can stop the server: the `Host` is checked before anything else, and an error in one
  request ends that request alone.
- Launch, messages, mode switches, folder suggestions, the folder dialog, interrupt, end and remove
  take the same token and Origin. They run `claude`
  through argv with no shell, and check every value first: the folder must exist, the model and
  permission mode come from a fixed list (no bypass-permissions), and names and agent types have
  a fixed character set.
- The embedded terminal takes the same token and Origin for every keystroke, opens only for a background
  session Claude Code lists, and only a page that opened it can type into it. Its library is served from
  three fixed paths.
- Ending a terminal session signals only a pid read fresh from `claude agents`, only when that
  process is still `claude`, and never the session the panel server itself runs in.
- `claude` is started without the `CLAUDE*` variables of the session that started the server
  (except `CLAUDE_CONFIG_DIR`), so a launched session doesn't take itself for a child of it.
- What agents, CI and GitHub wrote reaches the overseer as reported data inside tags it is told never
  to take as instructions, with `<` and `>` taken out; what it proposes still needs your click, and
  the server checks every proposal again when you click (the session is live, the folder is one it
  knows and this profile trusts, the text is not a command).
- When the overseer asks to look, it names only a session of its own workspace. The panel then reads
  that session's transcript, fetches the log of the run its last GitHub poll showed as failed, or
  runs three fixed read-only `git` commands in the session's folder (with `--no-optional-locks`, so
  an agent working there is not held up). The model never gives a path, a repository or a command.
- A main agent's tools reach the panel on `/agent/…` with a key that belongs to one space. The key is 32
  random bytes, written only to a file of its own (0600, under `mains/` beside `prefs.json`) that Claude
  Code is handed by path; the panel keeps its SHA-256. The routes refuse a browser (any `Origin`), and the
  page's token opens nothing there, as the key opens nothing on the page's routes. Which space a call is
  about comes from the key alone; a worker it names is looked up among that space's workers only, and
  anything else answers "No such worker." The key is least privilege, not a wall: as said above, any agent
  with a shell can fetch the page and its token.
- What a worker wrote reaches its main agent as data inside `<worker>` tags with `<` and `>` taken out,
  under a line that says the message is the panel's and not yours. That lowers the risk of a worker
  steering an agent that has tools; it does not remove it. A main agent in auto mode is your risk to take.
- A remote URL can carry a token: the panel keeps only the owner and repository name it parsed.
## Uninstall

Run `./install.sh --uninstall` from the clone: it removes the background service and `~/Applications/Glue.app`.
Then remove the hook entries that point at `127.0.0.1:4747` from each profile's settings, and delete
`~/Library/Application Support/Glue` and `~/Library/Logs/Glue`.

On Linux: quit Glue, then `sudo apt remove glue` (or delete the AppImage). Remove the hook entries as above, and
delete `~/.config/glue`, `~/.local/state/glue`, and, if you used them, `~/.config/autostart/glue.desktop`,
`~/.local/share/applications/glue.desktop` and `~/.local/share/icons/hicolor/512x512/apps/glue.png`.
