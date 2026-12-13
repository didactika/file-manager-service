---
id: UC-002
name: uploadFile
title: Upload a file
status: draft
origin: code
sourceOfTruth: code
---

# UC-002 Upload a file — implementation

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/uploadFile/README.md) | [Analysis](../../../analysis/use-cases/uploadFile/README.md) | [Design](../../../design/use-cases/uploadFile/README.md) | **Implementation** | [Tests](../../../implementation/use-cases/uploadFile/README.md#tests) |

Design: [README](../../../design/use-cases/uploadFile/README.md)

## Code

| Element | Kind | Location | Verified |
| --- | --- | --- | --- |
| `FilesController.create` | controller | `src/modules/files/files.controller.ts:26` | yes |
| `FilesService.create` | service | `src/modules/files/files.service.ts:60` | yes |
| `AddressGuard.check` | validation | `src/shared/utils/address-guard.ts:30` | yes |
| `UploadsController.receive` | controller | `src/modules/uploads/uploads.controller.ts:28` | yes |
| `UploadsService.receive` | service | `src/modules/uploads/uploads.service.ts:34` | yes |
| `UploadVerificationRunner.run` | job runner | `src/modules/worker/runners/upload-verification.runner.ts:30` | yes |
| `FileStateService.apply` | service | `src/modules/files/file-state.service.ts:33` | yes |
| `FileStateService.availableEvent` | service | `src/modules/files/file-state.service.ts:92` | yes |

## Tests

| Test | Covers | Location |
| --- | --- | --- |
| "creates a file, receives its content through the service and makes it available" | main flow, A3 | `tests/integration/api-flow.spec.ts:85` |
| "does not accept the content of a file twice" | A4 | `tests/integration/api-flow.spec.ts:101` |
| "validates languages and metadata" | step 1 | `tests/integration/api-flow.spec.ts:126` |
| "checks an upload the provider did not announce" | step 6, A5 | `tests/integration/worker.spec.ts:109` |
| "lets a client upload straight to it with the grant, when it can" | step 2, step 5 | `tests/support/provider-harness.ts:121` |
| "reserves a video and gives a TUS grant the provider accepts" | step 2 | `tests/providers/bunny.spec.ts:54` |
| "asks the provider to copy a video from an address" | A1 | `tests/providers/bunny.spec.ts:115` |
| "refuses private, loopback and link-local addresses and non-HTTPS ones" | A1, RN-020 | `tests/unit/shared.spec.ts:72` |
