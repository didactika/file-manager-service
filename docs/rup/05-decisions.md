# Decisions

| Id | Decision | Alternatives | Why |
|---|---|---|---|
| DEC-1 | One core with base classes, one module per provider | One class per provider written from scratch; a third-party abstraction | The behaviour is the same everywhere and a new provider is a small class that passes one suite |
| DEC-2 | Content straight to the provider; through the service only when it cannot sign, as a stream | Always through the service | Disk, memory and bandwidth of the service stay flat whatever the files weigh |
| DEC-3 | The service keeps its own record of each file | Ask the provider every time | Own `uuid`, the same listing and filters for every provider, no provider call per read |
| DEC-4 | Synchronisation only on demand, page by page, one transaction per page | A periodic synchronisation | What the service creates is recorded as it is created; a periodic one would spend calls finding nothing |
| DEC-5 | Read grants: a token of the service that redirects to a short-lived provider address | Hand out provider addresses | Grants expire, count uses and can be revoked; provider addresses never travel in events |
| DEC-6 | Credentials encrypted with an external master key, or references to mounted secrets; write-only | Plain columns; an external vault only | Safe by default with nothing else to run, and ready for a platform's secret store |
| DEC-7 | Service keys as Argon2id fingerprints in a file reloaded on change, plus JWTs of a trusted issuer | Static tokens in a variable | Rotation without restart, scopes per action and library, no secret in the environment |
| DEC-8 | Facts through a transactional outbox and a separate publisher | Publish from the request | A fact is published if and only if its change was saved, even if the broker is down |
| DEC-9 | Events carry only identity and what changed, never content | Full records in every event | Light messages; content is read with a grant when needed |
| DEC-10 | Background work on a PostgreSQL queue | Broker queues | Survives restarts, deduplicates, and needs no broker to work |
| DEC-11 | Extension modules loaded by configuration | Forks | A deployment adds its own routes without touching the files of the core |
| DEC-12 | Contracts in `docs/api`, checked by the tests both ways | Contracts generated from decorators | The contract carries examples and prose a decorator cannot, and the tests keep it honest |
| DEC-13 | No screen prototypes | Draw them | The service has no user interface; its interface is its contracts |
