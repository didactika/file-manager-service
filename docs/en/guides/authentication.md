---
title: Authentication
summary: How to create service keys with their scopes and libraries, rotate, expire and revoke them, accept the tokens of an identity provider, and check that a credential works.
order: 10
---

Every call to the API carries a credential in the header `Authorization: Bearer <credential>`: a service key, or a JWT of an identity provider the service trusts. This guide creates and manages both. [Security](page:concepts/security) explains how they are checked.

## Create a service key

1. Run the `keys` command of the image. With Docker Compose, from `etc/compose`:

   ```bash
   docker compose run --rm --no-deps --entrypoint node api dist/main.keys.js \
     --id ingest --scopes files:read,files:write,grants:create \
     --libraries s3/media-example,bunny-stream --expires 2027-12-31T00:00:00Z
   ```

   Outside Compose, `docker run --rm ghcr.io/didactika/file-manager-service:1.0.0 node dist/main.keys.js` with the same options, or `node dist/main.keys.js` from a built copy.

   | Option | Meaning |
   |---|---|
   | `--id` | Required. The name of the key: a letter or digit, then letters, digits, `_` and `-`, up to 64 characters. It is part of the key and names its caller in the audit log as `key:<id>` |
   | `--scopes` | Required. The scopes, separated by commas. An unknown scope is refused |
   | `--libraries` | Optional. The libraries the key may see, separated by commas: `<provider>/<external id>` for one library, `<provider>` for every library of a provider; `*`, every library, by default |
   | `--expires` | Optional. A date, or a date and time with `Z` or an offset, in ISO 8601, after which the key stops working |

   The command writes nothing anywhere; it only prints:

   ```text
   Key (shown once, give it to whoever will use it):
   fmk_ingest.4mY2c1nqvO0ZrR8xJ7wq3d0Q5f9JpX2aB6kLmN1sT8u

   Entry for AUTH_KEYS_FILE:
   {
     "id": "ingest",
     "hash": "$argon2id$v=19$m=19456,t=2,p=1$…",
     "scopes": ["files:read", "files:write", "grants:create"],
     "libraries": ["s3/media-example", "bunny-stream"],
     "expires_at": "2027-12-31T00:00:00.000Z"
   }
   ```

2. Give the key to whoever will use it, through a channel you trust. It is not stored anywhere and cannot be shown again.
3. Add the entry to the keys file (`AUTH_KEYS_FILE`), inside the list `keys`:

   ```json
   {
     "keys": [
       { "id": "admin", "hash": "$argon2id$…", "scopes": ["files:read", "libraries:admin", "operations:read"], "libraries": "*" },
       {
         "id": "ingest",
         "hash": "$argon2id$v=19$m=19456,t=2,p=1$…",
         "scopes": ["files:read", "files:write", "grants:create"],
         "libraries": ["s3/media-example", "bunny-stream"],
         "expires_at": "2027-12-31T00:00:00.000Z"
       }
     ]
   }
   ```

4. Wait up to `AUTH_KEYS_RELOAD_SECONDS` (30 seconds): the API reads the file again when it changes, without a restart. Its log says `Loaded 2 service keys`.

If the file is not valid, for example an entry without `libraries`, the whole file is refused (`The keys file could not be read; the previous keys stay`) and the keys loaded before stay in use.

### The fields of an entry

| Field | Required | Meaning |
|---|---|---|
| `id` | Yes | The name of the key, as given to `--id`. Unique in the file |
| `hash` | Yes | The Argon2id fingerprint printed by the command; it starts with `$argon2id$` |
| `scopes` | Yes | At least one scope |
| `libraries` | Yes | `"*"`, or a list of `<provider>/<external id>` (one library) and `<provider>` (every library of that provider) |
| `expires_at` | No | An ISO 8601 date with a time zone, or `null` |
| `disabled` | No | `true` turns the key off without removing it |

No other field is accepted.

### Choose the scopes and libraries

Give each caller only what it needs:

| Caller | Scopes | Libraries |
|---|---|---|
| An application that uploads and shares files | `files:read`, `files:write`, `grants:create` | The libraries it works with |
| An application that also deletes | add `files:delete` | The same |
| A process that writes captions or thumbnails | `files:read`, `attachments:write` | The same |
| An operator who registers libraries and sets credentials | `libraries:admin`, `files:read` | `"*"`, or the libraries it manages |
| Monitoring | `operations:read` | Any; the queue and metrics are not per library |

To register a library, the key must see it: `<provider>/<external id>` or its provider in `libraries`, or `"*"`.

## Rotate a key

1. Create a new key with another `--id`, such as `ingest-2027`, and add its entry next to the old one.
2. Give the new key to the caller and wait until it uses it. The audit log (`operations.audit_log`, column `subject`) shows which key each request used.
3. Remove the old entry, or set `"disabled": true` in it.

Both keys work while both entries are in the file, so the caller never stops.

## Revoke a key

Remove its entry from the file, or set `"disabled": true`. The change takes effect when the API reads the file again, within `AUTH_KEYS_RELOAD_SECONDS`; reading it also forgets every key remembered as checked. A key whose `expires_at` has passed stops working by itself.

If the file is broken when it is read, the API keeps the keys it had and logs an error: check the log after every change.

## Accept tokens of an identity provider

Set, in the API:

| Variable | Example | Meaning |
|---|---|---|
| `AUTH_JWT_ISSUER` | `https://login.example.org/` | The `iss` the tokens must carry |
| `AUTH_JWT_AUDIENCE` | `file-manager` | The `aud` they must carry. Required with an issuer |
| `AUTH_JWT_JWKS_URL` | `https://login.example.org/.well-known/jwks.json` | Where the public keys of the issuer are published |
| `AUTH_JWT_PUBLIC_KEY_FILE` | `/run/secrets/file-manager/issuer.pem` | Instead of the JWKS address: a file with a JWKS document or one PEM public key |
| `AUTH_JWT_ALGORITHMS` | `RS256,PS256,ES256,EdDSA` | The signature algorithms accepted. With a PEM file, the first one is used to read the key |
| `AUTH_JWT_SCOPE_CLAIM` | `scope` | The claim that holds the scopes |
| `AUTH_JWT_LIBRARIES_CLAIM` | `libraries` | The claim that holds the libraries |

The issuer must put in each token `sub`, `exp`, the scopes and the libraries:

```json
{
  "iss": "https://login.example.org/",
  "aud": "file-manager",
  "sub": "course-catalogue",
  "exp": 1797073200,
  "scope": "files:read grants:create",
  "libraries": ["s3/media-example"]
}
```

The scopes may be text separated by spaces or a list; the libraries a list or `"*"`. A token without the claim of libraries sees no library. Its caller appears in the audit log as `token:<sub>`. Keys of a JWKS address are cached and refreshed by the service; a PEM file is read once, at the first token.

Service keys and tokens work together: set `AUTH_KEYS_FILE` and `AUTH_JWT_ISSUER` both. At least one of them is required, or the API refuses to start.

## Check a credential

```bash
curl -i -H "authorization: Bearer fmk_ingest.…" https://files.example.org/v1/libraries
```

| Answer | Meaning |
|---|---|
| `200` and the libraries the credential sees | It works |
| `200` and an empty list | It works, but sees no registered library: check `libraries` |
| `401 unauthorized` | The key is unknown, wrong, expired or disabled, the keys file was refused, or the token does not pass its checks |
| `403 insufficient_scope` | It works but lacks `files:read`; `detail` names the scope |

Every `401` and `403` is written to the audit log with the route.
