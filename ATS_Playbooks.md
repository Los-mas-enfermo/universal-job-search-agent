# ATS Playbooks

Site-specific notes for `Job_AgentV3.md`: how each applicant tracking system (ATS) builds its form, how to tell a posting is closed, which control sends the application, and what a real confirmation looks like.

**How to use this file**
1. Match the posting's host to a playbook below. A subdomain counts (`jobs.eu.lever.co` is Lever).
2. Read **General Form Rules**, then that ATS's playbook. For an ATS not listed, the general rules are enough to start.
3. The guardrails in `Job_AgentV3.md` always win over anything here. In particular: **never click a control listed as "Final control"**; stop there and hand over to the user.
4. Sites change. When the live page disagrees with a playbook, trust the page and mention the difference in the status report.

> Adapted from the site plugins and closed-posting checks of [AIHawk / Jobs_Applier_AI_Agent](https://github.com/feder-cr/Jobs_Applier_AI_Agent) (MIT, see `NOTICE`), as they stood in November 2026. Most notes come from one or a few real forms per site, so treat them as strong hints, not guarantees.

---

## Closed-Posting Checks

AIHawk measured that about **one listed posting in six had already closed**. Check before tailoring a resume or filling a form.

| ATS | Clear sign the posting is CLOSED |
|---|---|
| Greenhouse | Redirects to the board with `error=true` in the address, or `https://boards-api.greenhouse.io/v1/boards/<company>/jobs/<id>` answers 404. Use that API only for `boards.` and `job-boards.greenhouse.io`; it also answers 404 for *open* jobs on the EU boards. |
| Lever | The posting's address answers 404 ("Sorry, we couldn't find anything here") |
| Ashby | 404 with a page titled "Jobs" (the board's own page) |
| Workable | Redirects to `apply.workable.com/oops` |
| BambooHR | Redirects to the company's list at `/careers`, or `https://<company>.bamboohr.com/careers/<id>/detail` answers 404 |
| Paylocity | Redirects to `/Recruiting/Jobs/JobNotFound` |
| Workday | The page's own JSON answers 403 with error code `S22`: `https://<host>/wday/cxs/<tenant>/<site>/job/<path>`, where `<tenant>` is the first label of the host. Drop the locale (`en-US/`) and any trailing `/apply` from the path. |
| Any site | The page itself says the job is closed, filled, or no longer accepting applications |

* Mark a posting **Open** only when its own page (or API) shows the job.
* Everything else is **Unverified**, not closed: a timeout, a 429, a login wall, a CAPTCHA, or an empty script-rendered page. iCIMS blocks plain requests, so it is usually Unverified without a browser.
* Never search for a replacement link to a closed posting in the middle of filling a form. Report it closed.

The Greenhouse, BambooHR, and Workday JSON addresses above also return the job's details, which helps when the page itself comes back empty.

---

## General Form Rules

### Order of work
1. Dismiss the cookie banner first ("Decline all" / "Reject all" / necessary only). It often covers the form and swallows clicks.
2. **Upload the resume before typing anything.** Several sites fill, or wipe, fields when the file arrives.
3. Read the page again, correct whatever the parser filled wrongly, then fill the rest top to bottom.
4. Do anything that expires (a CAPTCHA the user must tick) last.

### Resume upload
* If the site offers both an "Autofill from resume" input and the real resume field, use the real field only.
* A hidden file input may refuse the file. Give it to the visible button or label that opens the chooser instead, often `[aria-labelledby="<label id>"] button`.
* Confirm the file name shows beside the field. A "Success!" after an upload is about the upload, not the application.

### Menus: identify the type first
| Type | How to recognize it | What works |
|---|---|---|
| Native `<select>` | A real `select` element | Select the option by value or label; do not click |
| Listbox | A `div`/`button` showing "--" or "Select One" | Click to open, read the options, click the match. `aria-controls` / `aria-owns` names the list. |
| Typeahead | An editable text input | Type, wait for rows, click the matching row |
| Radio/checkbox drawn as a menu | Real input is hidden, nothing opens | Click the visible element that holds it, e.g. `div[role="radio"]:has(input[value="true"])` |
| Tag field | One input that keeps several values | Type one value, press Enter, repeat; text not turned into a tag is not sent |

Always read the field back. A click reported as successful often leaves it empty. If a click lands on something else, use ArrowDown + Enter with the list open rather than repeating the click.

### Traps
* **Honeypots:** leave hidden fields empty, along with anything labelled "leave this field blank" or "for robots only".
* **Shared button names:** the same button can be "Next" on one page and the final submit on the last (Workday, Paylocity, iCIMS). Read its label and the step indicator every time.
* **Inner scrolling:** if PageDown moves nothing, the form scrolls inside its own container; use `scrollIntoView()` on the field.
* **Generated ids:** find custom questions by their label text, not by an id seen on another posting.
* **Phone numbers:** set the country code first, then the national number. If refused, try the full `+` format without spaces once.

### After the user submits
* **Confirmed:** the page or its address says the application was *received* (e.g. `/thanks`, `/confirmation`).
* **Refused:** a validation error or failure message is shown.
* **Unconfirmed:** anything else, including the form still on screen with no error. Sending can take up to 30 seconds, so read the page again. Never treat Unconfirmed as "not sent" and never suggest resubmitting without checking email or the candidate portal first.

---

## Playbooks

### Greenhouse
* **Hosts:** `greenhouse.io`
* **Form:** On the posting page, below the description. No need to click Apply. Employers also embed it in an iframe on their own site.
* **Fields:** `#first_name`, `#last_name`, `#email`, `#phone`. Custom questions are `#question_<number>`; find them by label. Required labels end with `*`.
* **Resume:** `[aria-labelledby='upload-label-resume'] button`; the hidden `#resume` input can refuse the file. Do not use "Autofill my application", Dropbox, or Google Drive. Leave `#cover_letter` empty unless required or the user supplied one.
* **Watch for:** Country, location, and EEO fields look like text but are comboboxes. Errors appear in `<field>-error` elements.
* **Final control:** "Submit application" (`button[type='submit']`)
* **Confirmed when:** The page moves to `/confirmation`. Wording varies by employer.

### Lever
* **Hosts:** `jobs.lever.co`, `jobs.eu.lever.co`
* **Form:** One page, at the posting's address plus `/apply`.
* **Fields:** By name: `name`, `email`, `phone`, `location`, `org` (current company). Custom questions are often `cards[...]`. Required fields show ✱.
* **Resume:** Upload first via "ATTACH RESUME/CV" (`#resume-upload-input`), then re-check what Lever filled in.
* **Watch for:** Location is a typeahead; pick a suggestion. An hCaptcha may appear at submit.
* **Final control:** "Submit application" (`#btn-submit`)
* **Confirmed when:** The address ends in `/thanks` ("Application submitted!"), or the browser lands on the employer's site with `LeverAppId=` in the address.

### Ashby
* **Hosts:** `jobs.ashbyhq.com`
* **Form:** The Application tab, at the posting's address plus `/application`.
* **Fields:** `#_systemfield_name`, `#_systemfield_email`, `#_systemfield_location` (typeahead). Everything else has a generated id; go by label.
* **Resume:** `#_systemfield_resume`. The first file input on the page is "Autofill from resume"; do not use it.
* **Watch for:** Yes/No questions are paired buttons; take each pair from its own question's container and confirm the selection. If the submit button stays disabled, look for an empty required field and report it.
* **Final control:** "Submit Application"
* **Confirmed when:** "Your application was successfully submitted."

### Workday
* **Hosts:** `myworkdayjobs.com`, `myworkdaysite.com`
* **Form:** At the posting's address plus `/apply`; choose "Apply Manually". Avoid "Autofill with Resume" and the Google/LinkedIn sign-ins.
* **Account:** Each employer needs a separate account. Pause for the user to sign in, create the account, or enter an emailed code. Never try passwords: Workday locks accounts after a few failures.
* **Fields:** Find controls by `data-automation-id`; the plain ids change. Steps: My Information, My Experience, Application Questions, Voluntary Disclosures, Self Identify (some employers), Review.
* **Resume:** The "Resume/CV" section of My Experience. Wait for the file name to show.
* **Watch for:** The page redraws without its address changing, so read it again after each action. Errors are listed at the top in red. `beecatcher` is a honeypot; leave it empty.
* **Final control:** On Review, the *same* bottom button used for "Save and Continue" (`bottom-navigation-next-button` or `pageFooterNextButton`), now labelled **"Submit"**. Stop on Review.
* **Confirmed when:** The address moves to `/jobTasks/completed/application`. Review may linger for some seconds first.

### iCIMS
* **Hosts:** `icims.com`
* **Form:** Several steps: Candidate Profile, then question pages. An account is required, so pause for the user at sign-in, account creation, and its privacy boxes. The passkey offer can be declined.
* **Resume:** Upload **first**, before typing anything (`#PortalProfileFields.Resume_File`, behind "My Computer"). The upload reloads the page and wipes typed fields.
* **Watch for:** Dropdowns are custom; the native select is hidden. Pages never finish loading network activity, so wait for the content instead.
* **Final control:** **Every step ends with a button labelled "Submit", and the last one sends the application with no review page.** Treat every iCIMS "Submit" as final: stop, show the user what is filled, and let them click it.
* **Confirmed when:** "You are currently submitted to this job", or similar wording.

### SmartRecruiters
* **Hosts:** `jobs.smartrecruiters.com`
* **Form:** Click "I'm interested" (`#st-apply`). Steps inside a shadow root: Personal information, then often Preliminary questions.
* **Resume:** The dropzone in the Resume section (`[data-test='resume-upload']`), not the "Apply with resume" one. The input may look empty afterward; confirm by the file name on screen.
* **Watch for:** The form scrolls inside its own container. Choose the phone's country code first, then type the national number without a leading 0. "Preliminary questions" may ask for a signed, dated statement of truth; that is for the user.
* **Final control:** Last step's footer button (`[data-test='footer-submit']`). "Next" on earlier steps is safe.
* **Confirmed when:** The page says the application was received; no fixed wording is known.

### Workable
* **Hosts:** `apply.workable.com`
* **Form:** At the posting's address plus `/apply`. Loads late; if it looks empty, read it again.
* **Fields:** `#firstname`, `#lastname`, `#email`, `#input_phone`, sometimes `#address`, `#city`, `#postcode`, `#country`. Custom questions are named `CA_...` or `QA_...`.
* **Resume:** The input under the "Resume" heading. If `#input_files_input_<id>` refuses the file, use `#description_input_<id>`. Skip "Autofill application" and "Import resume from".
* **Watch for:** Radios are drawn boxes: `div[role="radio"]:has(input[name="QA_..."][value="true"])`. A Cloudflare check may sit above the submit button and must be passed before submitting; ask the user to do it.
* **Final control:** "Submit application"
* **Confirmed when:** The page says the application was received. A button stuck on "Submitting…" is Unconfirmed; do not click it again.

### BambooHR
* **Hosts:** `bamboohr.com`
* **Form:** Click "Apply for This Job"; it opens on the same page. No sign-in.
* **Fields:** `#firstName`, `#lastName`, `#email`, `#phone`, `#desiredPay`, `#websiteUrl`, `#linkedinUrl`. Use labels for the rest. Country and state have a native select behind the styled button.
* **Watch for:** `#nickname_hpcsaf` is a honeypot; leave it empty. Dates follow the placeholder (`mm/dd/yyyy`). A reCAPTCHA may sit above the submit button and expires within a couple of minutes, so the user ticks it last.
* **Final control:** "Submit Application"
* **Confirmed when:** "Your application was submitted successfully."

### JazzHR
* **Hosts:** `applytojob.com`
* **Form:** Below the posting; click "Apply Now" only if it is hidden.
* **Fields:** `#resumator-firstname-value`, `-lastname-`, `-email-`, `-phone-`, `-address-`, `-city-`, `-state-`, `-postal-value`. Custom questions are native selects and text inputs starting `resumator-questionnaire`.
* **Resume:** `#resumator-resume-value`, not the "Attach resume" link beside it or "Paste resume".
* **Watch for:** A reCAPTCHA that expires within a couple of minutes; the user ticks it last.
* **Final control:** "Submit Application" (`#resumator-submit-resume`)
* **Confirmed when:** "Your application has been received."

### Paylocity
* **Hosts:** `recruiting.paylocity.com`
* **Form:** Follow "Apply" from the job page. 3–5 steps ("Step 1 of 5").
* **Fields:** Ids contain dots, so escape them: `#info\.firstName`. Set country before the address. Mobile number with no spaces. Start date `MM/DD/YYYY`; work history dates `MM/YYYY`.
* **Resume:** "Select Resume to Upload". Untick "Fill out application with my resume".
* **Watch for:** Often requires a full home address, work history, and references. Demographic questions are listboxes; choose the decline option unless the profile says otherwise.
* **Final control:** `#btn-submit` is used for **both** "Next Step" and the final submit. Check the step count and label; stop on the last step.
* **Confirmed when:** The page says the application was received; no fixed wording is known.

### Breezy
* **Hosts:** `breezy.hr`
* **Form:** At the posting's address plus `/apply`. Labels follow the browser's language, so go by field name: `cName`, `cEmail`, `cPhoneNumber`, `cAddress`, `cSummary`, `cCoverLetter`.
* **Resume:** The `a.resume` link near the top. It may fill `cSummary`; check it.
* **Watch for:** EEO ids do not match their labels; choose by label. Leave `smsConsent` unticked unless the profile says otherwise. Skip the Indeed and LinkedIn links.
* **Final control:** The form's last button. Several buttons may match a generic selector; identify it by its text.
* **Confirmed when:** The address ends in `/apply/submitted`.

### Teamtailor
* **Hosts:** `teamtailor.com`
* **Form:** One page, at the posting's address plus `/applications/new`. Labels follow the employer's language, so go by field name.
* **Resume:** `#candidate_resume_remote_url` ("Upload resume"). Skip "Apply with LinkedIn".
* **Watch for:** Yes/No inputs are hidden, so click the label. Skills are tags; press Enter after each. The phone number is only checked on submit.
* **Final control:** "Submit application" (`input[name=commit]`)
* **Confirmed when:** The address contains `/thanks/`.

### Recruitee
* **Hosts:** `recruitee.com`
* **Form:** The Application tab, at the posting's address plus `/c/new`. Often in Dutch or German.
* **Fields:** Ids change on each load, so select by name: `candidate.name`, `candidate.email`, `candidate.phone`.
* **Resume:** `input[name="candidate.cv"]`. Leave the photo and cover letter empty unless required or supplied.
* **Final control:** "Send" / "Versturen" / "Senden" (`[data-testid="submit-application-form-button"]`)
* **Confirmed when:** The address ends in `/applied`.

### Personio
* **Hosts:** `jobs.personio.de`, `jobs.personio.com`
* **Form:** At the posting's address plus `/apply`. No sign-in.
* **Fields:** By name: `first_name`, `last_name`, `email`, `phone`, `birthday`, `available_from`, `salary_expectations`. Dates and salary follow each placeholder's format.
* **Resume:** `[aria-labelledby="doc-label-cv"] button`; the hidden input refuses the file.
* **Watch for:** The submit button stays disabled until required fields are filled. A Cloudflare check may sit above it; that is for the user.
* **Final control:** "Submit application" / "Bewerbung senden" (`form button[type="submit"]`)
* **Confirmed when:** The page says the application was received; no fixed wording is known.
