# 18 · Patient dashboard redesign

Status: Implemented (frontend) · 2026-12-22 · Owner: product + engineering

A rebuild of the **look, layout and interaction** of the signed-in patient app (`frontend/apps/patient-web`, everything under `/dashboard`). Data, routes, API calls, React Query hooks, permissions, i18n and tests are unchanged: every behaviour of [12 · Patient dashboard](12-patient-dashboard.md) stays unless this document says otherwise. Where this document and 12 differ on look or surfaces, this one wins.

## 1. Direction

- **Calm, premium, personal.** A patient sees where they are, whose information is on screen, what is happening with their care and what to do next.
- **Less boxy** (product owner, 2026-12-22): pages read as open sections on the page colour, not as a grid of bordered cards. Each page has **one raised object** (the ticket pass or the next-visit card) and **at most one soft side panel**. Lists are open rows with soft hover, grouped under small overline headings. Choices are soft tiles and pills. This replaces the earlier "card = surface + 1 px border" rule of 12 §4.
- Motion is short (150–300 ms), opacity and transform only, and off under `prefers-reduced-motion` and data saver.

## 2. Rules kept

1. No invented data: no estimate is "No estimate yet"; mock data stays in `packages/api-client/src/mocks`.
2. No prices in discovery, booking or appointments; insurance says accepted or not accepted only.
3. No optimistic updates for cancel, reschedule, offer answers, "I'm here" or booking: buttons show a pending state; badges, toasts and navigation follow the server's yes.
4. Every string is an i18n key in rw, en and fr (`no-literal-jsx-text` also covers alt, aria-label, title, placeholder, label, hint, description).
5. No raw hex colours in `.tsx`; colours come from tokens.
6. No CDNs, third-party scripts or fonts, no `dangerouslySetInnerHTML`, no tokens in storage; the PWA never caches `/api/`.
7. WCAG 2.2 AA: 44 px targets (a control drawn smaller, such as a segment, chip or small button, carries an invisible 44 × 44 px touch layer, `dash-target`), visible focus, real buttons and links, labelled icon buttons; queue changes are `aria-live="polite"`, "it's your turn" is assertive; vitest-axe checks stay green.
8. No new runtime dependencies.
9. Times in Africa/Kigali through the existing date helpers.
10. Addresses unchanged; legacy addresses still redirect.
11. With more than one profile, every appointment and ticket says whose it is.
12. Emergency 912 is always one tap away: danger colour, phone icon, `tel:912`.
13. Backend, API contracts, `staff-web`, Flutter `mobile/` and the public site's look are untouched.

## 3. Tokens

In `packages/ui/src/styles/tokens.css`, scoped to `data-surface="app"` (the base `:root` and the public site are unchanged):

