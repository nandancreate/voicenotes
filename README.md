# VoiceNotes

A web app for college students who want notes without writing them. Speak, get a clean, organised note, revise from it.

## Live App
- **Web (Vercel):** https://note-voice-pi.vercel.app
- **API (Render):** https://voicenotes-api.onrender.com/api/health

## Screenshots

### Home & Study Streak (Desktop)
![Home Desktop](docs/screenshots/home-desktop.png)

### Note Editor (Desktop)
![Note Editor Desktop](docs/screenshots/note-editor-desktop.png)

### Sign In (Desktop)
![Sign In Desktop](docs/screenshots/login-desktop.png)

### Mobile Views (Home & Exams)
| Home (Mobile) | Exams (Mobile) |
|---|---|
| ![Home Mobile](docs/screenshots/home-mobile.png) | ![Exams Mobile](docs/screenshots/exams-mobile.png) |

## Where we are (26 December 2026, from the agent's reports)
| Item | Status |
|---|---|
| Tasks 1-5, 7-12, 15 | Code written. 44 tests pass on an in-memory database; typecheck, lint and build pass. |
| Real database | Sign-up and login reported working. Note create, edit and delete still need proof. |
| AI clean up and quiz | Not working until `AI_API_KEY` and `AI_MODEL` are set. |
| Dictation on a real phone | Not verified. |
| Git | No repository yet. Run `git init` and commit, without `.env`. |
| Speech model experiment | Parakeet (English only) test not run yet. Browser dictation stays until results are in. |
| Tasks 6, 13, 14 | Classroom test, deploy and pilot not started. |

## Rules for the coding agent
1. Start each session by reading this file and `git status`. Do not redo finished work.
2. Do one task at a time, in order. Stop after each and wait for approval.
3. A task is done only when its checks pass. Paste real test output. Say "not done" when it is not.
4. TypeScript strict mode, no `any`. Validate requests with the shared Zod schemas.
5. Never print or commit secrets. Never overwrite this file with experiment notes. Keep `test-audio/` out of Git. Keep `.env` in `.gitignore` and `.env.example` up to date.
6. Check current docs for library and browser behaviour.
7. Commit after each approved task.
8. Save credits: read only the files you need and keep reports short.

## Stack
| Part | Choice |
|---|---|
| Web | Next.js (App Router), React, TypeScript, CSS Modules |
| API | Node.js, Express, TypeScript |
| Database | MongoDB Atlas with Mongoose |
| Auth | Email and password, bcrypt, JWT in an httpOnly cookie |
| Speech | Browser Web Speech API |
| AI (clean up, quiz) | A language model called from the server only |
| 3D | three.js with @react-three/fiber, record button only |
| Tests | Vitest, Supertest, Playwright |

Layout: `apps/web`, `apps/api`, `packages/shared`, `design/`. Next.js rewrites `/api/*` to Express, so the browser sees one origin.

## Environment (root `.env`)
```
MONGODB_URI=
JWT_SECRET=
API_URL=http://localhost:4000
AI_API_KEY=
AI_MODEL=
LOGIN_IP_LIMIT=60
LOGIN_EMAIL_LIMIT=5
AUTH_RATE_LIMIT=30
```
Development and production use different databases, users, passwords and keys.

## Data
- **User**: `email` (unique, lowercase), `passwordHash`
- **Subject**: `userId`, `name`, `color` (coral, blue, lime); name unique per user, ignoring case
- **Note**: `userId`, `subjectId` (optional), `title`, `body`, optional unique `shareToken`, timestamps
- **Exam**: `userId`, `subjectId`, `date`
- **Activity**: `userId`, `day` in the student's time zone, unique together

## API
| Method | Path |
|---|---|
| POST | /api/auth/register, /login, /logout |
| GET, DELETE | /api/auth/me (DELETE removes the account and all its data) |
| GET, POST | /api/subjects |
| GET, POST | /api/notes (`?q=&subject=&from=&to=`) |
| GET, PATCH, DELETE | /api/notes/:id |
| POST | /api/notes/:id/cleanup, /quiz |
| POST, DELETE | /api/notes/:id/share |
| GET | /api/shared/:token (public, read only) |
| GET, POST | /api/exams |
| DELETE | /api/exams/:id |
| GET | /api/streak |
| POST | /api/activity |

