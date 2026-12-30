# Job Search & Application Agent

Helps you search for jobs, check your fit, tailor a resume and cover letter, answer application questions and track what you sent. It never submits an application. You make the final click.

There are four ways to use it:

| | What it needs | Where to start |
|---|---|---|
| Claude app (`claude/`) | A Claude account, and the Claude desktop app if you want your work saved | [App (Claude version)](#app-claude-version) |
| No-AI app (`no-ai/`) | A Windows PC or a Mac | [Versions that don't need Claude](#versions-that-dont-need-claude) |
| Any-model app (`any-llm/`) | A Windows PC or a Mac, and an AI model of your choice | [Versions that don't need Claude](#versions-that-dont-need-claude) |
| Agent files (the `.md` files) | Any AI chat or agent that can read files | [Using the agent files](#using-the-agent-files) |

## What's in here

### Folders

Each folder has a short README of its own that says more.

| Folder | What it's for |
|---|---|
| [`windows`](windows) | **Start here on a Windows PC.** Double-click a file in here to open the no-AI or any-model app. |
| [`macos`](macos) | **Start here on a Mac.** The same two apps, started the Mac way. |
| [`claude`](claude) | The app that runs inside Claude. |
| [`no-ai`](no-ai) | The app that works without any AI. You start it from `windows` or `macos`. |
| [`any-llm`](any-llm) | The app that uses an AI model you choose. You start it from `windows` or `macos`. |
| [`shared`](shared) | Parts that the no-AI and any-model apps both need. There's nothing to open here. |
| [`tests`](tests) | Automatic checks that those two apps still work. You can ignore this one. |

If you download the project, keep all the folders together. The no-AI and any-model apps won't start without the others.

### Files

| File | What it's for |
|---|---|
| [`Job_AgentV3.md`](Job_AgentV3.md) | The main instructions for an AI agent: how to search, prepare and fill in applications, and what it must never do. |
| [`Apply_Resume_slicerV1.md`](Apply_Resume_slicerV1.md) | A blank profile to fill in: contact details, work authorization, resume, what you're looking for and answers you've approved. |
| [`Resume_CoverLetterGenerator.md`](Resume_CoverLetterGenerator.md) | Instructions for tailoring your resume and writing a cover letter for each job, using only facts you supplied. |
| [`ATS_Playbooks.md`](ATS_Playbooks.md) | How to tell when a job has closed, and tips for the application forms on 14 hiring sites, such as Greenhouse, Lever and Workday. |
| [`Application_Tracker.csv`](Application_Tracker.csv) | A blank spreadsheet for keeping track of your applications. |
| [`CLAUDE.md`](CLAUDE.md) | Rules Claude follows when it changes this project. |
| [`NOTICE`](NOTICE) | Credit and license for the parts adapted from AIHawk. |
| [`LICENSE`](LICENSE) | The license for this project (MIT). |

## Operating Modes (`Job_AgentV3.md`)

* **SEARCH MODE:** Prompts for target job titles/industries, work arrangement preference (remote, hybrid, on-site, or open), location/commute rules, compensation floor, credentials/skills, and exclusions; searches prioritized boards (`remoterocketship.com`, `weworkremotely.com`) and expands to other relevant boards/direct career pages; drops closed and duplicate postings; and returns a Markdown table ranked by a 1–5 fit score, with gaps, open/unverified status, and direct links.
* **PREP MODE:** Reviews a job posting URL or job description against `Apply_Resume_slicerV1.md` to summarize the role, evaluate alignment/gaps, and draft factual talking points and application answers.
* **APPLY MODE:** Works from a job posting URL or active form (or falls back to a copy/paste answer sheet when no browser tool is available), navigates multi-step/embedded ATS forms using verified profile/resume data, pauses at auth/CAPTCHA screens or missing required fields, and stops before clicking final `Submit Application`. After you submit, it can check whether the page confirmed receipt and update your log.

## Using the agent files

The apps below don't need these steps.

1. Create a `private/` folder and copy `Apply_Resume_slicerV1.md` and `Application_Tracker.csv` into it. The folder is git-ignored, so your personal details stay out of this public repository.
2. Fill in `private/Apply_Resume_slicerV1.md` with your personal details, screening defaults, search preferences, and canonical resume text.
3. Load `Job_AgentV3.md`, `ATS_Playbooks.md`, `Resume_CoverLetterGenerator.md`, and your filled-in profile into your AI prompt or agent environment.
4. Run **SEARCH** to find roles, then **PREP** on the ones you like.
5. Use `Resume_CoverLetterGenerator.md` to tailor a resume and cover letter. Resolve any `[insert metric]` placeholders, then save the resume as PDF or DOCX and set its path in your profile.
6. Run **APPLY**, review the form, and click submit yourself.

You can name a mode (`SEARCH`, `PREP`, or `APPLY`) or let the agent prompt you to choose.

## App (Claude version)

`claude/index.html` is built to run as a [Claude](https://claude.ai) artifact, so it has to be published as one in your own Claude account first. It needs the artifact capabilities `desktop`, `downloads`, `sample` with `webSearch: true`, and `db` with `user` (only to move data saved online by earlier versions).

**Your data stays on your computer.** Open the artifact in the Claude desktop app and choose **Install as app**. The installed app saves your profile, search and jobs as files in a `JobSearchAgent` folder inside your user folder, and nowhere online. The first time, and after each update, it asks for full access so it can write that folder. The files are not encrypted, and there is no other copy unless you back up the folder.

In a browser or on a phone the app still works, but **nothing is saved**. Wherever it runs, searching, checking fit, writing, drafting answers and filling fields send the text they need to Claude.

Opened straight from this repository or hosted elsewhere (GitHub Pages, for example), the page loads, but **nothing is saved** and the search, fit check, writing, and download features are unavailable, because Claude provides them.

The file contains no personal data. Profiles and applications live in the `JobSearchAgent` folder on your computer. Keep any files you export from it in `private/`.

## Versions that don't need Claude

Both run on a Windows PC or a Mac, with nothing to install and no Claude account.

First, on GitHub, choose **Code**, then **Download ZIP**. Then follow the steps for your computer.

### On Windows

1. Right-click the ZIP and choose **Extract All**.
2. Open the `windows` folder and double-click `start-no-ai.cmd` or `start-any-llm.cmd`. Windows may warn about a downloaded file. The app opens in your browser.
3. Keep the small black window open while you use the app, and close it to stop.

### On a Mac

1. Double-click the ZIP if it hasn't unzipped by itself.
2. Open the `macos` folder and double-click `start-no-ai.command` or `start-any-llm.command`.
3. The first time, macOS will say it can't check the file. Close that message, open **System Settings**, then **Privacy & Security**, scroll down and choose **Open Anyway**. If macOS asks whether Terminal may use the folder, allow it.
4. The app opens in your browser. Keep the Terminal window open while you use it, and close it to stop.

### Before your first search

* In `any-llm`, choose your model under **AI model**.
* Add your country under **Profile**, so remote jobs limited to other countries are left out.
* Add your key skills to the search, so the best matches come first.

### Getting a newer version

Close the app's window, download the ZIP again and start the app from the new folder. Your profile and jobs are kept in a separate `JobSearchAgent` folder, so they carry over. You can delete the old project folder.

### If something looks wrong

If Safari shows the page without its colors, update macOS or use Chrome, Edge or Firefox.

If a search finds little, read the line under the number of openings. It says how many listings were read, why some were dropped, and which job boards didn't answer.

### What they do

| | `no-ai` | `any-llm` |
|---|---|---|
| Search | Reads job boards and employers' pages, ranks by matching words, shows up to 40 | Reads the same places, then your model ranks the closest and shows up to 25 |
| Fit check | Shows the closest line in your resume for each requirement | Your model compares them |
| Resume | Moves your closest bullets first, changes no facts | Your model rewrites it for the job |
| Cover letter | A starter with a part for you to finish | Your model writes it |
| Form questions | Looked up in your profile and answer bank | Drafted by your model |

**Search** takes about a minute and reads:

* **Remote job boards:** Remote Rocketship, Himalayas, Remotive, Jobicy, We Work Remotely, Working Nomads and Remote OK.
* **Employers' own job pages:** about 750 employers that use Greenhouse, Lever, Ashby or SmartRecruiters, plus any you add. The list is in [`shared/employers.js`](shared/employers.js). Local, hybrid and on-site jobs come only from these.

It also looks for other names for the same job, so "CISO" finds "Chief Information Security Officer". Close neighbors, such as "Head of Security", are marked "Related title" and ranked lower. In `any-llm`, your model also suggests titles to look for.

Some limits come from the sites themselves:

* Remote Rocketship gives apps only the first 10 matches of each search. Seeing the rest, and its direct links to employers' forms, takes a paid membership on its site.
* Himalayas shares one free allowance among everyone, so it is sometimes too busy to answer. The page tells you when that happens.
* Large SmartRecruiters employers list thousands of jobs, so only the newest 200 matches for each title are read.
* LinkedIn, Indeed, USAJOBS and employers on Workday or iCIMS can't be searched from the app. The page gives you links that open your search there.

**Models for `any-llm`:** Ollama or LM Studio on your own computer; OpenAI, Anthropic, Google Gemini, OpenRouter or any OpenAI-compatible address with a key; or any chat website by copy and paste, with no key.

**Your data** is saved in the same `JobSearchAgent` folder in your user folder as the Claude version, so your profile and jobs appear in all of them. Use one at a time: `no-ai` and `any-llm` can't run together. Nothing is saved online, and:

* Job boards may receive your job titles and your country.
* With an online model, the text for each request, such as your resume and the posting, goes to that provider. With a model on your computer it stays there. `no-ai` sends nothing to any model.
* A key for an online model is saved only on your computer: encrypted for your account on Windows, or in your keychain on a Mac.

### What has been tested

GitHub starts both apps on a Windows machine (in Edge) and an Intel Mac (in WebKit, the engine behind Safari) for every pull request and every change to `main`. It checks that they open, save your work, protect your files and saved key, can read a web page and can reach Remote Rocketship. It also checks which job titles count as the same job.

In December 2026, full searches were run against the live job boards in the `no-ai` app, using the Mac version's program on a Linux computer. The project's owner also reported the new search working on their own computer.

Not tested yet:

* Macs with Apple chips.
* The Safari app itself, and the steps for allowing the start file the first time on a Mac.
* `any-llm` with a real AI model. The checks use a stand-in.
* A full live search as part of the automatic checks. Job boards change, so one can stop answering without the checks noticing.

## Credits

The ATS playbooks and several search and form-filling practices are adapted from [AIHawk / Jobs_Applier_AI_Agent](https://github.com/feder-cr/Jobs_Applier_AI_Agent) (MIT; see `NOTICE`). Unlike AIHawk, this agent does not submit applications, guess missing answers, click CAPTCHAs, create accounts, or read your email.

`shared/vendor/` contains unmodified copies of [docx](https://github.com/dolanmiu/docx) 8.5.0 (MIT), [mammoth](https://github.com/mwilliamson/mammoth.js) 1.8.0 (BSD-2-Clause) and [PDF.js](https://github.com/mozilla/pdf.js) 3.11.174 (Apache-2.0), each with its license.
