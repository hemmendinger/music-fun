# Notes for AI agents working on music-fun

## Working alongside other sessions

Several sessions may work on this project at the same time. These rules keep one session from overwriting another's work.

- **One writer per folder.** Do your work in your own copy of the project (a git worktree) on your own branch. If you are in the main project folder and see commits or changed files that are not yours, stop and tell the owner before changing anything.
- **Catch up with `dev` before you change anything.** The app cuts a new copy from the `dev` that is on GitHub, which can be behind the `dev` on this computer. Run `git merge --ff-only dev` first. If it refuses, tell the owner and wait.
- **Short branches from `dev`.** Start your branch from `dev` and give it one task. Commit as you go, in small commits that say what changed and why. When the task is done, the branch is done: start the next task on a new branch from the latest `dev`.
- **Run the tests before you say a task is done.** `python tools/run_tests.py` is safe to run while other sessions run it too.
- **Do not join your own branch into `dev`.** Say that it is ready. Branches are joined into `dev` in the main project folder, one at a time, with the tests run after each one.
- **`main` moves only on the owner's word.** It is brought up to `dev` after the owner has listened and approved. Never commit to `main`.
- **Push only when the owner says so.**
- **Take care with the files most changes touch:** `app/ui/page.js`, `app/app.css`, `app/session.js`, `app/session/clock.js`, `app/core/config.js`, `app/main.js` and `feature-requests.md`. Keep a change to any of them as small as the task allows, do not reorder or reformat what is already there, and name the file in your report so whoever joins the branches knows where to look.
- **The owner's own files** are `music-fun-thought_dump.md` and `docs/glossary.md`. Leave them as they are unless asked.
- **Song files change only in the main project folder.** A `*.local.js` file in your own copy is there for playing and testing. An edit to it is lost when the copy is removed.

## Getting a song's notes from a recording

Before working out any song's parts from a recording, read [docs/recording-to-parts.md](docs/recording-to-parts.md). It holds the method, what has been learned, and how sure each lesson is.

Keep it current as you work:

- When a lesson is learned, or the project's owner gives a verdict after listening, write it into that document and add a line to its list of changes.
- Mark every claim Measured, Approved or Corrected, as the document explains. Only the owner's ear can make something Approved or Corrected.
- This repository is public. The document must hold no song's actual notes and no paths from anyone's computer. Song files with real notes are named `*.local.js` and stay out of the repository.

## The glossary

[docs/glossary.md](docs/glossary.md) is the owner's own reference, written for a person to read. Leave it as it is unless asked to change it. In code and in other documents, keep using this project's words (part, layer, group), not the production terms it lists.