- Light and dark palettes, the type scale, radii and motion timings, with contrast assertions for every text and control pair in `tokens.test.ts`.
- `--ml-shadow-soft` (side panels, tiles, unpressed chips) and `--ml-shadow-hero` (the page's one raised object); Tailwind `shadow-soft` and `shadow-hero` in `apps/patient-web/src/styles.css`. In dark mode they become a faint ring.
- Dashboard-only CSS in `styles.css`: weight cap at 600, focus ring, press and lift, the 44 px touch layer, row hover, first-load stagger, number roll, shimmer, the ticket pass (notch masks, perforation, `dash-pass-row`, `dash-pass-raised`), sticky month headings, sheet and menu motion, view transitions, reduced-motion and data-saver fallbacks.

## 4. Components

`apps/patient-web/src/features/dashboard/ui/` (exported from `ui/index.ts`), plus `AdaptiveSheet` in `@medilink/ui`.

| Component | Use |
|---|---|
| `Action` | Button with `variant`, `size`, `pending` (keeps width and colour, ignores presses), `icon`, `block` |
| `HeroCard` (`flush`) | The page's one raised card: 28 px radius, `shadow-hero`, no border |
| `ListSection` (`open` / `panel`), `Panel` | Open section with a heading and an optional quiet link; the single soft side panel, parts split by hairlines |
| `Rows` (`open`), `Row`, `RowsSkeleton` | Responsive row grid with fixed columns: date or icon · text · trailing · chevron; open rows bleed to align with the heading |
| `Segmented`, `FilterChips` | List views with a sliding pill and arrow keys; person and filter chips |
| `DateBlock` S/M/L, `StatusBadge`, `StatusPill`, `RelativeTimeChip`, `LiveIndicator`, `PersonAvatar`, `ProfileChip` | Small facts |
| `TicketPass` (`layout="row"`, `raised`, `metrics`) | A queue ticket as a boarding pass; brand solid when called |
| `WeekStrip`, `TimeChips` (`detail`), `HoldBar` | Choosing a time: a week of days, free times by morning / afternoon / evening, how long the time is held |
| `KeyValue`, `Timeline`, `EmptyState` (`compact`), `ErrorState`, `OfflineBanner`, `NumberRoll`, `CopyButton` | Content and states |
| `AdaptiveSheet` (`@medilink/ui`) | Bottom sheet with a drag handle on phones; a centred dialog or a 520 px side sheet from 768 px; `initialFocus` for the safe choice |

**Review page:** `/dashboard/dev/states` shows every component in every state against the mocks. It is registered only when `VITE_USE_MOCKS` is true, so production builds do not contain it.

## 5. Pages

| Page | Look and interaction |
|---|---|
| Shell | 256 px sidebar in Care / Health / Account groups that folds to a 72 px rail (remembered); a 64 px top bar, transparent until the page scrolls, with search (Ctrl K / ⌘K), profile switcher, bell and account menu. Phones: a 56 px top bar with a `tel:912` link, a 64 px tab bar, More as a bottom sheet. Emergency · 912 sits at the foot of the sidebar |
| Overview | Date and greeting, pill quick actions (Book a visit first), a slim email notice; the hero is today's ticket as a raised pass, or the next visit (offer band, date, time, relative chip, code, directions only for verified places, calendar, menu), or an empty hero. Open sections: upcoming, family strip, recent visits, current medicines. One side panel ≥ 1280 px: needs your attention, push opt-in, at a glance, recent activity, emergency |
| Appointments | Segmented Upcoming / Past / Cancelled, person chips with more than one profile, month headings that stick, open rows (date, time · facility · doctor, whose, status, menu), 20 at a time with "Show more"; side panel with "Planned by your clinic" and the calendar subscription |
| Appointment detail | One grid: on phones offer → when → booking code → details; ≥ 1024 px a sticky side panel holds the code (copy), directions (verified places only), calendar and the change actions. Open sections: appointment, facility, timeline, what to bring. Phones keep reschedule and cancel in a sticky bar above the tab bar |
| Offer | A soft amber section: "Answer by …", what really changed (old time → new time, or old doctor → new doctor when the time is the same), keep / choose another time / cancel |
| Reschedule | Side sheet (bottom sheet on phones): week strip, grouped time chips; a tapped chip spins while the server holds it, a time taken under the finger (409) is struck through. Review: old time struck above the new one, hold bar, confirm on the server's yes; closing releases the hold |
| Cancel | A sheet with the booking (when, where, whose), the consequence or the late-cancellation warning, "Keep appointment" focused, a pending danger button |
| My queue | Today's tickets as raised passes with whose, updated time, arrival status and "View live queue"; a side panel with how the queue works and where earlier visits are |
| Live tracker | The pass with a large readout: progress dots and people ahead (polite), the facility's estimate or why there is none, leave-home time; live / offline indicator; travel time and "I'm here" as open sections; the visit's steps and "Cancel my place" in the side panel; the called takeover keeps sound and vibration |
| Booking | Open steps: a thin bar per step (names from 640 px, "Step N of 5" always), a large step heading that takes focus, soft choice tiles, the week strip and time chips (the doctor on a chip when several share the day), "Join today's queue" first with `?today=1`, the hold bar, an open review, insurance accepted or not; booked: the code on one raised card with copy |
| Notifications | Bell: a 380 px menu, an icon per kind of event, unread bold with a dot, mark all, view all. Inbox: one open list under sticky day headings, status pills (New, priority, withdrawn), the About chip for family members, All / Unread |

Out-of-scope pages (records, medications, documents, bills, family, settings, help) take the calmer look through the shared kit exports, without a dedicated pass.

## 6. Screenshots

`node frontend/scripts/dashboard-shots.mjs <set> [--pages …] [--widths …] [--themes …] [--lang rw]` against the mock app writes `frontend/shots/dashboard/<set>/`. `before/` is main at the start; `after/` is this redesign at 360 / 390 / 768 / 1280 / 1440 px in light and dark, with Kinyarwanda at 360 px for overflow. Pages include the sheets (`reschedule`, `reschedule-review`, `cancel`), the open bell (`bell`) and the review page (`review`).

## 7. Decisions where the brief and the tests disagreed (tests win)

- Page and button words kept as tested: "My appointments", "View live queue", "We're holding this time for 4:32", "Needs your attention", "Your visit is booked", the status words.
- The segmented control stays a group of pressed buttons (`aria-pressed`), not tabs.
- "At a glance" stays a list of links; the tracker keeps the progress dots as an image with a label and marks the current step with `aria-current="step"`.
- "Choose another time" on an offer keeps an element labelled "Day" (the week strip's label), or the no-times sentence.
- The overview keeps the Recent visits and Current medicines regions with their "View all" links, and the "Planned by your clinic" and "Calendar subscription" regions stay where tests find them.
- Cancelling after the change deadline stays possible as a late cancellation, as the backend allows.
- Latest measurements left the overview; quick actions are pills instead of 88 px tiles (less-boxy direction).
