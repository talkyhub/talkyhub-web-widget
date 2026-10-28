# Identifying signed-in users

For embedding the widget inside your own app — a support panel for users who are already
logged in, where asking for a name and email they've already given you is pure friction.

> **Status.** Widget side is shipped. API side is **implemented** in threadhub-api (identity secret +
> constant-time HMAC verify on `POST /session`, `identity` in the response, `IdentityRequired`, and the
> reveal/rotate admin endpoints). The [API contract](#api-contract-threadhub-api) below documents what it does.

## Two tiers, and the difference is a security boundary

| | You pass | What it does | Trusted |
|---|---|---|---|
| **Prefill** | `name`, `email`, `phone`, `attributes` | Fills the pre-chat form (or skips it, see below) and labels the contact. | No |
| **Identity** | `identifier` + `identifier_hash` | Same contact and same conversation on every device the user signs in from. | Once the hash verifies |

Anything in a web page can be edited from devtools, so:

- **Prefill is a label, never a key.** The API resolves a visitor by the browser's own
  `source_id` only (`ContactResolver.FindAsync`). An email you pass can't find someone else's
  contact or open their history; the worst a visitor can do is mislabel *their own* chat.
- **An identifier is only trusted with a valid hash.** If the API keyed contacts on a raw
  `identifier`, anyone could run `TalkyHub.setUser({ identifier: '42' })` in the console and
  read user 42's support thread. The hash proves your backend issued that identifier.

### Prefill without hashing

An app that knows its user but cannot compute an HMAC — no backend to sign with, or not yet —
can pass the details alone. The pre-chat form then appears with every field filled in, and the
visitor confirms with a single click instead of typing anything:

```js
window.talkyhubSettings = { token: 'wgt_…', apiBase: '…', user: { name, email, phone } }
```

This is deliberately *not* the same as skipping the form. Verified details are already known to
the API, so asking again would be pure friction. Unverified details are a claim the page made
about itself — the API will not key a contact on them — so the visitor gets to see what is about
to be sent on their behalf, and to correct it. Their edit wins; the page's claim does not
silently overwrite it.

What it does not buy you is continuity: without a verified identifier, a returning visitor on
another device is a new visitor. Prefill removes typing, identity removes re-introduction.

### Custom fields

`attributes` answers the inbox's own pre-chat fields (the ones the admin added after name, email
and phone), keyed by the field's key:

```js
TalkyHub.setUser({
  name: me.name,
  email: me.email,
  attributes: { project: me.company, plan: 'Бизнес', consent: true },
})
```

Values go through the same checks as the form: a number for a `number` field, one of the options
for a `list`, `true`/`false` for a `checkbox`, `yyyy-MM-dd` for a `date`. A value that doesn't fit
is dropped with a console warning, and so is a key that isn't on this inbox's form. Neither is
sent. The API only accepts keys that are on the form anyway, and like name/email/phone, an
unverified answer only fills a value the contact doesn't have yet.

### Skipping the form without a hash

An app whose users are signed in, but which can't sign an identifier yet, can still spare them
the form. Add `skipPreChat: true`:

```js
TalkyHub.setUser({ name, email, attributes: { project: 'Клиника', consent: true }, skipPreChat: true })
```

The form is then skipped whenever these details answer every **required** field, which is what
a verified user gets anyway. If a required one is missing or invalid, the form appears pre-filled,
as without the flag. Optional fields you leave out are simply not asked.

This changes friction, not trust. The details still reach the API as prefill: they label the
contact and never select one, so a visitor who sets `skipPreChat` from devtools only skips their
own form. Use it where your page already knows who the user is (a dashboard, a personal account),
not on a public page.

To have the widget **ask** instead, which is the right call when the visitor should check what
is sent on their behalf, leave the flag out.

## Host integration

### At boot, when you render the page for a signed-in user

```html
<script>
  window.talkyhubSettings = {
    token: 'wgt_…',
    apiBase: 'https://api.talkyhub.ru',
    user: {
      identifier: 'user-42',            // your stable user id
      identifier_hash: '9f86d081…',     // computed on your server, see below
      name: 'Айгиз Искужин',
      email: 'aigiz@example.com',
      phone: '+7 999 123-45-67',
      attributes: { project: 'Клиника' }, // answers to the inbox's custom fields
    },
  };
</script>
<script async src="https://cdn.talkyhub.ru/widget/v1/loader.js"></script>
```

