# Setting up the fleet game on your PC (for Ian)

This guide sets up your Windows PC the same way as the project owner's, so you can work on the game with your own Claude.

When you're done you'll have:
- **VS Code** showing the game's files.
- **Claude** in a side panel of VS Code. You ask it for changes in plain words.
- **The game running in your browser** at http://localhost:5173. It updates as Claude changes it, and ShipArt is at http://localhost:5173/shipart.html.

Everything runs inside a sealed box on your PC called a *dev container* (made with Docker). Claude can only reach a few sites from in there (npm, GitHub and Claude's own servers), and it asks before running commands. Your own files and the rest of your PC stay out of its reach.

The first time takes about an hour, most of it waiting for downloads. After that, starting up takes a minute.

---

## Before you start

You need:
- A Windows 10 or 11 PC with about 20 GB free.
- **A GitHub account,** with the invite to the `SDC-jpg/fleet-game` repo accepted. Check your email or https://github.com/notifications.
- **A Claude Pro or Max subscription** on your own Claude account (claude.ai).

---

## Step 1: Install the programs

Install these three in this order. Restart the PC if an installer asks you to.

### 1a. Git
1. Go to https://git-scm.com/download/win and download **Git for Windows** (64-bit).
2. Run the installer and keep every default choice by clicking Next.

### 1b. Docker Desktop
1. Go to https://www.docker.com/products/docker-desktop/ and download **Docker Desktop for Windows**.
2. Run the installer and keep **"Use WSL 2"** ticked. If it says WSL needs installing or updating, let it do that, then restart.
3. Open **Docker Desktop**. Accept the terms. You can skip signing in ("Continue without signing in").
4. Wait until the bottom left corner shows **"Engine running"** (green).

Docker Desktop must be running whenever you work on the game. You can set it to start with Windows in its Settings → General.

### 1c. VS Code and the Dev Containers extension
1. Go to https://code.visualstudio.com/, download it and install it. On the installer's "Select additional tasks" page, tick **"Add 'Open with Code' action"** (optional but handy).
2. Open VS Code. Click the **Extensions** icon on the left (four little squares), or press `Ctrl+Shift+X`.
3. Search for **Dev Containers** (by Microsoft) and click **Install**.

---

## Step 2: Download the game (clone it)

1. Make a folder for your projects, for example `C:\Users\<you>\Projects`. Keep it out of OneDrive, because syncing slows things down and can mess up files.
2. In VS Code, press `Ctrl+Shift+P`. A box opens at the top: this is the **command box**. You'll use it a few times.
3. Type **Git: Clone** and press Enter.
4. Paste `https://github.com/SDC-jpg/fleet-game.git` and press Enter.
5. Pick the projects folder you made. If VS Code asks you to sign in to GitHub, do it.
6. When it asks **"Would you like to open the cloned repository?"**, click **Open**. If it asks whether you trust the authors, click **Yes, I trust the authors**.

---

## Step 3: Open it in the dev container

1. A message should pop up in the bottom right: **"Folder contains a Dev Container configuration file. Reopen folder to develop in a container."** Click **Reopen in Container**.
   - If you missed it, press `Ctrl+Shift+P` and run **Dev Containers: Reopen in Container**.
2. The first time, VS Code builds the container. This takes **5–15 minutes**. Click **"show log"** in the bottom right corner if you want to watch it.
3. It's ready when the files appear on the left and the bottom left corner shows **"Dev Container: Claude Code Sandbox"**.

From now on, when you open this folder in VS Code it either reopens in the container by itself or offers the button again. Always work inside the container: the bottom left corner should show "Dev Container".

---

## Step 4: First-time setup inside the container

Open the terminal (a text window for typing commands) with **Terminal → New Terminal** in the top menu, or `` Ctrl+` ``. Type each command below and press Enter.

### 4a. Install the game's building blocks
```
npm install
```
This takes a minute or two. Warnings are normal.

### 4b. Tell git who you are
Git stamps your name on every change you save. Use GitHub's private *noreply* address, so your personal email never ends up in the public repo:
1. On GitHub, click your picture (top right) → **Settings** → **Emails**.
2. Tick **"Keep my email addresses private"**.
3. Copy the address it shows, which looks like `12345678+yourname@users.noreply.github.com`.
4. In the terminal (put your own name and that address in the quotes):
```
git config user.name "Ian"
git config user.email "12345678+yourname@users.noreply.github.com"
```

### 4c. Sign in to GitHub inside the container
```
gh auth login
```
Answer the questions with the arrow keys and Enter:
- **Where do you use GitHub?** GitHub.com
- **Preferred protocol?** HTTPS
- **Authenticate Git with your GitHub credentials?** Yes
- **How would you like to authenticate?** Login with a web browser

It shows a code like `ABCD-1234`. Press Enter, and your browser opens a GitHub page. Paste the code and approve. The terminal then says "Logged in as …".

If the container is ever rebuilt, run `gh auth login` again.

### 4d. Sign in to Claude
1. On the left of VS Code, click the **Claude** icon (an orange spark). If you don't see it, look under "…" at the top of the left bar.
2. Click **Sign in** and pick your Claude account (Pro/Max). Your browser opens to confirm, then you come back to VS Code.

---

## Step 5: Say hello and start the game

1. In the Claude panel, type:
   > Hi, I'm Ian. Read CLAUDE.md and tell me in a few lines what this project is and how I should work on it.

   It should mention working on your own branches and sending pull requests. The project's notes (CLAUDE.md) already explain this to it.
2. Ask it:
   > Start the dev server.

   It asks permission to run `npm run dev`. Allow it. You can also run `npm run dev` yourself in the terminal.
3. In your normal Windows browser, open **http://localhost:5173**. The game is there. ShipArt is at **http://localhost:5173/shipart.html**.

**About permission prompts:** Claude asks before running commands or changing files. Read the short description and allow it when it matches what you asked for. If something looks unexpected, say no and ask Claude why it wanted to do that.

---

## How to work day to day

1. **Start Docker Desktop**, then open the project in VS Code. Check that the bottom left shows "Dev Container".
2. **Tell Claude what you want to do**, for example "I want to make the Missile skill's explosions bigger". Each time, it gets the latest version of the game first and makes a branch (your own copy of the game) for the task, named `ian/...`.
3. **Ask for changes and play-test** in the browser. Send notes as you go, as many rounds as you like.
4. **When you're happy,** say "open a pull request". Claude sends your branch to GitHub and writes up what changed. The project owner gets an email, tries it, and merges it.
5. **Start each new task by telling Claude**, so it begins again from the latest version.

Some rules to know:
- **Merging puts the game live** at https://sdc-jpg.github.io/fleet-game/, so only the project owner merges. Your Claude never pushes to the live version, and GitHub blocks it anyway.
- **Keep each task small and send it soon.** You both edit the same files (especially the ShipArt files `art.json`, `manifest.json` and `rescues.json`), and long-running branches clash.
- **"Remember this":** if you tell Claude to remember a decision, it writes it into the project notes, marked as yours.

---

## If something goes wrong

**"Docker is not running" or the container won't open**
Start Docker Desktop and wait for "Engine running", then try again.

**Docker says virtualization is disabled**
It has to be switched on in your PC's BIOS. Search the web for your PC or motherboard model plus "enable virtualization", or ask for help.

**The browser shows old code or nothing changes**
Ask Claude to "restart the dev server". Changes from Windows don't always reach the container on their own, which is why the game checks for changes regularly. A restart fixes the rare cases where that isn't enough.

**http://localhost:5173 doesn't load**
The dev server isn't running. Ask Claude to start it, or run `npm run dev` in the terminal. If another program is using that address, the terminal shows a different one (like 5174): use that.

**Claude says a website is blocked**
That's the container's firewall doing its job. Claude can only reach npm, GitHub and Claude's servers. If it really needs another site, check with the project owner.

**Git says "Please tell me who you are"**
Do step 4b again.

**Pushing fails with a sign-in error**
Run `gh auth login` again (step 4c).

**Your files changed in odd ways after you edited one by hand**
VS Code tidies the formatting of a file when you save it, but this project isn't formatted that way. If you edit files yourself, turn it off: `Ctrl+,` → search **format on save** → untick it. Edits Claude makes aren't affected.

**Don't change:** the files in `.devcontainer/` (they set up the container, and one contains a fix the owner made).
