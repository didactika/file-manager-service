---
id: UC-010
name: orderReadGrant
title: Order a read grant through the bus
status: draft
origin: code
sourceOfTruth: code
---

# UC-010 Order a read grant through the bus — design realization

| Overview | Requirements | Analysis | Design | Implementation | Tests |
| --- | --- | --- | --- | --- | --- |
| [Use cases](../../../requirements/use-case-overview.svg) | [Requirements](../../../requirements/use-cases/orderReadGrant/README.md) | [Analysis](../../../analysis/use-cases/orderReadGrant/README.md) | **Design** | [Implementation](../../../implementation/use-cases/orderReadGrant/README.md) | [Tests](../../../implementation/use-cases/orderReadGrant/README.md#tests) |

Analysis: [README](../../../analysis/use-cases/orderReadGrant/README.md)

## Elements

| Design element | Kind | Code target |
| --- | --- | --- |
| `OrderSubscriberService.handlers`, `queueGrant` | subscriber | `src/modules/orders/order-subscriber.service.ts` |
| `MessageGuard` | message security | `src/modules/events/security/message-guard.ts` |
| `IssueReadGrantRunner` | job runner | `src/modules/grants/issue-read-grant.runner.ts` |
| `RenditionPicker.lightestWithAudio` | service | `src/modules/grants/rendition-picker.ts` |
| `RenditionChoice.withAudio` | rule | `src/modules/grants/rendition-choice.ts` |
| `GrantsService.issue` | service | `src/modules/grants/grants.service.ts` |
| `OrderAnswers.uuidOf`, `answered`, `answer` | service | `src/modules/orders/order-answers.ts` |
| `OrderIdentity.of` | identity | `src/modules/orders/order-identity.ts` |
| `FieldSealer.seal` | message security | `src/modules/events/security/field-sealer.ts` |
| `IssueReadGrantOrderSchema` | schema | `src/modules/orders/order.schemas.ts` |

## Sequence

### Taking the order

![Sequence: taking the order](./sequence.svg)

### Issuing and answering

![Sequence: issuing and answering](./sequence-issue.svg)

### Choosing the rendition for audio

![Sequence: choosing the rendition for audio](./sequence-rendition.svg)

## Contracts

| Operation | Input | Output | Errors |
| --- | --- | --- | --- |
| Order `<EVENT_NAMESPACE>.issue_read_grant` | `uuid`, `fired_at`, `request` (`uuid`, `reference`), `requester`, `file.uuid`, `rendition`, `expires_in_seconds`, `max_uses` | one job | acknowledged without answer when untrusted or invalid |
| Answer `read_grant_issued` | the order | `request`, `requester`, `file`, `grant` (`uuid`, `rendition`, `url`, `expires_at`, `max_uses`) | none |
| Answer `read_grant_refused` | the order | `request`, `requester`, `file`, `failure` (`reason_code`, `message`, `retryable`) | `file_not_found`, `file_not_available`, `no_audio`, `rendition_not_found`, `retries_exhausted` |

## Data touched

| Table or entity | Operation |
| --- | --- |
| `resilientmq.inbox_events` | insert |
| `operations.process_queue` | insert `ISSUE_READ_GRANT` |
| `file_manager.access_grant` | insert |
| `resilientmq.outbox_events` | read (is it answered?), insert the answer |
| `operations.audit_log` | insert |