Prefer this for in-app use. The identity is known before the widget chooses between the form
and a session, so a signed-in user never sees the form flash or opens an anonymous session
first. All fields are optional — pass what you have.

`user: null` is an explicit "nobody is signed in": an identified session left on this browser
is discarded. Leaving `user` out means you aren't managing identity.

### At runtime, for login and logout in a single-page app

```js
// once your auth resolves
window.TalkyHub.setUser({ identifier: me.id, identifier_hash, name: me.name, email: me.email })

// on logout — required on any device more than one person uses
window.TalkyHub.reset()
```

`window.TalkyHub` exists as soon as the loader script has run; calls made before the widget
finishes mounting are queued and replayed. For code that can run before the script has loaded
at all, use `talkyhubSettings.user`, or wait for the event:

```js
window.addEventListener('talkyhub:ready', () => window.TalkyHub.setUser(user))
```

`setUser` is safe to call repeatedly, from a React effect on every render say: the same user
with the same details is a no-op.

### Computing `identifier_hash` on your server

HMAC-SHA256 over the identifier, keyed with the inbox's **identity secret**, as lowercase hex.
Encoding mismatches are the usual integration bug, so exactly:

- **key**: the UTF-8 bytes of the secret string
- **message**: the UTF-8 bytes of the identifier, exactly as passed to the widget
- **output**: 64 lowercase hex characters

```js
// Node
import { createHmac } from 'node:crypto'
const identifier_hash = createHmac('sha256', process.env.TALKYHUB_IDENTITY_SECRET)
  .update(String(user.id))
  .digest('hex')
```

```csharp
// .NET 9+
var identifierHash = Convert.ToHexStringLower(
    HMACSHA256.HashData(Encoding.UTF8.GetBytes(identitySecret), Encoding.UTF8.GetBytes(userId)));
```

```php
// PHP
$identifierHash = hash_hmac('sha256', (string) $user->id, $identitySecret);
```

```python
# Python
identifier_hash = hmac.new(secret.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
```

**The secret never goes to the browser.** Whoever holds it can sign any identifier and read any
of your users' support threads. Keep it in a server-side environment variable, and rotate it if
it leaks.

## What the widget does

