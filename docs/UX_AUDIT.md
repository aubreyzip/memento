# UX audit — Memento (Phase 2–3 screens)

**Date:** 29 November 2026  
**Scope:** the screens that exist on `main` at `612c32c` (Phases 1–3). The Home dashboard and Search remain Phase 4 work (ROADMAP §2). The product owner decided this on 29 Nov 2026 (DECISIONS O-060).  
**Method:** source-level audit of every route and feature screen, plus the product owner's own use of the release build on a physical phone (PHASE_0_REPORT §7.2). No emulator or device screenshots were taken for this audit; each finding cites the code it is based on.

## 1. Screens and their purpose

| Screen | Route | Primary user goal | Today |
|---|---|---|---|
| Home | `/` | See what needs attention; start capturing | Tagline and one "Inbox (n)" button ([home-screen.tsx](../src/features/home/home-screen.tsx)) |
| Collections | `/collections` | Open a collection; create one | Two equal buttons, the Inbox row, the list, "Show archived" |
| Search | `/search` | Find something | "Coming soon." (Phase 4) |
| Settings | `/settings` | Change appearance, language, currency | Three radio groups |
| Quick Capture | `/capture` (modal) | Write a thought down before deciding where it goes | Title, description, destination chips, category chips, Save/Cancel, then a separate confirmation state |
| Inbox | `/inbox` | Sort unsorted entries | List, "Show archived entries" |
| Collection detail | `/collection/[id]` | See and add entries for one person, place, project… | Header, three equal action buttons (Edit, Archive, Delete), then "New entry", list |
| Entry detail | `/entry/[id]` | Read an entry; change status; act on it | Header, status chips, "Label: value" lines, photos, links, tags, six equal action buttons at the end |
| Entry form | `/entry/new`, `/entry/[id]/edit` | Create or edit an entry | Every field of the template shown at once; Save at the very end |
| Assign / Move | `/entry/[id]/assign` | Put an Inbox entry into a collection and category | Two chip groups and Save |
| Collection form | `/collection/new`, `/collection/[id]/edit` | Create or edit a collection | Name, type, description, 29-icon grid, color, Save |
| Types & categories | `/catalog` and its forms | Manage the catalog (infrequent) | Two lists with reorder arrows |
| Photo viewer | `/photo/[id]` | View a photo | Full-screen photo and delete |
| Startup, recovery, error | outside the router | Security flows | **Out of scope; not changed** |

## 2. Usability issues

Severity: **H** (blocks or slows a core task, or reported by the owner), **M** (friction or inconsistency), **L** (polish).

| # | Sev | Issue | Evidence |
|---|---|---|---|
| U1 | H | Home is nearly empty (reported by the owner). A first-time user gets no explanation and no first step. A returning user has no shortcut to their collections. | `home-screen.tsx`: only the tagline and the Inbox button |
| U2 | H | Every action looks the same. Edit, Archive and Delete are outlined pills of equal weight to "New entry". The entry screen ends with six equal buttons, with Delete among them. No screen has a clear primary action. | `collection-detail-screen.tsx:135-160`, `entry-detail-screen.tsx:195-224`, `button.tsx` (two variants only) |
| U3 | H | Loading shows a blank screen. A failed load leaves it blank forever: `useCatalogData` has no error path and no retry. | `catalog-services.tsx:75-93`; each screen returns an empty `View` while `data` is undefined |
| U4 | H | Quick Capture costs extra taps. The title is not focused on open. After Save, a separate confirmation state needs another tap ("Done"). When collections exist, every collection is listed as a chip before you can save. | `capture-screen.tsx:85-101, 118-134` |
| U5 | H | The Quick Add button is 40 × 40 dp in the top bar: below the 48 dp target and out of thumb reach. It is a "+" text glyph, not an icon. | `quick-add-button.tsx:30-37` |
| U6 | H | Leaving a form discards typed input silently: back is not guarded on any form. | `entry-form-screen.tsx`, `collection-form-screen.tsx`, `capture-screen.tsx` |
| U7 | M | The entry form shows every field at once (for an Event: title, description, category, status, date, repeat, times, location, links, tags). Save is only at the bottom, under the keyboard while typing. | `entry-form-screen.tsx:143-183`, `template-fields.tsx` |
| U8 | M | State changes give no feedback. Pin, archive, restore and status changes re-render silently; archiving has no undo. | `entry-detail-screen.tsx:63-67, 213-222`, `collection-detail-screen.tsx:58-62` |
| U9 | M | Completing a task takes four taps and a scroll. The status can only be changed on the entry screen. | `entry-detail-screen.tsx:134-141`; rows only show a "To do" badge |
| U10 | M | "Types & categories" (rarely used) is as prominent as "New collection". The Inbox row's subtitle reads "Entries: 3". | `collections-screen.tsx:43-63` |
| U11 | M | Search is a dead end in the main navigation: "Coming soon." with no way forward. | `app/(tabs)/search.tsx` |
| U12 | M | There is no type scale or radius scale. Font sizes 12–24 and radii 8/12/24 are chosen per file. Hierarchy comes from bold text alone. | Every feature `StyleSheet` |
| U13 | M | Chip groups are centred, so a long category list reads as a scattered cloud under a left-aligned label. | `option-group.tsx:57-61` |
| U14 | M | Entry details read as a list of "Label: value" sentences, with no visual structure for dates, price or location. | `entry-display.ts:28-66`, `entry-detail-screen.tsx:142-152` |
| U15 | M | The collection form shows a 29-icon grid and a color picker every time, although both are optional. | `collection-form-screen.tsx:116-121` |
| U16 | L | The selected tab label is bold **and underlined**. The filled icon (O-046) and bold weight already give a non-color cue, so the underline only adds noise. | `app/(tabs)/_layout.tsx:86-89` |
| U17 | L | Pressed state is a 60–70 % opacity dim, with no Android ripple (the platform convention). | `button.tsx:42`, `list-row.tsx:38` |
| U18 | L | "Show archived" toggles are full outlined buttons, as prominent as the main actions. | Collections, collection detail, Inbox |

