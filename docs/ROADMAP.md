# Roadmap — Memento V1

**Version:** 0.1  
**Date:** 8 November 2026  
**Status:** Phase structure Confirmed (decision O-015, product owner, 8 November 2026; Phases 2 and 3 combined by O-053, 9 November 2026). Phase contents are a planning baseline; items that depend on an Open or Proposed decision are marked.

## 1. Rules

- Work proceeds one phase at a time. A phase starts only after the previous phase has been evaluated against its exit criteria and its blocking issues are resolved.
- Within a phase, work is delivered in bounded slices with tests, following root `CLAUDE.md`.
- Before starting a phase, check the "Needed by" column in [`DECISIONS.md`](./DECISIONS.md). Any Open or Proposed item needed by that phase must be settled first.
- No phase may expand V1 scope beyond [`PRD.md`](./PRD.md) and the V1 exclusions in `DECISIONS.md` §5.
- Each phase exit evaluation includes reconciling the other documents with the decisions made during the phase (G-004). Between exits, `DECISIONS.md` wins over older wording.
- Phases 2 and 3 run as one combined phase with a single exit evaluation (O-053).

## 2. Phases

| Phase | Name | Purpose |
|---|---|---|
| 0 | Technical validation and proofs of concept | Validate native and security risks with isolated experiments. No product features. |
| 1 | Project foundation and infrastructure | The app skeleton every later phase builds on. |
| 2 | Collections and categories | Organizing structures. |
| 3 | Entries and Quick Capture Inbox | The core information model and capture flow. |
| 4 | Dashboard, search, and reminders | Finding and resurfacing information. |
| 5 | Security, encryption, and backups | Protection and portability. |
| 6 | Testing, polish, and store release | Release quality and store submission. |

### Phase 0 — Technical validation and proofs of concept

**Scope:** isolated experiments under `experiments/phase-0/` only, never production code.

**Outcome:** concluded 8 November 2026 by product-owner decision (G-003), before any native build completed. Node and documentation validation done; native items carried forward as gates (`PHASE_0_REPORT.md` §7).

- `expo-sqlite` with plain SQL and the repository approach (O-016); Node-side execution of the same migration SQL (O-017).
- SQLCipher in real native Android and iOS builds: `cipher_version`, raw key, open without key, wrong key, separate connections.
- SecureStore key lifecycle, biometric availability, and recovery when the key is missing or wrong (O-019).
- Exclusion of app data from OS backups and device transfer on both platforms (O-018, O-039).
- Attachment storage and encryption primitives (O-008).
- Password-based key derivation and authenticated encryption for portable backups (O-007).
- Local notification scheduling and platform limits.

**Exit criteria:** [`PHASE_0_REPORT.md`](./PHASE_0_REPORT.md) records results per platform, and its blocking issues are resolved or explicitly carried forward by the product owner. Met by carrying them forward (G-003).

### Phase 1 — Project foundation and infrastructure

