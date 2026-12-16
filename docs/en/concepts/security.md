---
title: Security
summary: Service keys, tokens and scopes, which libraries each identity sees, the routes without a credential, limits on requests, what is checked on input, how provider credentials and tokens are kept, how each piece is exposed on the network and how the messages on the bus are signed and sealed.
order: 70
---

This page describes how the service decides who may do what, what it checks, which secrets it holds and how, what it keeps and how its pieces are reached. The steps to create and manage credentials are in [Authentication](page:guides/authentication).

## Credentials

Every route of the API needs `Authorization: Bearer <credential>`, except the routes that carry their own proof (see below). Two kinds of credential are accepted, together or apart; at least one must be configured, or the API does not start.

### Service keys

A *service key* is a random credential created by the operator with the `keys` command of the image. It has the form `fmk_<id>.<secret>`: the `id` names the key, and the secret is 32 random bytes written in base64url.

| Property | Detail |
|---|---|
| Storage | The keys file (`AUTH_KEYS_FILE`) holds only an Argon2id fingerprint of each secret, never the key |
| Entry | `id`, `hash`, `scopes`, `libraries` (`"*"`, or a list of `<provider>/<external id>` for one library and `<provider>` for every library of a provider), and optionally `expires_at` and `disabled: true` |
| Checking | The `id` says which entry to check, so a key costs one check, not one per entry. Checking an Argon2id fingerprint takes tens of milliseconds on purpose, which makes guessing slow |
| Memory | A key that passed is remembered for one minute by the SHA-256 of the whole key, so that a busy client does not pay the check on every call |
| Changes | The file is read again when it changes, at most once every `AUTH_KEYS_RELOAD_SECONDS` (30 seconds); reading it again also forgets the keys remembered. Keys are added, rotated and revoked without a restart |
| A broken file | A file that cannot be read or does not follow its shape leaves the keys as they were, and the log says so |

### Tokens

A *JWT* is a signed token issued by an identity provider. With `AUTH_JWT_ISSUER` set, the service accepts tokens of that issuer and checks:

- the signature, with one of the algorithms of `AUTH_JWT_ALGORITHMS` (`RS256`, `PS256`, `ES256`, `EdDSA` by default), against the public keys of the issuer, taken from `AUTH_JWT_JWKS_URL` or from `AUTH_JWT_PUBLIC_KEY_FILE` (a JWKS document or a PEM public key). Unsigned tokens and tokens signed with a shared secret are never accepted;
- the issuer (`iss`) and the audience (`aud`, `AUTH_JWT_AUDIENCE`);
- the expiry (`exp`) and the start (`nbf`), with one minute of tolerance for clocks;
- that the claims `sub` and `exp` are present.

The scopes come from the claim named by `AUTH_JWT_SCOPE_CLAIM` (`scope`), as a list or as text separated by spaces, and the libraries from the claim named by `AUTH_JWT_LIBRARIES_CLAIM` (`libraries`), as a list or as `"*"`. A token without that claim sees no library.

A credential that starts with `fmk_` is checked as a service key; any other as a token.

## Scopes

| Scope | Allows |
|---|---|
| `files:read` | List the provider modules; read libraries, files, folders, attachments and tasks |
| `files:write` | Create and change files and folders; refresh a file |
| `files:delete` | Delete files and folders |
| `attachments:write` | Store and delete attachments |
| `grants:create` | Create and revoke read grants |
| `libraries:admin` | Register, change and remove libraries, set their credentials, ask for a synchronisation |
| `operations:read` | Read the queue and the metrics |

A credential without the scope of a route gets `403 insufficient_scope`, and `detail` names the scope. A route that forgot to name its scope is closed, not open.

## Who sees what

Every identity has a list of libraries: `"*"` for all of them, or some of them, each written as `<provider>/<external id>`, such as `s3/media-example`. An entry that is only a provider, such as `bunny-stream`, stands for every library of that provider.

