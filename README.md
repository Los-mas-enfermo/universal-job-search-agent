# Job Search & Application Agent

Helps you search for jobs, check your fit, tailor a resume and cover letter, answer application questions and track what you sent. It never submits an application. You make the final click.

There are four ways to use it:

| | What it needs | Where to start |
|---|---|---|
| Claude app (`claude/`) | A Claude account, and the Claude desktop app if you want your work saved | [App (Claude version)](#app-claude-version) |
| No-AI app (`no-ai/`) | A Windows PC or a Mac | [Versions that don't need Claude](#versions-that-dont-need-claude) |
| Any-model app (`any-llm/`) | A Windows PC or a Mac, and an AI model of your choice | [Versions that don't need Claude](#versions-that-dont-need-claude) |
| Agent files (the `.md` files) | Any AI chat or agent that can read files | [Using the agent files](#using-the-agent-files) |

## Repository Contents

* `Job_AgentV3.md` — Core agent specification supporting **SEARCH MODE**, **PREP MODE**, and **APPLY MODE**, interactive mode/parameter prompts, safety guardrails, and DOM/form-filling rules.
* `Apply_Resume_slicerV1.md` — Candidate profile and canonical resume template covering identity/contact details, work authorization and screening defaults, voluntary EEO self-identification, career identity/credentials, full resume text, search preferences, and a bank of approved answers.
* `Resume_CoverLetterGenerator.md` — Tailors your resume to one or more job postings, using only facts you supplied, and writes a cover letter for each.
* `ATS_Playbooks.md` — Closed-posting checks, general form rules, and site notes for 14 applicant tracking systems (Greenhouse, Lever, Ashby, Workday, iCIMS, SmartRecruiters, Workable, BambooHR, JazzHR, Paylocity, Breezy, Teamtailor, Recruitee, Personio).
* `Application_Tracker.csv` — Column template for your application log.
* `claude/index.html` — The job search app: one self-contained page covering search, fit check, tailored resume and letter, application answers, and tracking. See **App (Claude version)** below.
* `windows/` — What a Windows PC needs to start the no-AI and any-model apps. See **Versions that don't need Claude** below.
* `macos/` — The same for a Mac.
* `no-ai/` — The pages of the app with no AI at all, the same on Windows and Mac.
* `any-llm/` — The pages of the app with the AI model of your choice, on your computer or online.
* `shared/` — Code and file readers that both apps use. Keep all of these folders together.
* `tests/` — Checks for the no-AI and any-model apps. GitHub runs them on Windows and Mac machines, as set up in `.github/workflows/test.yml`.
* `CLAUDE.md` — Instructions for Claude when changing this project, including how to keep the live app and this repository in step.
* `NOTICE` — Credit and license for material adapted from AIHawk.
* `LICENSE` — MIT license for this project.
* `README.md` — Repository overview and usage guide.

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

If Safari shows the page without its colors, update macOS or use Chrome, Edge or Firefox.

For `any-llm`, choose your model under **AI model** first.

### What they do

| | `no-ai` | `any-llm` |
|---|---|---|
| Search | Reads job boards, ranks by matching words | Reads the same boards, then your model ranks them |
| Fit check | Shows the closest line in your resume for each requirement | Your model compares them |
| Resume | Moves your closest bullets first, changes no facts | Your model rewrites it for the job |
| Cover letter | A starter with a part for you to finish | Your model writes it |
| Form questions | Looked up in your profile and answer bank | Drafted by your model |

**Search** covers recent remote jobs on Remotive, Jobicy, We Work Remotely and Remote OK, and all jobs at any employers you list that use Greenhouse, Lever or Ashby. Local jobs come only from the employers you list. LinkedIn, Indeed and similar sites block apps, so the page gives you links that open your search there. Coverage is narrower than the Claude version's web search.

**Models for `any-llm`:** Ollama or LM Studio on your own computer; OpenAI, Anthropic, Google Gemini, OpenRouter or any OpenAI-compatible address with a key; or any chat website by copy and paste, with no key.

**Your data** is saved in the same `JobSearchAgent` folder in your user folder as the Claude version, so your profile and jobs appear in all of them. Use one at a time: `no-ai` and `any-llm` can't run together. Nothing is saved online, and:

* Job boards may receive your job titles.
* With an online model, the text for each request, such as your resume and the posting, goes to that provider. With a model on your computer it stays there. `no-ai` sends nothing to any model.
* A key for an online model is saved only on your computer: encrypted for your account on Windows, or in your keychain on a Mac.

### What has been tested

GitHub starts both apps on a Windows machine (in Edge) and an Intel Mac (in WebKit, the engine behind Safari) for every pull request and every change to `main`. It checks that they open, save your work, protect your files and saved key, and can read a web page.

Not tested yet:

* Macs with Apple chips.
* The Safari app itself, and the steps for allowing the start file the first time on a Mac.
* `any-llm` with a real AI model. The checks use a stand-in.
* A live job search inside the running app. The code that reads each job board was checked separately against live listings in December 2026.

## Credits

The ATS playbooks and several search and form-filling practices are adapted from [AIHawk / Jobs_Applier_AI_Agent](https://github.com/feder-cr/Jobs_Applier_AI_Agent) (MIT; see `NOTICE`). Unlike AIHawk, this agent does not submit applications, guess missing answers, click CAPTCHAs, create accounts, or read your email.

`shared/vendor/` contains unmodified copies of [docx](https://github.com/dolanmiu/docx) 8.5.0 (MIT), [mammoth](https://github.com/mwilliamson/mammoth.js) 1.8.0 (BSD-2-Clause) and [PDF.js](https://github.com/mozilla/pdf.js) 3.11.174 (Apache-2.0), each with its license.