- Expo project initialized with the selected SDK recorded (O-009) and the permanent identifier `com.aubreyzip.memento` (O-001).
- TypeScript strict mode, lint (ESLint), formatting (Prettier), CI on GitHub Actions (typecheck, lint, format check, unit and repository tests).
- Expo Router shell: four primary areas and the quick-capture entry point as placeholders (B-008 Confirmed). Slice 4 done; tabs are text-only until O-046.
- Semantic design tokens: light final, dark provisional (O-004); System/Light/Dark setting.
- i18n scaffolding for English and Turkish, plus the System / English / Türkçe setting with immediate switching, foreground recheck, persistence, and English fallback (Confirmed O-034). Slice 3 done; persistence arrives with slice 5.
- Settings persistence: `SettingsRepository` interface (slice 2) and SQLite implementation on `app_settings`, used by the app since slice 5b (O-044). Done.
- Database infrastructure: connection bootstrap, migration runner (`PRAGMA user_version`, O-016), initial core schema per O-043 (`app_settings`, `collection_types`, `categories`, `collections`, core `entries` columns), repository interfaces, idempotent seeds with reserved built-in IDs (O-020, O-038). Slice 5a done (migration runner, migration 0001, seeds, SQLite settings and read-only catalog repositories, Node tests); slice 5b adds the encrypted connection.
- Encrypted database foundation: SQLCipher, fail-closed `cipher_version` check, raw-key keying, key storage, O-019 quarantine and recovery screen, O-018 exclusion on Android (config plugin) (Confirmed O-036; the iOS module was removed by O-054). Slice 5b done for SQLCipher setup, key handling, states A–E, quarantine, and recovery/error screens (unit-tested with a fake store; not yet run on a device); O-018 exclusion implemented in slice 6 (Android plugin), pending device gate G5.
- **Phase 0 carry-forward gates (G-003)**, before any build stores real data: verify the items in `PHASE_0_REPORT.md` §7 for Phase 1 on a physical Android device (Android only, O-054).
- Permission audit: strip template permissions Memento does not need (Phase 0 found `SYSTEM_ALERT_WINDOW`, legacy storage permissions and others in the generated manifest), per NFR-035. Slice 6 done for the configuration (four Android permissions removed); `INTERNET` pending O-049; merged-manifest check is part of the device gates.
- Domain types and invariants: Inbox rule (`src/domain/entry-placement.ts`, plus the SQL CHECK) and templates (`src/domain/catalog.ts`) done. Template status sets depend on O-021 (Open, needed by Phase 3) and move to Phase 3.
- Test infrastructure per O-017 (Confirmed): Node-side repository and migration tests, plus an on-device integration suite. Both built: the on-device suite (`src/features/device-checks/`) runs in development builds started with `EXPO_PUBLIC_DEVICE_CHECKS=1` and automates G1–G3 and the G4 key round trip with a check-only database and key. Not yet run on a device: local Android builds fail at the repository path (D-017 finding, O-050 Open).

**Decisions:** all Phase 1 decisions are Confirmed, including O-009 (SDK 58, Node 24, Android 7.0) and O-034 (language selection). **Also needed:** access to a physical Android device for the carried-forward gates (a second one for the G5 transfer).

### Phases 2 and 3 (combined, O-053) — Collections, categories, entries, and Quick Capture Inbox

One phase with a single exit evaluation; the labels are kept so "Needed by Phase 2/3" entries stay valid.

**Phase 2 part — collections and categories**

- Collection CRUD and archive; built-in and custom collection types.
- Built-in and custom categories using the five templates; category management.
- UI icon set: `@expo/vector-icons` (O-046), installed at the start.

**Phase 3 part — entries and Quick Capture Inbox**

- Entries with template-driven fields: title, description, status, priority, dates with recurrence (weekly, monthly, yearly; O-024), price, location, links, tags, pin, archive.
- Photos with their final protection (O-037, O-008 option A). Gate: on-device AES-GCM verification G8 (G-003).
- Quick Capture, Inbox, atomic assignment, move back to Inbox.

**Decisions:** all items needed by Phases 2 and 3 are Confirmed (9 Nov 2026), except the O-024 month-end edge rule, to confirm at the start.

### Phase 4 — Dashboard, search, and reminders

- Home dashboard (pinned, upcoming, recent, pending, Inbox).
- Search and filters with Turkish/English folding (O-026).
- Reminders and notification reconciliation.
- **Needed before start:** O-030, O-032. Gate: notification limits verified on devices (G-003).

### Phase 5 — Security, encryption, and backups

- App lock and app-switcher protection (O-013): after the first release (O-076).
- Attachment protection review and hardening (O-008).
- Full backup, collection export/import, restore (O-007, O-028, O-029).
- Delete all data (O-033) and the first-run introduction it returns to (FR-001, O-079).
- Gate: KDF library verified on devices (RFC 9106 vector, timing) before backup crypto is accepted (O-007, G-003).

### Phase 6 — Testing, polish, and store release

- Accessibility, performance on the reference device (O-035), Turkish layout review.
- Store name, branding, and assets (O-002, O-003); privacy policy and store disclosures.
- Closed testing (Google Play 12-tester, 14-day rule for new personal accounts), release checklist.

## 3. Current status