- A library outside the list answers `404`, as if it did not exist, so that nobody learns which libraries exist by asking. So do its files, attachments, folders and grants.
- Lists of libraries show only the libraries of the list; batches report the files of other libraries as `not_found`.
- Registering a library needs it, or its provider, in the list of the identity, or `"*"`.
- A task is seen by the identity that started it, and by any identity with `"*"`.

The orders taken from the bus act as the identity `order:<requester>`, or `order:<name of the key>` when their signature was checked, with `files:read`, `grants:create` and `attachments:write` on every library. The bus is the boundary that is checked: who may publish the orders is decided by the permissions of the broker and, with signatures, by the trusted keys.

## Routes without a credential

| Route | Its proof |
|---|---|
| `GET /health/live`, `GET /health/ready` | None; they say nothing but whether the process and its database answer |
| `GET /v1/content/{token}` | The token of the read grant |
| `PUT /v1/uploads/{token}` | The token of the upload grant, which works once |
| `POST /v1/providers/{provider}/webhooks/{external_id}` | The signature of the provider: an HMAC-SHA256 of the body exactly as it arrived, with the `webhook_secret` of the library, compared in constant time. A notice that does not match answers `401 invalid_signature` and is audited. Even a valid notice is only a hint: the state is read from the provider before anything is published |

Tokens of grants and uploads are 256 random bits, and only their SHA-256 is kept, so a copy of the database does not give them away.

## Limits on requests

Requests are counted at most `RATE_LIMIT_PER_MINUTE` (600) a minute: those of an identity by the identity, once its credential is checked, so that callers behind one address do not share a budget; failed authentications, and the routes without a credential (read grants, uploads through the service), by the address they come from. An address past the limit of failures is refused before its credential is checked, so trying keys costs nothing. Above the limit the API answers `429 rate_limited` with `Retry-After`. The health routes are not counted. Each process of the API counts on its own.

A service key that passed is remembered for a minute, and never past its `expires_at`.

## Input

Text the database cannot keep, a NUL character or broken UTF-16 (half of a surrogate pair), is refused with `400` wherever it comes: the address, the query, a JSON body, a field or the name of a file in a form, and every order of the bus, which is answered with `invalid_order` instead of failing again and again. A route that takes JSON refuses a body of another type with `415`.

With `TRUST_PROXY=true`, the address of the client is read from `X-Forwarded-For`. Set it only when the API is behind a proxy you control; otherwise callers could forge their address.

Every call refused for lack of a credential or a scope is written to the audit log, with the route and the identity.

### Notices of the providers

The address that takes the notices of a library has no credential: its signature is checked against the body. One address may send `WEBHOOK_RATE_LIMIT_PER_MINUTE` notices a minute about one library, counted by each process, and is answered `429` past it before the signature is checked. A notice refused for its signature is not written to the audit log one by one, which a prober would flood: it is counted in `operations.notice_rejection`, per library, address and hour.

## What is checked on input

| Check | Answer when it fails |
|---|---|
| Every body and query is validated against its schema; fields that are not in the contract are refused | `400 invalid_request`, with the first problem in `detail` |
| Every `uuid` in a path is a uuid | `400 invalid_request` |
| Where the library is at its provider, which is its `external_id`, has no spaces or slashes and is not `.` or `..` | `400 invalid_request` |
| The block of the provider of a library follows the schema of its module; unknown settings, and the block of another provider, are refused | `400 invalid_request` |
| Folders are relative paths without empty, `.` or `..` parts and without control characters | `400 invalid_request` |
| Metadata are at most 64 pairs and 4 KiB; the language of an attachment is a BCP 47 tag | `400 invalid_request` |
| A local library's directory and every key stay inside `LOCAL_STORAGE_ROOT` | `400 invalid_request` |
| A `source_url` is HTTPS, has no user or password, resolves only to public addresses and, with `SOURCE_URL_ALLOWED_HOSTS`, to one of those hosts | `422` with `source_url_invalid`, `source_url_not_https`, `source_url_unresolvable` or `source_host_not_allowed` |
| A JSON body is at most `BODY_LIMIT_BYTES` (16 MiB) | `413` |
| Content through the service is at most `PROXY_UPLOAD_MAX_BYTES` (5 GiB), checked on the declared length and while it streams | `413 payload_too_large` |
| An attachment is at most 5 MiB once decoded | `422 attachment_too_large` |

