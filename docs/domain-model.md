# Domain Model

## 1. Overview

The domain model describes the main concepts, entities, relationships, and business rules of Vault.

It represents the application's business structure independently of its database implementation.

## 2. Core Entities

### User

Represents an individual account in the system.

Responsibilities:

- Identifying the account owner by a verified email.
- Holding authentication data (server-side hash of authKey).
- Holding the wrapped vault key (encrypted userKey) and KDF metadata.
- Holding the optional Master Password hint.
- Owning a vault and registered devices.

### EmailVerification

Represents a pending, single-use verification of an email address.

Purposes:

- Registration.
- Email change.

Responsibilities:

- Proving control of an email before an account is created or changed.
- Expiring and being consumed exactly once.

### Vault

Represents the collection of encrypted data belonging to a user.

Responsibilities:

- Belonging to a specific user.
- Organizing vault items.

### VaultItem

Represents an individual item stored inside a vault.

Initial item types:

- Credential
- SecureNote
- Card

The complete item content is encrypted on the client.

### Credential

Represents login information for a website or service.

Fields before encryption:

- Title
- Username
- Password
- Website URL
- Notes

### SecureNote

Represents a private text-based note.

### Card

Represents payment card information.

### Device

Represents a device associated with a user account.

Responsibilities:

- Identifying registered devices.
- Supporting device management.
- Allowing users to revoke device access.

### RefreshToken

Represents a refresh token associated with an authenticated device or session.

Responsibilities:

- Renewing access tokens.
- Supporting token rotation and reuse detection.
- Tracking expiration and revocation.

### AuditLog

Represents a record of relevant account and security events.

## 3. Session States

A client session is always in one of three states. These are client-side concepts and are not stored as entities.

| State      | Meaning                                               |
| ---------- | ----------------------------------------------------- |
| Logged out | No tokens and no keys                                 |
| Locked     | Tokens valid, userKey erased from memory              |
| Unlocked   | Tokens valid, userKey available in memory             |

## 4. Entity Relationships

```text
EmailVerification   (independent until the user exists)

User
 |
 | 1:1
 |
 +---------- Vault
 |             |
 |             | 1:N
 |             |
 |             +---------- VaultItem
 |                            |
 |                            +-- Credential
 |                            +-- SecureNote
 |                            +-- Card
 |
 +---------- Device
 |
 +---------- RefreshToken
 |
 +---------- AuditLog
```

## 5. Relationship Definitions

| Relationship        | Type                   |
| ------------------- | ---------------------- |
| User → Vault        | One-to-One (initially) |
| Vault → VaultItem   | One-to-Many            |
| User → Device       | One-to-Many            |
| User → RefreshToken | One-to-Many            |
| User → AuditLog     | One-to-Many            |

Credential, SecureNote, and Card are conceptual item types belonging to VaultItem. They do not require separate database tables.

## 6. Business Rules

- An account is created only after its email has been verified.
- Email addresses are unique.
- Every vault must have an owner.
- A user can only access their own vault.
- Every vault item must belong to a valid vault.
- A vault item cannot be accessed through another user's vault.
- Sensitive item content must be encrypted before reaching the backend.
- The backend never receives the Master Password or any key that decrypts vault data.
- Sensitive account operations require the Master Password to be provided again.
- Revoked refresh tokens must not be accepted.
- Reuse of a rotated refresh token revokes its whole token family.
- Device access must be revocable.

## 7. Vault Item Representation

Before encryption, a credential item has the following structure:

```json
{
  "type": "credential",
  "title": "GitHub",
  "data": {
    "username": "example-user",
    "password": "example-password",
    "url": "https://github.com"
  }
}
```

A secure note has a different structure:

```json
{
  "type": "secure-note",
  "title": "Private Notes",
  "data": {
    "content": "Private information"
  }
}
```

The complete object is encrypted on the client with the userKey. The backend does not interpret its sensitive fields.

## 8. Domain Model vs. Database Schema

The domain model describes business concepts and their relationships.

The database schema defines how those concepts are physically stored, including:

- Tables and columns.
- Data types.
- Primary and foreign keys.
- Constraints and indexes.

The database design is documented separately in `database-schema.md`.

## 9. Current Status

This is a conceptual domain model. Entities, relationships, and business rules may be refined as the application develops.