| Phase | Status |
|---|---|
| 0 | **Concluded** 8 Nov 2026 (G-003). Node harness and documentation validation done; no native build completed; native validation carried forward as gates. See `PHASE_0_REPORT.md`. |
| 1 | **Done** (O-074). Slices 1–6 done (8 Nov 2026): tooling and CI, design system, i18n, navigation shell, persistence, encrypted startup, backup exclusion and permissions. 9 Nov 2026: Inbox-rule domain type and the on-device check suite added (226 tests). 9 Nov 2026: Android emulator gate run (PHASE_0_REPORT §7.1): G1, G2 pass; G5 passes except device transfer; G3 and G7 have findings O-051 and O-052; G4 first pass only. Later on 9 Nov 2026: O-051 (a) and O-052 confirmed and implemented, and the startup-screen status-bar style fixed; all Phase 1 code is complete. Process cuts (9 Nov 2026): O-051 changed to option (c) and its pre-open copy removed; G-004 doc rule; O-053 merges Phases 2 and 3. O-054: Android only; iOS module and config removed. Remaining: the physical Android device run (including G4 final and G5 transfer; G8–G10 may run in the same session), then the Phase 1 evaluation (including the G-004 doc reconciliation). O-045 and O-049 were confirmed on 16 Nov 2026. These are deferred until after Phases 2–3 begin (O-055); the evaluation must be done before the Phase 2–3 exit. 23 Dec 2026: device runs done (PHASE_0_REPORT §7.2 and §7.3): G1–G4 pass; G5 lacks a real phone-to-phone transfer (after release, O-073); G7's finding is settled by O-072. **Accepted** 23 Dec 2026 (O-074); G-004 reconciliation still owed. |
| 2–3 | **Done** (O-074; G-004 reconciliation still owed). Started 15 Nov 2026, ahead of the Phase 1 device run and evaluation (O-055). All decisions settled (O-024 edge rule confirmed 15 Nov 2026). Slice 1 done: catalog data layer (migration 0002, validation, type/category/collection repositories). Slice 2 done: Ionicons (O-046) and the Collections, collection detail/form, and Types & categories screens. 16 Nov 2026: all remaining Open decisions confirmed (DECISIONS 0.16, incl. O-056 central config and O-057 libraries); Expo packages aligned with the latest SDK 58 patches. Slice 3 done: entry core (migration 0003 with all template-dependent columns, the template rules table, entry repository, entry list in collections, entry create/edit/detail with status, priority, pin, archive, delete). Slice 4 done (16 Nov 2026): O-058 date picker; dates with end date, times, and weekly/monthly/yearly repeat (O-024 edge rule), price in minor units (O-010), location (500, O-027), links (migration 0004), and tags merged by folded name with unused tags removed. Slice 5 done (16 Nov 2026): Quick Capture (Inbox or straight into a collection and category, with confirmation), the Inbox list (Home and Collections), assign and move in one step, move back to the Inbox, and the default-currency setting (O-010). Slice 6 done (16 Nov 2026): photos with their final protection (O-008, O-031, O-059): library picker without camera or microphone permission, re-encoding, per-file AES-256-GCM with a separate media key, in-memory display, file cleanup on delete, migration 0005; G8 checks added to the on-device suite (not yet run on a device). All Phase 2–3 features are built; merged to `main` on 17 Nov 2026 (PR #2, 385 tests). Next: see §4. |
| 4 | **Done** (O-074; G-004 reconciliation still owed). **Search started early** (O-064): search with Turkish/English folding and filters built on `feat/search` (5 Dec 2026), ahead of the Phase 1 and Phase 2–3 evaluations; it ships in the first release (O-063, replacing O-060 and O-062). Home dashboard built under O-066 (sections per O-067) and merged to `main` on 14 Dec 2026 (PR #10), before those evaluations, which must be done before the Phase 4 exit. Reminders started 14 Dec 2026 on `feat/reminders` (rules O-068 to O-071): data layer (migration 0006), OS scheduling with reconciliation, the reminder screens (entry section, form, permission flow, "Hide reminder content" setting, notification taps), and the G9 checks in the on-device suite done; G9 itself runs in the next device session. 23 Dec 2026: reminders merged to `main` (PR #11); G9 passes, with three phone cases not tested; four reminder and date bugs found and fixed (PHASE_0_REPORT §7.3). Noted for the G-004 reconciliation: DATABASE_DESIGN §6 (deleting an entry or collection cancels its notifications by reconciliation, not by collecting IDs first) and §3.10 (`scheduled_at_utc` is null for before-the-date reminders); SRS has no requirement for opening the entry from a tapped notification (SDD §11, T-019, USE_CASES). |
| 5 | **In progress** from 23 Dec 2026 (O-074). Slices are in §4. Slice 1 (app lock) was built, checked on an emulator, and then taken out until after the first release (O-076). Slice 2 (backup key derivation) is built: Argon2id through `react-native-quick-crypto`, `deriveBackupKey`, and three G10 checks in the on-device suite. The whole suite passes on an Android 16 emulator (x86_64; one key takes 171 ms). **G10 stays open** until the suite passes on a physical phone. Also fixed: the on-screen keyboard no longer covers the Save bar of forms (checked on the emulator in Quick Capture, the entry form, Search, and Settings). Slice 3 (backup format and full export) is built: the encrypted `.memento` file, Settings → "Back up everything", saving to a folder and sharing, and two more G10 checks. Tested in Node only: writing the file, the folder picker, and the share sheet have not been run on Android. Its details are confirmed in O-077. Slice 4 (full restore) is built: Settings → "Restore a backup" and the recovery screen, with a preview, a confirmation, and a replacement that leaves the previous data intact if it is interrupted. Tested in Node only: the file picker and the in-memory check database have not been run on Android. Slice 5 (collection export and import, O-029) is built: "Export collection" on a collection, and Settings → "Import a collection". Tested in Node only. Slice 6 is built: Settings → "Delete all data" (O-033) and the first-run introduction (FR-001, O-079); tested in Node only. All slices for the first release are built; still open before the phase evaluation: the G10 run on a physical phone, a first run of the backup, import, and deletion flows on Android, and the G-004 reconciliation. |
| 6 | Not started. No open decisions remain: everything they need was confirmed on 16 Nov 2026 (DECISIONS 0.16–0.18). Their "Needed before start" lines above predate that and are reconciled at the next phase exit (G-004). |

## 4. Plan from here (agreed 16 Nov 2026)

**Order of work**

1. **Device session** on a physical Android phone (a second phone for the G5 transfer), one sitting:
   - Phase 1 gates G1–G5 and G7 (merged release manifest: `INTERNET` only);
   - G8 (photo encryption checks, now in the on-device suite);
   - a hands-on pass over the Phase 2–3 screens, including the real date picker, photo picker, photo rotation after re-encoding, and Turkish layout.
2. **Phase 1 evaluation**, then the **Phase 2–3 evaluation**, each with the G-004 reconciliation of PRD, SRS, SDD, DATABASE_DESIGN, USE_CASES, TEST_PLAN, RELEASE_CHECKLIST, and README.
3. **Phase 4:** Home dashboard, search with Turkish/English folding, reminders (Expo Notifications; G9 on a device).
4. **Phase 5:** encrypted backup and restore, collection export/import, delete all data (`react-native-quick-crypto` Argon2id; G10 on a device).
   Slices (23 Dec 2026):
   1. app lock and app-switcher protection (O-013): moved after the first release (O-076; the code is in commit `58305d6`);
   2. backup key derivation: `react-native-quick-crypto` Argon2id with the G10 checks in the on-device suite; its device run must pass before backup encryption is accepted;
   3. backup format and full export (O-007, O-028);
   4. full restore with a preview and confirmation (FR-104, FR-105, FR-108);
   5. collection export and import (O-029);
   6. delete all data (O-033).

   Slice 6 also builds the first-run introduction (FR-001; O-079).
5. **Phase 6:** accessibility, performance on the O-035 reference device, store listing and assets, privacy policy, closed testing, release.

**In parallel, outside the code** (each can start now and would otherwise delay the end):

- Google Play developer account and 12 closed-test testers (the 14-day closed test is the longest wait before release).
- Trademark and store-name check (O-002).
- Monogram icon for beta, then the designed logo and store graphics (O-003).
- Native-speaker review of the Turkish strings, including "Yerleştir" (Assign) and the tagline (O-045).

**Working agreements:** slices are committed on a feature branch once typecheck, lint, format check, and tests pass, and merged to `main` by pull request after the product owner's review. Changeable rules live in one declarative definition per area (O-056). Opus at high effort by default, extra-high for migrations and security work.