The check of `source_url` keeps the service from being used to reach the private network it runs in: loopback, private, link-local, shared and reserved addresses are refused, whether written literally or reached through a name. `ALLOW_PRIVATE_NETWORKS=true` turns it off; it is meant for tests.

Errors are written as `application/problem+json` with a stable `code`. They never carry a stack trace, internal data or the message of a provider; an unexpected error answers `500 internal_error` and is written to the log.

## Answers

Every answer of the API carries:

| Header | Value | Why |
|---|---|---|
| `cache-control` | `no-store` | Nothing in between keeps a copy |
| `x-content-type-options` | `nosniff` | An answer is never read as something it is not |
| `referrer-policy` | `no-referrer` | No address leaks to another site |
| `content-security-policy` | `default-src 'none'; frame-ancestors 'none'` | An answer cannot load anything or be framed |

Browsers may call the API only from the origins listed in `CORS_ORIGINS`; by default none. For those origins the API allows `GET`, `POST`, `PUT`, `PATCH` and `DELETE`, the headers `authorization`, `content-type`, `if-match` and `if-none-match`, and shows `etag` and `location`.

## Provider credentials

| Where | How |
|---|---|
| In the database | Values encrypted with AES-256-GCM under the master key; references as names only |
| The master key | A file of 32 random bytes in base64 (`SECRET_MASTER_KEY_FILE`), outside the database. Read by the `api` and the `worker` at start |
| In memory | Decrypted or read for the call that needs them, never logged |
| In answers | Never: only the name, the source, when it was set and the last four characters of a value of at least 12 characters |
| In events | Never |
| Settings | Never a credential: credentials have their own route, and settings follow a schema without them |

Only the `api` and the `worker` hold the master key and call the providers. The `publisher` and the `subscriber` know nothing of the providers.

## What is kept

| Data | Kept |
|---|---|
| Libraries, credentials, files, folders, attachments (sheets only) | Until removed or deleted |
| Pending uploads, with the fingerprint of the token | Until the upload ends or retention finds them expired |
| Read grants, with the fingerprint of the token | `RETENTION_GRANT_DAYS` (7) after expiry or revocation |
| Marks of deleted files | `RETENTION_DELETED_RECORD_DAYS` (30) |
| Tasks | `RETENTION_TASK_DAYS` (30) after they end |
| The audit log: who did what, every refusal and every use of a grant, without content or credentials | `RETENTION_AUDIT_DAYS` (365) |
| The log of calls to providers: operation, library, what it was about, result, duration | `RETENTION_PROVIDER_CALL_DAYS` (30) |
| Jobs, with their details; the job of a `store_attachment` order holds the content of the attachment | `RETENTION_FINISHED_JOB_DAYS` (7) or `RETENTION_FAILED_JOB_DAYS` (30) |
| Events sent, as they were written | `RETENTION_MESSAGE_DAYS` (7) after they were written, once published |
| Orders received, in the inbox | `RETENTION_MESSAGE_DAYS` (7) after they were received, once handled |

The content of files is never kept by the service.

## Network

| Piece | Listens | Reaches |
|---|---|---|
| `api` | Port 3000 (`APP_PORT`). Reach it through your reverse proxy or ingress, with HTTPS | PostgreSQL; the providers |
| `worker` | Nothing | PostgreSQL; the providers |
| `subscriber` | Nothing | PostgreSQL, RabbitMQ |
| `publisher` | Nothing | PostgreSQL, RabbitMQ |
| Migration | Nothing | PostgreSQL |

The API must be reachable by whoever uses upload grants through the service and read grants, at `PUBLIC_BASE_URL`, and by Bunny Stream when it sends notices. Clients of direct uploads and readers that follow a redirect also reach the provider itself.

In the Compose file only the API publishes a port on the machine. In Kubernetes two network policies enforce the table for incoming traffic: the API takes traffic only on port 3000, from its namespace and from the namespace `ingress`, and the worker, publisher and subscriber from nobody. Outgoing traffic is not restricted by the base.