## 3. Key journeys: current cost

Counted as taps, including the tap that focuses a text field. Typing is not counted. Starting point: Home, app already open, with one collection holding a few entries.

| # | Journey | Today | Path today |
|---|---|---|---|
| J1 | Capture a thought to the Inbox | **4** | + → focus Title → Save → Done |
| J2 | Add an entry to an existing collection | **6** | Collections tab → collection → New entry → focus Title → category → Save |
| J3 | Create a collection and its first entry | **9** | Collections tab → New collection → focus Name → type → Save → New entry → focus Title → category → Save |
| J4 | Find an item with Search | — | Not available (Phase 4). The tab is a dead end |
| J5 | Open a person/space/project and read it | **2** | Collections tab → collection |
| J6 | Complete a task | **4** | Collections tab → collection → entry → "Completed" (after scrolling) |
| J7a | Pin an entry | **4** | Collections tab → collection → entry → Pin (after scrolling) |
| J7b | Archive an entry | **4** | Same, with no undo |
| J7c | Delete an entry | **5** | Same, plus confirm |
| J8 | Sort an Inbox entry | **6** | Inbox → entry → Assign → collection → category → Save |

## 4. States

| State | Today | Missing or weak |
|---|---|---|
| Loading | Blank background | No indicator; the screen looks broken on a slow device |
| Load error | Blank forever | No message, no retry (U3) |
| Empty: first use | "No collections yet…" text on Collections; Home shows nothing useful | No welcome and no single first action (U1) |
| Empty: lists | One line of grey text | No action next to it |
| Success | Quick Capture only (separate state) | Nothing for save, pin, archive, status (U8) |
| Destructive | System dialog confirms delete (good) | Archive has no undo; Delete looks like any other action (U2) |
| Validation | Field error under the input, by text (good) | The form-level error appears at the bottom, far from the field |

## 5. Accessibility, localization, platform

- **Touch targets:** Quick Add is 40 dp (U5); everything else is ≥ 48 dp.
- **Non-color cues:** state badges are text and selection uses filled pills (O-042 kept).
- **Screen reader:**
  - Icons are hidden from accessibility and headers have the header role (good).
  - A text field's error is announced only as a hint.
  - Toggles do not announce their result.
- **Turkish:** labels already run longer, for example "Arşivlenmiş girişleri göster". Rows of equal pills wrap onto three lines on a narrow phone (U2).
- **Platform:**
  - No Android ripple (U17).
  - The create action sits in the top bar instead of a floating button within thumb reach (U5).
  - Back on a dirty form discards input (U6).
