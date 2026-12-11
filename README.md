# universal-job-search-agent
Job Search Agent for All the Things

# Job Search & Application Agent

A human-in-the-loop AI agent specification (`Job_AgentV3.md`) and candidate profile template (`Apply_Resume_slicerV1.md`) for searching active job openings, preparing tailored application answers, and assisting with form population across industries—without submitting final applications without explicit human confirmation.

## Repository Contents

* `Job_AgentV3.md` — Core agent specification supporting **SEARCH MODE**, **PREP MODE**, and **APPLY MODE**, interactive mode/parameter prompts, safety guardrails, and DOM/form-filling rules.
* `Apply_Resume_slicerV1.md` — Candidate profile and canonical resume template covering identity/contact details, work authorization and screening defaults, voluntary EEO self-identification, career identity/credentials, and full resume text.
* `Resume_CoverLetterGenerator.md` - Will take the URL from the job posting and tailor your resume for that job posting and to increase the ATS score.  Will also generate a cover letter, specific to the job posting.
* `README.md` — Repository overview and usage guide.

## Operating Modes (`Job_AgentV3.md`)

* **SEARCH MODE:** Prompts for target job titles/industries, work arrangement preference (remote, hybrid, on-site, or open), location/commute rules, compensation floor, and credentials/skills; searches prioritized boards (`remoterocketship.com`, `weworkremotely.com`) and expands to other relevant boards/direct career pages; returns a Markdown table of active listings with direct links.
* **PREP MODE:** Reviews a job posting URL or job description against `Apply_Resume_slicerV1.md` to summarize the role, evaluate alignment/gaps, and draft factual talking points and application answers.
* **APPLY MODE:** Works from a job posting URL or active form (or falls back to a copy/paste answer sheet when no browser tool is available), navigates multi-step/embedded ATS forms using verified profile/resume data, pauses at auth/CAPTCHA screens or missing required fields, and stops before clicking final `Submit Application`.

## How to Use

0. Use the `Resume_CoverLetterGenerator.md` script to generate a tailored resume to the job posting.
1. Fill in `Apply_Resume_slicerV1.md` with your personal details, screening defaults, and canonical resume text (keep sensitive/personal copies local if you prefer not to publish them publicly).
2. Load `Resume_CoverLetterGenerator.md`,`Job_AgentV3.md` and `Apply_Resume_slicerV1.md` into your AI prompt or agent environment.
3. Specify a mode (`SEARCH`, `PREP`, or `APPLY`) or let `Job_AgentV3.md` prompt you to choose how you want to run it.