Every container runs as a user that is not root, with a read-only root file system, no Linux capabilities, no way to gain privileges and, in Kubernetes, the default seccomp profile and no service account token.

An address of `source_url` is checked when the file is created and fetched later by the provider: the name is resolved at the check, so a name whose answer changes in between (DNS rebinding) is only stopped by the network of the provider. Where that matters, list the hosts content may come from in `SOURCE_URL_ALLOWED_HOSTS`.

## Securing the messages

Events and orders travel through the message bus. Whoever can publish on the exchange could send an order in the name of another service; whoever can read the traffic or a queue could read the address of a read grant. Four layers deal with that. Every one is optional and off by default, and each one is turned on by itself, so they can be adopted one system at a time.

| Layer | Protects against | How to turn it on |
|---|---|---|
| TLS to the broker | Someone on the network reading or changing messages between a process and the broker | `RABBITMQ_URL=amqps://…`, and `NODE_EXTRA_CA_CERTS` when the certificate of the broker comes from a private certificate authority |
| Signatures | A message forged or changed by someone who can publish on the exchange or reach the broker; a system sending a type of message it should not send | `EVENT_SIGNING_KEY_FILE` in the sender; `EVENT_SIGNATURE_CHECK` and `EVENT_TRUSTED_KEYS_FILE` in the receiver |
| Sealed fields | Anyone but the receiver reading a sensitive field: other consumers, the administrators of the broker, its logs and its stored copies | `EVENT_RECIPIENT_KEYS_FILE` in the sender; `EVENT_ENCRYPTION_KEY_FILE` in the receiver |
| Fields refused in clear | A sender that forgot to seal a field the receiver expects sealed | `EVENT_ENCRYPTION_CHECK=require` in the receiver |

TLS protects the messages only on the way. Signatures and sealed fields stay with the message, also inside the broker and its queues.

### Signatures

A *signature* proves who wrote a message and that nobody changed it. The service uses *Ed25519*: the sender keeps a private key and gives every receiver the matching public key. The signature covers the type of the message, which is its routing key, its message id and its whole body, written as canonical JSON (keys sorted, no spaces). Any change to the body makes it fail, and a signed body cannot be reused under another type.

When `EVENT_SIGNING_KEY_FILE` is set, the service signs every message it writes to its outbox, from the `api`, the `worker` and the `subscriber`, and the publisher sends the signature with it in two headers: `x-signature-key`, the fingerprint of the key, and `x-signature`. Each key of `EVENT_TRUSTED_KEYS_FILE` may list in `types` the message types it may sign, so a system with a valid key still cannot sign the messages of another.

The `subscriber` checks every order it takes:

| `EVENT_SIGNATURE_CHECK` | Unsigned order | Order signed by a trusted key allowed for its type | Unknown key, key not allowed for the type, or signature that does not hold |
|---|---|---|---|
| `off` | Taken | Taken | Taken |
| `verify` | Taken | Taken | Rejected |
| `require` | Rejected | Taken | Rejected |

`verify` is meant for the time while the requesters start signing; switch to `require` once all of them do. When a signature is checked and holds, the order acts in the name of the key that signed it.

A deployed subscriber (`SERVICE_ENVIRONMENT` or `NODE_ENV` `production`) refuses to start while `EVENT_SIGNATURE_CHECK` is `off`: anybody who can publish to the exchange could then order grants of any file. Turn the check on, or set `EVENT_SIGNATURE_CHECK_OFF_ACCEPTED=true` to take unsigned orders on purpose. Each order also acts with only the scopes it needs (`files:read` and `grants:create` for `issue_read_grant` and `revoke_read_grant`, `files:read` and `attachments:write` for `store_attachment`, `files:read` for `read_attachment`) and reaches only the libraries `ORDER_REQUESTER_LIBRARIES` gives its requester.

### Sealed fields

A sealed field is readable only by its receiver: a text of the form `sealed:v1:<fingerprint>:<data>`, encrypted with a key agreed through *X25519*, derived with *HKDF-SHA256* and used with *AES-256-GCM*, and bound to the type of the message and the path of the field.

