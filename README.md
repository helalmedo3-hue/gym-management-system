# Gym Management System

> **What this is.** A working demo, built as a portfolio project. It runs on
> sample data only: invented members, plans and payments. It is not a commercial
> deployment, and it holds no real gym, member or payment records.


Members, plans, memberships, check-ins and payments. Node.js, Express and MongoDB, with a plain HTML/CSS/JS front end and no build step.

## Run it

```bash
npm install
cp .env.example .env      # point MONGODB_URI at a MongoDB you can reach
npm run seed              # sample data, only when the database is empty
npm start                 # http://localhost:3000
```

## The rules the system enforces

These are the point of the project. Each one is checked in the request and, where the database can hold the line itself, by an index:

| Rule | Where it lives | What a caller sees |
| --- | --- | --- |
| A member cannot hold two memberships whose dates overlap | the overlap query in `POST /api/members/:id/memberships` | `409 membership_overlap`, naming the clashing dates |
| Starting a membership records its payment in the same request | same endpoint, payment written immediately after | a membership is never created without its payment row; if the payment insert fails the membership is removed |
| A check-in needs a membership that covers today | `POST /api/checkins` | `409 no_active_membership` |
| One check-in per member per day | unique index on `checkins { memberId, day }` | `409 already_checked_in`, even if two requests arrive together |
| One member per phone number | unique index on `members { phone }` | `409 phone_exists` |

## API

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/stats` | dashboard numbers: active memberships, members, check-ins today, collected this month, expiring within 7 days |
| GET | `/api/members?q=` | members, searchable by name or phone, each with its active membership if it has one |
| POST | `/api/members` | add a member |
| GET | `/api/members/:id` | one member with memberships, payments and recent check-ins |
| POST | `/api/members/:id/memberships` | start a membership and record the payment |
| GET | `/api/plans` | plans with how many times each was sold |
| POST | `/api/plans` | add a plan |
| GET | `/api/checkins?limit=` | recent check-ins with member names |
| POST | `/api/checkins` | check a member in |

Errors are always `{ "error": { "code", "message", "fields" } }`. `fields` names the input that was wrong, one message per field, so a bad request comes back with a message rather than a stack trace.

| Code | Status | Meaning |
| --- | --- | --- |
| `validation_failed` | 400 | a field is missing or wrong; `fields` says which |
| `member_not_found` / `plan_not_found` | 404 | the id is valid but nothing has it |
| `not_found` | 404 | no such endpoint |
| `phone_exists` | 409 | that phone number is already on file |
| `membership_overlap` | 409 | those dates clash with a membership the member already holds |
| `no_active_membership` | 409 | no membership covers today, so the door stays shut |
| `already_checked_in` | 409 | this member already has a check-in today |

## Data model

```
plans        { name, durationDays, price, isActive }
members      { fullName, phone (unique), email, joinedOn, isActive }
memberships  { memberId, planId, startsOn, endsOn, pricePaid }
checkins     { memberId, membershipId, day (unique per member), at }
payments     { membershipId, memberId, amount, method, paidOn }
```

Dates on memberships are plain `YYYY-MM-DD` strings: a membership covers calendar days, not instants, so comparing strings is the honest comparison and no timezone can shift a boundary.

## Layout

| Path | What |
| --- | --- |
| `src/app.js` | the Express app: routes, rules, error handling |
| `src/validation.js` | input validation, one file so the 400s stay consistent |
| `src/db.js` | one cached MongoDB connection, plus the indexes |
| `src/seed.js` | sample data, skipped when the database already has plans |
| `public/` | the screens: `index.html`, `styles.css`, `app.js` |
| `api/index.js` | Vercel entry point wrapping the same app |

## Sample data

Invented members, phone numbers, plans and payments. No real gym, member or payment records.
