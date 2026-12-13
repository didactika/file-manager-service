# Data

PostgreSQL with three schemas. Only `_prisma_migrations` lives in `public`.

```plantuml
@startuml
hide circle
skinparam linetype ortho
package file_manager {
  entity library {
    provider
    external_id
    name
    settings
  }
  entity library_credential {
    name
    source
    ciphertext | reference
    last4
    set_at
  }
  entity file {
    uuid
    folder
    name
    media_type
    size_bytes
    duration_seconds
    languages
    status
    sha256
    provider_ref
    provider_data
    metadata
    synced_at
  }
  entity folder {
    path
  }
  entity attachment {
    kind
    key
    label
    language
    origin
    sha256
    media_type
    size_bytes
    provider_ref
  }
  entity upload {
    protocol
    token_hash
    expires_at
  }
  entity access_grant {
    uuid
    rendition
    token_hash
    expires_at
    max_uses
    uses
    revoked_at
  }
  entity task {
    uuid
    kind
    status
    total
    done
    failed
    result
  }
}
library ||--o{ library_credential
library ||--o{ file
library ||--o{ folder
file ||--o{ attachment
file ||--o{ upload
file ||--o{ access_grant
@enduml
```

| Table | Keeps | Kept for |
|---|---|---|
| `file_manager.library` | Libraries and their settings | Until removed |
| `file_manager.library_credential` | Encrypted values or references | Until removed or rotated |
| `file_manager.file` | The record of each file; never its content | Until deleted |
| `file_manager.folder` | Folders created explicitly | Until deleted |
| `file_manager.attachment` | The sheet of each attachment | Until deleted |
| `file_manager.upload` | Pending uploads and their token fingerprint | Until done or expired |
| `file_manager.access_grant` | Read grants, their token fingerprint and uses | `RETENTION_GRANT_DAYS` after expiry or revocation |
| `file_manager.task` | Long work and its counters | `RETENTION_TASK_DAYS` after it ends |
| `operations.process_queue` | Background jobs | `RETENTION_FINISHED_JOB_DAYS`, `RETENTION_FAILED_JOB_DAYS` |
| `operations.webservice_log` | Every call to a provider: operation, result, duration | `RETENTION_PROVIDER_CALL_DAYS` |
| `operations.audit_log` | Who did what and every refusal | `RETENTION_AUDIT_DAYS` |
| `operations.deleted_record` | Marks of deleted files, so that they are not brought back | `RETENTION_DELETED_RECORD_DAYS` |
| `resilientmq.*` | Outbox, inbox and delivery metrics of the messaging library | `RETENTION_MESSAGE_DAYS` (published and handled messages), `RETENTION_METRIC_DAYS` |

Nothing is copied between tables: a log line names the object by its `uuid` and the
object is read from its own table when needed. Migrations are additive.