| Field | Sealed by | For | When |
|---|---|---|---|
| `grant.url` of `file-manager.read_grant_issued` | The `worker` | The service that sent the order `issue_read_grant` | `EVENT_RECIPIENT_KEYS_FILE` has an entry whose `namespace` equals the `requester` of the order |

Every service bound to `read_grant_issued` sees that event, not only the requester; without sealing, the address travels in clear, protected only by TLS, and anyone who reads it can read the file until the grant ends. Seal it.

The orders this service takes carry no field that it expects sealed. A field that comes sealed anyway is opened with the keys of `EVENT_ENCRYPTION_KEY_FILE`; if none of them opens it, the order is rejected. `EVENT_ENCRYPTION_CHECK=require` exists because every service shares the same mechanism; here it has no field to enforce.

### Keys and rotation

Every key is named by its *fingerprint*: the first 16 bytes of the SHA-256 of its raw public key, written as 32 hexadecimal characters. A receiver finds the key of a message by that fingerprint, so several keys can be valid at once and a key is rotated without stopping the traffic. The files are read only when a process starts, and a file that is missing or broken stops it: after changing one, restart the processes that read it.

| Key | How to rotate it |
|---|---|
| The signing key of this service | Add the new public key to the `EVENT_TRUSTED_KEYS_FILE` of every consumer of the events, next to the old one, and restart them. Then point `EVENT_SIGNING_KEY_FILE` at the new private key and restart `api`, `worker` and `subscriber`. Remove the old public key once the outbox holds no message signed with it |
| The encryption key of this service | Add the new private key to `EVENT_ENCRYPTION_KEY_FILE`, next to the old one, and restart the `subscriber`. Then replace the public key of `file-manager` in the `EVENT_RECIPIENT_KEYS_FILE` of the services that seal fields for it and restart them. Remove the old private key once no message sealed with it is left in the queues |
| The key of a requester | The requester rotates its own; this service lists its new public key next to the old one in `EVENT_TRUSTED_KEYS_FILE`, or replaces its entry in `EVENT_RECIPIENT_KEYS_FILE` and restarts the `worker` |

[Events and orders](page:guides/events-and-orders) shows how to create the keys and where each part goes.

### A rejected message

An order refused by any of these checks is acknowledged, written to the log of the subscriber as a warning (`Rejected the message <type> <id>: <reason>`) and never retried: trying again would not make it trustworthy. It does not go to the queue `ORDER_DEAD_LETTER_QUEUE`, nothing is stored for it and no answer is published, so its requester receives nothing. [Troubleshooting](page:guides/troubleshooting) lists every reason.

### Users on RabbitMQ

Give every service its own user on the broker, never a shared one, with permissions limited to what it uses:

| Permission | What the file manager service needs |
|---|---|
| Configure | The exchange `EVENT_EXCHANGE` and its own queues, `ORDER_QUEUE`, `ORDER_RETRY_QUEUE` and `ORDER_DEAD_LETTER_QUEUE`: the publisher and the subscriber declare them when they start |
| Write | The exchange, to publish its events, and its own queues, to move an order to `ORDER_RETRY_QUEUE` or `ORDER_DEAD_LETTER_QUEUE` |
| Read | Its own queues, and the exchange, to bind the order queue to it |
| Topic permissions on the exchange | Publish only routing keys of its namespace, `file-manager.*`, and bind only to them |

For example, with the default names:

```bash
rabbitmqctl add_user file-manager '<password>'
rabbitmqctl set_permissions -p <vhost> file-manager '^(events|file-manager\.orders.*)$' '^(events|file-manager\.orders.*)$' '^(events|file-manager\.orders.*)$'
rabbitmqctl set_topic_permissions -p <vhost> file-manager events '^file-manager\.' '^file-manager\.'
```

A requester needs, in turn, the right to publish the routing keys of the orders it sends, such as `file-manager.issue_read_grant`, `file-manager.revoke_read_grant`, `file-manager.store_attachment` and `file-manager.read_attachment`. Permissions on the broker limit who may publish; signatures prove who did, even when a user has more rights than it should.