Every private query filters by the logged-in user. Another user's data returns 404. Check the request origin on writes. Escape search text. The login failure limit is keyed on email + IP.

## Design
The approved screens in `design/` and in the app are the source of truth.
- Flat and bold: no gradients, shadows, glows or sidebar.
- Ink `#14171F`, white `#FFFFFF`, record red `#E5391F`. Subjects: coral `#FFD3C7`, blue `#CFE4FF`, lime `#D5F25C`.
- Bricolage Grotesque for headings, Instrument Sans for the interface, Source Serif 4 for notes.
- Works from 360px up. Buttons at least 44px. Visible keyboard focus.
- On phones, the record bar stays at the bottom and today comes first.

## Plan

### Phase 1: real notes
**Task 2 (finish): auth.** Register, log out and log in against the real database.
Done when it works and all auth tests pass.

**Task 3: subjects and notes API.** Create, list, search, read, update, delete.
Done when tests show user B cannot list, read, change or delete user A's data.

**Task 4: connect the screens.** Replace sample data. Add new note, title and subject editing, search, subject filter and delete with confirmation. Autosave with "Saving", "Saved", "Not saved". Loading and error states.
Done when notes survive a reload and a failed save loses no text.

### Phase 2: voice
**Task 5: dictation.** A `useDictation` hook.
- Show interim text, append final text, restart after silence, stop on errors with a fix.
- Languages: en-IN, en-US, hi-IN, kn-IN. "new line" and "new point" format the note.
- English only: remove standalone "um", "umm", "uh", "hmm", "huh" and accidental doubled words. Keep "like", "so" and "had had". Leave typed text alone.
- Unsupported browser: typing still works and a message explains why.
Done when unit tests pass and it works on a laptop and an Android phone over HTTPS or localhost.

**Task 6: classroom test (human).** Record 3 real lectures. Note wrong words, missed speech, what happens when the screen locks, and battery use.
Decide: continue, or first move to a paid speech-to-text service. Do not build further until decided.

**Task 7: AI clean up.** Server returns headings and bullets, removes fillers, false starts and off-topic talk, applies self-corrections and adds punctuation.
It must not add facts, must keep technical terms, numbers and language, and must keep anything it is unsure about. Show a preview with "Replace note" and "Keep original". Limit note length and requests per user.
Done when messy sample transcripts lose no facts and nothing is overwritten without confirmation.

### Phase 3: study features
**Task 8: week view and streak.** Home shows real notes by day. A day counts when a note is added or reviewed; one missed day a week is forgiven.
Done when time zone and forgiven-day tests pass.

**Task 9: exams.** Pick an existing subject or create one. In-app countdown and note count ("No notes yet" for none).
Done when counts match the subject's notes.

**Task 10: share.** Private by default. Create link, copy, stop sharing.
Done when a stopped link returns 404 and the public page shows only that note.

**Task 11: quiz.** Questions and answers from the note only, with loading, retry and too-short-note states.
Done when answers can be traced to the note.

### Phase 4: ship
**Task 12: hardening.** Account deletion, a plain privacy page (say that browser speech recognition and the AI provider may process audio or text), request size limits, security headers, correct proxy setting for rate limits, error logging without note text. Playwright test: register, record (mocked speech), clean up, reload.
Done when all tests, lint, typecheck and a dependency audit have been run and reported.

**Task 13: deploy.** Web and API on hosting that gives HTTPS, production Atlas database with restricted network access, secrets in hosting settings, database backups, an AI spending limit.
Done when the full flow works on the live URL from a phone.

**Task 14: pilot.** 5 to 10 students for one week. Track notes per student, whether they return, and where dictation fails. Fix the top three problems.

**Task 15 (optional): 3D record button.** Lazy-loaded, moves with the voice, keeps a real button, respects reduced motion, flat fallback.

## Not in v1
Stored audio, offline mode, password reset by email, push notifications, board photos, timetable tagging, "Ask your notes", collaborative editing, native apps.

## Before calling it finished
- [ ] A new student can record a first note without help
- [ ] No note is lost on refresh or bad Wi-Fi
- [ ] One student can never see another's notes
- [ ] Tested on a real phone in a real classroom
- [ ] Production secrets were never shared in chat or with the agent