| Situation | Behaviour |
|---|---|
| **Verified** user (identifier + hash), every **required** field supplied | Form skipped entirely; optional custom fields left out are not asked. |
| **Verified** user, a required field missing | Form shows only the fields not supplied. |
| **Unverified** prefill (no hash) | Form shows **every** configured field, pre-filled and editable. One click on *Start chat* and they are through. |
| **Unverified** with `skipPreChat: true`, every required field supplied | Form skipped, as for a verified user. |
| **Unverified** with `skipPreChat: true`, a required field missing | Form shows every field, pre-filled, as without the flag. |
| `setUser` while the form is open | If the new details let it be skipped (above), it closes and the visitor goes straight to the chat. |
| Visitor edits a pre-filled value | Their correction wins over what the page claimed. |
| A supplied field fails validation | Dropped with a console warning, and the form asks for it. Prefill is not a way around validation. |
| An `attributes` key that isn't on this inbox's form | Dropped with a console warning; never sent. |
| `identifier_hash` isn't 64 hex characters, or has no `identifier` | Dropped with a warning. It could never verify, so it isn't sent to earn a guaranteed 401. |
| `setUser` after the session started | Details re-posted to `/session`. If a verified identity resolves to a different conversation (the user's thread from another device), the widget switches to it: history replaced, stream re-ticketed. |
| A **different** `identifier` than this browser's session belongs to | Treated as a user switch: visitor session wiped, panel closed, started fresh as the new user. |
| Anonymous → identified | Not a switch. The anonymous thread is **not** merged into the account; on a shared device it may be someone else's. |
| `reset()` or `setUser(null)` | New `source_id`, no conversation, no identifier; panel closed. |
| `/session` returns 401 while an identifier was sent | `console.error` saying the hash was rejected. The widget does **not** quietly fall back to anonymous, which would hide a broken integration. |

Kept in `localStorage` under `talkyhub:session:{token}`: `sourceId`, `conversationId`,
`identifier` (only to detect a user switch), and the message ids `seenId`/`dismissedId` for the
new-message card. Nothing from `setUser` beyond the identifier: no name, email, phone or
`attributes`, which travel with the first message instead. No personal data — the server holds
the contact, keyed to `sourceId` — and no credential: **`identifier_hash` is never persisted**
and neither is the session token, which is fetched fresh on every load and kept in memory.

## API contract (threadhub-api)

### Inbox configuration

| Field | Notes |
|---|---|
| `IdentitySecret` | 32 random bytes, stored encrypted. Unlike the public `Token`, this **is** a secret. Generated for every WebChat inbox, existing rows included. Readable by admins through an authenticated endpoint, rotatable, and **never** serialised into `GET /config`. |
| `IdentityRequired` | `bool`, default `false`. When `true`, only verified users can open a session — for an in-app-only inbox. |

### `POST /api/v1/widget/{token}/session`

New optional request fields:

```json
{
  "source_id": "src_…",
  "contact": { "name": "…", "email": "…", "phone": "…" },
  "identifier": "user-42",
  "identifier_hash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
}
```

| `identifier` | `identifier_hash` | `IdentityRequired` | Result |
|---|---|---|---|
| absent | — | `false` | Anonymous. Resolve by `source_id`, as today. `identity: "anonymous"` |
| absent | — | `true` | **401** |
| present | valid | either | **Verified.** Resolve by the derived source id below. `identity: "verified"` |
| present | present, invalid | either | **401.** Never downgrade to anonymous. |
| present | absent | `false` | `identifier` **ignored entirely**: not stored, not used for lookup. Resolve by `source_id`. `identity: "unverified"` |
| present | absent | `true` | **401** |

Reserve 401 on this endpoint for identity failures; the widget relies on it to report a bad
hash. Origin stays 403 and an unknown token stays 404.

Verify in constant time. Chatwoot's `valid_hmac?` compares with `==`, which leaks timing:

```csharp
static bool VerifyIdentity(string secret, string identifier, string? hashHex)
{
    if (hashHex is not { Length: 64 }) return false;
    byte[] supplied;
    try { supplied = Convert.FromHexString(hashHex); }
    catch (FormatException) { return false; }
    var expected = HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(identifier));
    return CryptographicOperations.FixedTimeEquals(expected, supplied);
}
```

Cap `identifier` at 256 characters before hashing.

### Resolving a verified user

- **Source id = `uid:{identifier}`**, derived server-side; the request's `source_id` is ignored
  for resolution. Every device the user signs in from reaches the same `ContactInbox`, so
  `ConversationResolutionService` returns the same open conversation and its history. The
  `uid:` prefix can't collide with browser ids (`src_…`).
- **Issue the session token with the derived source id.** The rollover in
  `PostWidgetMessageEndpoint` (c2e4488) re-issues from `session.SourceId`, so this keeps a
  rolled-over conversation on the verified contact.
- Mark the `ContactInbox` verified, so agents can tell a verified contact from a self-described one.

### Contact attributes

`ContactResolver` only writes `name`/`email`/`phone` when it **creates** a contact. A returning
visitor's details are silently dropped, so prefill never reaches a contact first seen
anonymously. Proposed:

| Identity | Rule |
|---|---|
| Verified | **Overwrite** each supplied non-empty field. The host's record of its own user is authoritative. |
| Unverified or anonymous | **Fill empty fields only**, treating the placeholder name `Посетитель` as empty. Never overwrite: an agent's correction shouldn't be undoable from devtools. |

### Response

Add an optional `identity: "verified" | "unverified" | "anonymous"`. The widget warns when it
sent an identifier and gets back anything but `verified`. In optional mode that warning is the
only symptom of a wrong hash.

### Tests worth having

- Invalid hash, malformed hex, and a valid hash for a *different* identifier all return 401.
- **Impersonation:** with `IdentityRequired=false`, two browsers sending the same identifier
  without a hash get two **different** contacts.
- A verified identity from two different `source_id`s gets the same conversation and history.
- Verified overwrites a set name; unverified fills an empty one but leaves a set one alone.
- `GET /config` never contains the secret.
- A rollover after verification stays on the verified contact.
