# Use cases

```plantuml
@startuml
left to right direction
skinparam packageStyle rectangle
actor "Application" as app
actor "Operator" as op
actor "Other system" as other
actor "Provider" as provider

rectangle "file-manager-service" {
  usecase "Register a library\nand its credentials" as UC1
  usecase "Upload a file" as UC2
  usecase "Find, change and delete files\n(one by one and in batches)" as UC3
  usecase "Share a file\nwith a read grant" as UC4
  usecase "Keep attachments" as UC5
  usecase "Synchronise a library" as UC6
  usecase "Receive a provider notice" as UC7
  usecase "Operate the service" as UC8
}

op --> UC1
app --> UC2
app --> UC3
app --> UC4
app --> UC5
op --> UC6
provider --> UC7
other --> UC4
op --> UC8
@enduml
```

| Id | Use case | Actor | Rules |
|---|---|---|---|
| UC-1 | Register a library and set its credentials | Operator | The provider must be turned on; settings are validated by its module; credentials are checked against the provider before they are kept, and never returned |
| UC-2 | Upload a file | Application | The grant expires; the content goes straight to the provider when it can sign; a file becomes available only when the provider has the content |
| UC-3 | Find, change and delete files | Application | Only libraries the identity may see; a change publishes only what changed; batches over 100 become a task |
| UC-4 | Share a file with a read grant | Application, other system | Only an available file; the token is kept as a fingerprint; expiry, uses and revocation are checked in one statement |
| UC-5 | Keep attachments | Application | Conditional writes; a batch reports each item; content at the provider, the service keeps the sheet |
| UC-6 | Synchronise a library | Operator | On demand only; adopts unknown files; publishes only real differences; never brings back a deleted file |
| UC-7 | Receive a provider notice | Provider | Signed; a hint only: the state is read from the provider before anything is published |
| UC-8 | Operate the service | Operator | Queue, metrics and health without content; failed jobs publish `notification_generated` |

## Business rules

| Id | Rule |
|---|---|
| BR-1 | Every identifier that is a uuid is called `uuid`; no internal database identifier leaves the service |
| BR-2 | A library an identity may not see answers as if it did not exist |
| BR-3 | No message and no answer carries a credential of a provider; the only provider address the API returns is an upload grant, and a read grant redirects to one that lives a few minutes |
| BR-4 | Every change publishes its fact in the same transaction, or neither happens |
| BR-5 | A pending file whose content has not arrived is not a deleted file |
| BR-6 | Languages are BCP 47 tags, the main one first; metadata are at most 64 pairs and 4 KiB |
