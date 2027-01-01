# 073 Card locations — implementation notes

## Halted before T001

No `GEOCODING_API_KEY` was available: none in the run's environment and no `.env` file in the run's
worktree or the clone. The matching probe was not run, SC-002 is unmeasured, and no code was written.
T001 says to stop without a key, and nothing starts before it.

## To resume

1. Give the run a Geoapify key: `GEOCODING_API_KEY=…` in `~/.config/gobbit-spec-implement.env`
   (mode 600) on the implementing machine, which its Linux timer passes to the run. On macOS, or for a
   run by hand, set it in the environment or in the repo-root `.env` of the checkout used. A fresh
   worktree has no `.env`.
2. T002 needs real map links, of public places only, or it stops next: a named place, a dropped pin
   and a short link from Google Maps, Apple Maps, Waze and OpenStreetMap on Android and iPhone, and
   where each short link leads when opened from the staging server. Putting them in this file on
   `main` (for example under `specs/073-card-locations/`) lets an automatic run read them.
3. Delete the branch `073-card-locations-impl` so a machine picks the spec up again. A new claim starts
   from `main`, so anything to keep from this branch has to be on `main` first.

## Assumptions

- The unticked items in `checklists/review.md` are the reviewer's and do not block the build, as
  `READY.md` already discloses. They were left unticked.
