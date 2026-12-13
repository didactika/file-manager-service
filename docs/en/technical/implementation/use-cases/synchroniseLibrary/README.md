---
id: UC-007
name: synchroniseLibrary
title: Synchronise a library
status: draft
origin: code
sourceOfTruth: code
---

# UC-007 Synchronise a library — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/synchroniseLibrary/README.md) | [Analysis](../../../analysis/use-cases/synchroniseLibrary/README.md) | [Design](../../../design/use-cases/synchroniseLibrary/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/synchroniseLibrary/README.md#tests) |

Design: [README](../../../design/use-cases/synchroniseLibrary/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `LibrariesService.synchronise` | service | `src/modules/libraries/libraries.service.ts:217` | yes |
| `LibrarySyncRunner.run` | job runner | `src/modules/worker/runners/library-sync.runner.ts:29` | yes |
| `LibrarySyncPageRunner.run` | job runner | `src/modules/worker/runners/library-sync-page.runner.ts:44` | yes |
| `LibrarySyncPageRunner.applyPage` | job runner | `src/modules/worker/runners/library-sync-page.runner.ts:78` | yes |
| `LibrarySyncPageRunner.adopt` | job runner | `src/modules/worker/runners/library-sync-page.runner.ts:117` | yes |
| `LibrarySyncPageRunner.finish` | job runner | `src/modules/worker/runners/library-sync-page.runner.ts:206` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "adopts what was created outside, publishes only real differences and does not bring back deleted files" | main flow, A3, RN-006, RN-012 | `tests/integration/worker.spec.ts:47` |
| "keeps a pending file that the synchronisation does not find, because its content is still arriving" | A4, RN-013 | `tests/integration/worker.spec.ts:83` |
| "answers with the running synchronisation instead of starting a second one" | A1, RN-014 | `tests/integration/worker.spec.ts:100` |
| "publishes notification_generated when a job ends in FAILED, and closes its task" | A6 | `tests/integration/worker.spec.ts:200` |
| "lists videos page by page with their captions" | step 3 | `tests/providers/bunny.spec.ts:99` |
