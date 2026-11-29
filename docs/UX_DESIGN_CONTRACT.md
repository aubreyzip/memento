# UX design contract — "keepsake notebook" redesign

**Branch:** `ux/anti-ai-slop-redesign` (alternative to `fix/uiux`) · **Date:** 30 November 2026 · **Status:** experiment, not a decision. Nothing here changes a Confirmed decision in `DECISIONS.md`.

Written per the anti-ui-slop workflow: read the product and design system first, reuse its tokens and components, cover every state, and invent nothing to fill a layout.

## Who and what

- **Primary user:** one person keeping small, personal details about people, places, and projects, often one-handed and in a hurry.
- **Primary action:** capture a thought in seconds and sort it later (PRD §5.2 "Capture first"). The second most common action is finding something again inside one collection.
- **Constraints kept as they are:**
  - **Scope:** V1 scope and the phase plan. The Home dashboard sections (pinned, upcoming, pending) and Search stay Phase 4, so they are not faked.
  - **Colour:** only the five-colour palette (D-004), through semantic tokens. Coral is decorative only (O-042).
  - **Icons:** Ionicons only (O-046).
  - **Dependencies:** no new ones, and no new fonts.
  - **Platform:** Android only (O-054).
  - **Languages:** English and Turkish. Turkish strings run about 30% longer, and nothing uses `textTransform: uppercase`, because Android uppercases Turkish `i` incorrectly.

## Identity: a keepsake notebook, not a SaaS dashboard

- **Typography carries the hierarchy, not boxes.**
  - **Titles:** screen and detail titles use the platform serif (`fontFamily: 'serif'`, Noto Serif on Android). It gives an editorial, personal feel at no cost.
  - **Everything else:** the system sans.
  - **Scale:** one named type scale in `tokens.ts`.
- **Calm surfaces.**
  - **Background:** cream.
  - **Grouped content:** sits on one peach "sheet" per group, with hairline dividers, not a separate card for every row.
  - **Effects:** no shadows, gradients, or glassmorphism.
- **Collections get a face.**
  - **Icon tile:** each collection has a rounded tile in its decorative accent colour with its icon.
  - **Icon colour:** picked for contrast, burgundy or cream.
  - **Meaning:** the name, which is always text, carries the meaning, so the accent never does.
- **Nothing invented.**
  - **Data:** no greetings, streaks, fake metrics, or sample content.
  - **Counts:** every count and date shown is read from the database.

## Structure changes

| Area | Before | After |
|---|---|---|
| Quick Add | A small "+" in each tab header | An extended floating button ("+ Quick Add") above the tab bar on every primary area, in the thumb zone |
| Tabs | Native headers, underlined labels | Large in-content titles; the selected tab has a filled icon on an indicator pill and a bold label (two non-colour cues) |
| Home | Tagline and one Inbox button | Wordmark and tagline; an Inbox section with the newest unsorted entries; a shelf of collections; a first-run explanation when empty |
| Collections | Equal cards, two loud buttons | Inbox row on top, one grouped list with icon tiles and live entry counts, archived items behind a quiet toggle |
| Collection detail | Seven equal actions, flat list | Header with icon tile and counts; New entry as the one filled action; entries grouped as Pinned first, then by category; housekeeping (Archive, Delete) in a "Manage" list at the bottom |
| Entry detail | Seven equal pill buttons, "Label: value" lines | Breadcrumb and serif title; status as a segmented control; facts as icon rows; photos strip; links and tags; three frequent actions on top (Edit, Pin, Assign/Move); Move to Inbox, Archive, Delete in "Manage" |
| Inbox | Plain list | A short explanation; each row shows when it was captured and has its own Assign shortcut for quick sorting |
| Forms | Centred wrapping pills, Save at the end of a long scroll | Labelled sections; left-aligned choice chips (scrolling rows for long lists); Save in a footer that stays visible |
| Quick Capture | Long form | Autofocused title, destination and category as scrolling chips, Cancel and Save in the footer, an animated confirmation |
| Search | "Coming soon." | An honest placeholder that explains what search will cover and links to Collections and the Inbox |
| Settings | Three stacked groups | Grouped sections, segmented controls, a plain "Your data" statement (local, encrypted, no account, no cloud), and the app version |
| Startup | Plain text | Serif wordmark on the loading screen; recovery and error screens with an icon and a clear single action |

## States every screen covers

- **Loading:** nothing for 300 ms, then a spinner (no flash on fast loads).
- **Empty:** an icon, a sentence that says what goes here, and the action that fills it.
- **Not found:** a message and a way back.
- **Error:** an inline message with an icon and a live region; nothing is lost.
- **Disabled:** shown with reduced opacity and the accessibility state.
- **Archived:** a notice banner, and new-entry actions hidden.
- **Destructive actions:** confirmed as before.

## Motion

Motion is short and purposeful, and is skipped when the system "Remove animations" setting is on:

- Content fades and rises 8 dp on first appearance (220 ms).
- Sections expand and collapse with a layout animation.
- Pressed controls shrink to 98%.
- The capture confirmation scales in.

## Accessibility

These stay as they were:

- 48 dp touch targets (chips use hit slop).
- State is never shown by colour alone.
- Headers are marked as headers.
- Every icon-only control has a label.
- Each fact row is announced as one sentence ("Due date: Jan 31, 2099").
- Text scales with the system font size.