- **Motion:** none. Screens use the default stack transition. Reduced-motion preferences are not considered yet, because there is nothing to reduce.

## 6. Recommendations, ranked

Ranked by user impact, then by risk. Everything below stays within O-060: existing data and repository methods only; no schema, migration, repository or security change; no new dependency.

| Rank | Change | Fixes | Impact | Risk |
|---|---|---|---|---|
| 1 | Design foundation: type and radius scale; buttons with clear roles (primary, secondary, quiet, destructive); 48 dp icon button; floating Quick Add; Android ripple; loading and error states with retry; empty state with an action; toast with Undo; bottom action sheet; reduced-motion hook | U2, U3, U5, U12, U13, U16, U17 | High | Low |
| 2 | Home: welcome and first step for new users. For returning users: the Inbox status with a "Sort" prompt, and shortcuts to collections. No fabricated content | U1 | High | Low |
| 3 | Quick Capture: title focused on open; Save closes the sheet and confirms with a toast; "Save and add another"; destination behind an optional "Choose where" step; discard guard | U4, U6 | High | Low |
| 4 | Collection and entry screens: one primary action each ("New entry"; "Assign" for Inbox entries); Edit and Pin as header icons; the rest in a "More" sheet with Delete separated; Undo after archive; task checkbox on list rows | U2, U8, U9, U18 | High | Medium |
| 5 | Forms: optional details collapsed until used; Save also in the header; discard guard; collection appearance collapsed | U6, U7, U15 | Medium | Medium |
| 6 | Structured entry details (icon and value rows) instead of "Label: value" sentences | U14 | Medium | Low |
| 7 | Collections: Inbox row first with a clear count; "Types & categories" moved to a quiet link; archived toggles made quiet | U10, U18 | Medium | Low |
| 8 | Search placeholder that explains itself and offers a way forward | U11 | Low | Low |

## 7. Implementation plan

The work is split into slices A–G, as in the product-owner brief:

| Slice | Content | Status (29 Nov 2026) |
|---|---|---|
| A | This audit | Done |
| B | Design foundation (rank 1) | Done |
| C | Home and first use (rank 2) | Done |
| D | Capture, Collections, navigation (ranks 3, 7, 8) | Done |
| E | Feedback and motion (part of ranks 1 and 4) | Done in code; not yet seen on a device |
| F | Forms and details (ranks 4–6) | Done for the entry, collection, and assign forms; the type and category forms only got loading and error states |
| G | Accessibility and localization pass | Source-level only: labels, roles, states, 48 dp targets, English and Turkish strings. Font scaling, TalkBack, and Turkish layout still need a device |

Not in scope (O-060): the Phase 4 dashboard sections (pinned, upcoming, recent, pending entries), Search, haptics, and new animation libraries.

## 8. Journeys after the rework

The same counting rules as §3. Assumptions:
- The first category and type are preselected.
- The collection is among the five shortcuts on Home.
- Text fields that open focused cost no tap.
- Forms keep taps while the keyboard is open (`keyboardShouldPersistTaps`). Before, the first tap on Save with the keyboard open only closed it, so each "Today" count with a typed field was one tap higher in practice.

| # | Journey | Today | After | Path after |
|---|---|---|---|---|
| J1 | Capture a thought to the Inbox | 4 | **2** | Quick Add → Save (title already focused; a toast confirms) |
| J2 | Add an entry to an existing collection | 6 | **4** | Home shortcut → New entry → category → Save |
| J3 | Create a collection and its first entry | 9 | **6** | Create a collection → type → Save → New entry → category → Save |
| J4 | Find an item with Search | — | — | Still Phase 4. The tab now explains this and links to Collections and the Inbox |
| J5 | Open a collection and read it | 2 | **1** | Home shortcut |
| J6 | Complete a task | 4 | **2** | Home shortcut → checkbox on the row (with Undo) |
| J7a | Pin an entry | 4 | **3** | Home shortcut → entry → Pin in the header (no scrolling) |
| J7b | Archive an entry | 4 | 4 | Home shortcut → entry → More → Archive, **now with Undo** |
| J7c | Delete an entry | 5 | 5 | Home shortcut → entry → More → Delete → confirm. Deliberately not shorter: it is permanent |
| J8 | Sort an Inbox entry | 6 | 6 | Sort → entry → Assign (now the main button, no scrolling) → collection → category → Save |
