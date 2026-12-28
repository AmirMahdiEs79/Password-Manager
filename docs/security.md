# Security Architecture & Threat Model

## 1. Security Objectives

Security is a core design requirement of Vault.

The main objectives are:

- Protecting the Master Password and every key derived from it.
- Protecting the vault encryption key (userKey).
- Preventing unauthorized access to vault data.
- Maintaining isolation between user accounts.
- Ensuring the backend never has access to plaintext vault data.

The project follows a defense-in-depth approach.

## 2. Zero-Knowledge-Oriented Architecture

Vault aims to follow a zero-knowledge-oriented architecture, modeled on Bitwarden's design.

A single Master Password is used for both account authentication and vault encryption. Two independent keys are derived from it in the browser. One is sent to the backend for authentication. The other never leaves the browser.

```text
Browser
  |
  | Plaintext vault data + keys
  v
Crypto Engine
  |
  | Encryption
  v
Encrypted Payload
  |
  | HTTPS
  v
Backend
  |
  | Store ciphertext
  v
Database
```

The backend stores and manages encrypted vault data without access to its plaintext or to any encryption key.

HTTPS protects data in transit. Client-side encryption protects the contents from the backend and the database.

## 3. Security Boundaries

The system has three primary trust zones.

### 3.1 Client Trust Zone: Browser

The browser handles:

- Plaintext vault data.
- The Master Password during login, unlock, and sensitive operations.
- masterKey, authKey, KEK, and userKey.
- All encryption and decryption.

The browser must be treated as a potentially vulnerable environment because of XSS, malicious extensions, and compromised devices.

### 3.2 Server Trust Zone: Backend

The backend handles:

- Email verification.
- Authentication (verification of authKey) and token issuance.
- Authorization.
- Business logic.
- Encrypted vault payloads.

The backend must never receive the Master Password, masterKey, KEK, userKey, or plaintext vault contents.

All client-provided data must be treated as untrusted and validated.

### 3.3 Database Trust Zone: PostgreSQL

The database stores:

- User account records, including the server-side hash of authKey.
- Encrypted userKey and KDF metadata.
- Encrypted vault items.
- Email verification records.
- Refresh token records (hashed).
- Device records.
- Audit logs.

Database access must be restricted to authorized backend operations.

### Trust Boundary Diagram

```text
+-----------------------------+
|       Client Trust Zone     |
|                             |
| Browser                     |
| - Master Password           |
| - masterKey / KEK / userKey |
| - Plaintext Vault Data      |
| - Crypto Engine             |
+--------------+--------------+
               |
        Trust Boundary
   HTTPS: authKey, ciphertext, tokens
               |
+--------------v--------------+
|       Server Trust Zone     |
|                             |
| Backend                     |
| - Email verification        |
| - Authentication            |
| - Authorization             |
| - Encrypted Payloads        |
+--------------+--------------+
               |
       Database Boundary
               |
+--------------v--------------+
|       Database Zone         |
|                             |
| PostgreSQL                  |
| - authKey hash              |
| - Encrypted userKey         |
| - Encrypted Vault Items     |
| - Token / Device records    |
+-----------------------------+
```

## 4. Threat Modeling

### 4.1 Protected Assets

- Master Password.
- masterKey, KEK, and userKey.
- Plaintext vault contents.
- authKey in transit.
- Access and refresh tokens.
- Email verification tokens.
- User account data.

### 4.2 Potential Threats

| Threat                  | Potential Impact                                 | Planned Mitigation                                              |
| ----------------------- | ------------------------------------------------ | --------------------------------------------------------------- |
| XSS                     | Access to plaintext or cryptographic operations  | CSP, safe DOM handling, dependency control                      |
| CSRF                    | Unauthorized authenticated requests              | SameSite cookies, CSRF tokens, Origin validation                |
| Brute force on login    | Password guessing against the API                | Argon2id, rate limiting per email and IP, temporary lockouts    |
| Offline brute force     | Guessing the password from a stolen database     | Argon2id on the client, second server-side hash of authKey      |
| Token theft             | Account impersonation                            | Short-lived access tokens, rotation, reuse detection, revocation |
| Unauthorized API access | Access to another user's data                    | Server-side authorization and ownership checks                  |
| Database compromise     | Exposure of stored information                   | Client-side encryption, restricted database access              |
| Device compromise       | Exposure of decrypted data                       | Auto-lock, key held only in memory, short key lifetime          |
| Account enumeration     | Discovering which emails are registered          | Uniform responses, deterministic fake prelogin data             |
| Email link abuse        | Hijacked registration or email change            | Single-use hashed tokens, short expiry, rate limiting           |
| Hint abuse              | Leaking hints or flooding a user with emails     | Uniform response, rate limiting, hint length limit              |
| Ciphertext swapping     | Server moves ciphertext between items            | AES-GCM with item-bound AAD                                     |
| Supply chain attack     | Malicious code execution                         | Dependency auditing and controlled updates                      |
| Replay attack           | Reuse of previously valid operations             | Token rotation, expiration, operation-specific protections      |

### 4.3 STRIDE Threat Classification

| Category               | Meaning                           | Example                               |
| ---------------------- | --------------------------------- | ------------------------------------- |
| Spoofing               | Identity impersonation            | Stolen access token                   |
| Tampering              | Unauthorized data modification    | Modifying a vault item                |
| Repudiation            | Denying an action                 | Denying a sensitive account operation |
| Information Disclosure | Unauthorized information exposure | Database data exposure                |
| Denial of Service      | Making a service unavailable      | Excessive API requests                |
| Elevation of Privilege | Gaining unauthorized permissions  | Accessing another user's vault        |

### 4.4 Example Threat Analysis

**Threat: Unauthorized Vault Access**

Scenario:

An authenticated user attempts to access a vault belonging to another user.

Potential impact:

Unauthorized access to another user's encrypted data.

Planned controls:

- Validate the authenticated user on every protected request.
- Derive vault ownership from the authenticated token, never from request input.
- Verify resource ownership in the backend.
- Apply authorization checks in the service layer.

## 5. Cryptographic Design

### 5.1 Primitives

| Component            | Choice                      | Where it runs             |
| -------------------- | --------------------------- | ------------------------- |
| Password KDF         | Argon2id                    | Browser (WASM library)    |
| Key separation       | HKDF-SHA256                 | Browser (Web Crypto API)  |
| Symmetric encryption | AES-256-GCM                 | Browser (Web Crypto API)  |
| Random generation    | `crypto.getRandomValues`    | Browser                   |
| Server-side hash     | Argon2id (server parameters) | Backend                  |

The Web Crypto API does not implement Argon2id. A WebAssembly Argon2id implementation is required in the browser.

### 5.2 Key Hierarchy

```text
Master Password + kdf_salt
          |
          v
       Argon2id
          |
          v
      masterKey (32 bytes)
        /      \
   HKDF          HKDF
 info=auth      info=enc
     |             |
     v             v
  authKey         KEK
 (sent to      (browser only)
  server)          |
                   v
          AES-256-GCM unwrap
                   |
                   v
         userKey (32 bytes, random)
                   |
                   v
          AES-256-GCM encrypt / decrypt
                   |
                   v
             Vault item payloads
```

- Master Password: the only secret the user memorizes. Never stored or transmitted.
- kdf_salt: a random 16-byte value generated at registration and stored in `users`.
- masterKey: output of Argon2id. Used only to derive authKey and KEK. Never stored.
- authKey: proves knowledge of the Master Password to the server.
- KEK (Key Encryption Key): wraps and unwraps userKey. Never leaves the browser.
- userKey (DEK, Data Encryption Key): random key that encrypts all vault items. Stored only in wrapped form (`encrypted_user_key`).

### 5.3 Parameters

| Item                   | Value                                                          |
| ---------------------- | -------------------------------------------------------------- |
| Password encoding      | Unicode NFKC normalization, then UTF-8                         |
| Argon2id (default)     | memory 64 MiB, iterations 3, parallelism 4, output 32 bytes    |
| HKDF hash              | SHA-256, empty salt                                            |
| HKDF info (authKey)    | `vault/auth/v1`                                                |
| HKDF info (KEK)        | `vault/kek/v1`                                                 |
| userKey                | 32 random bytes                                                |
| AES-GCM IV             | 12 random bytes, new for every encryption                      |
| AES-GCM tag            | 128 bits                                                       |
| Ciphertext encoding    | `base64(iv ‖ ciphertext ‖ tag)`                                |
| AAD (wrapped userKey)  | `vault/userkey/v1`                                             |
| AAD (vault item)       | `vault/item/v1 ‖ itemId ‖ cryptoVersion`                       |

KDF parameters are stored per user in `users.kdf_params` so they can be raised later without breaking existing accounts.

### 5.4 Data Visibility

| Data                    | Browser | Server | Database       |
| ----------------------- | ------- | ------ | -------------- |
| Master Password         | Yes     | No     | No             |
| masterKey               | Yes     | No     | No             |
| KEK                     | Yes     | No     | No             |
| authKey                 | Yes     | In transit only | Hash only |
| userKey (plaintext)     | Memory only | No | No             |
| encrypted_user_key      | Yes     | Yes    | Yes            |
| Vault items (plaintext) | Memory only | No | No             |
| Vault items (encrypted) | Yes     | Yes    | Yes            |
| Master Password hint    | Yes     | Yes    | Yes (plaintext) |

### 5.5 Versioning

`crypto_version` is stored on the user and on each vault item. It identifies the algorithms and parameters used so that future migrations can be performed client-side.

## 6. Account and Session Flows

### 6.1 Registration

1. The user submits an email. The backend creates a random single-use token, stores only its hash with an expiry, and emails a link. The response is identical whether or not the email is already registered.
2. The user opens the link and chooses a Master Password, confirmation, and an optional hint.
3. The browser generates `kdf_salt`, derives masterKey, authKey, and KEK, generates a random userKey, and wraps it into `encrypted_user_key`.
4. The browser sends the token, email, authKey, kdf_salt, kdf_params, encrypted_user_key, hint, and crypto_version.
5. The backend validates and consumes the token, hashes authKey again with Argon2id and a server-side salt, and creates the user and vault in one transaction.
6. An audit event is written.

### 6.2 Login

1. The browser requests `prelogin` with the email and receives `kdf_salt` and `kdf_params`. For unknown emails the backend returns deterministic fake values derived with a server secret.
2. The browser derives authKey and KEK from the Master Password.
3. The browser sends the email, authKey, and device information.
4. The backend applies rate limiting, verifies authKey against the stored hash in constant time, registers or updates the device, and issues an access token and a refresh token.
5. The response includes `encrypted_user_key`, `kdf_salt`, `kdf_params`, and `crypto_version`.
6. The browser unwraps userKey with KEK and keeps it only in memory.

### 6.3 Lock and Unlock

The application has three session states.

| State      | Tokens | userKey in memory | Needs to unlock                        |
| ---------- | ------ | ----------------- | -------------------------------------- |
| Logged out | None   | No                | Full login                             |
| Locked     | Valid  | No                | Master Password only                   |
| Unlocked   | Valid  | Yes               | Nothing                                |

- Locking is a client-side operation. The key material is discarded from memory and the Crypto Engine is reset.
- Unlocking is local. The browser derives KEK again and attempts to unwrap `encrypted_user_key`. A failed AES-GCM authentication means the Master Password is wrong.
- A page reload always results in the Locked state because userKey is never persisted.
- Two client settings control behavior: a vault timeout duration and a timeout action (lock or logout).
- After the longer session lifetime expires, or when the timeout action is logout, the refresh token is revoked and a full login is required.

### 6.4 Sensitive Operations (Master Password Re-prompt)

The following operations require the Master Password even when the vault is unlocked:

- Change Master Password.
- Change email.
- Change KDF settings.
- Export the vault.
- Revoke all devices or sessions.
- Delete the account.

For operations that call the backend, the browser derives authKey again and includes it in the request. The backend verifies it against the stored hash. For operations that are purely client-side (for example export), the browser verifies the password by attempting to unwrap `encrypted_user_key`.

### 6.5 Change Master Password

1. The user enters the current and new Master Password.
2. The browser derives the current authKey and KEK, and unwraps userKey.
3. The browser generates a new kdf_salt, derives a new authKey and KEK, and wraps the same userKey into a new `encrypted_user_key`.
4. The backend verifies the current authKey, then atomically replaces the password hash, salt, KDF parameters, and encrypted_user_key.
5. All other sessions are revoked.

Vault items are not re-encrypted because they depend on userKey, which does not change.

### 6.6 Hint and Recovery

- The hint is stored in plaintext and emailed to the account owner on request.
- The hint endpoint returns the same response for registered and unregistered emails and is rate limited.
- The client must warn that the hint must not contain the password.
- There is no recovery mechanism. A forgotten Master Password makes the vault permanently unreadable. A recovery design is out of scope for the initial version.

## 7. Authentication and Token Security

- Access tokens are short-lived (15 minutes) and carry the user, device, and session identifiers.
- Refresh tokens are random opaque values. Only their hash is stored.
- Each refresh rotates the token within its family. Presenting an already-used token revokes the whole family.
- In the web client, the refresh token is stored in an HttpOnly, Secure, SameSite=Strict cookie scoped to the refresh endpoint. The access token is held in memory.
- Revoking a device revokes its refresh tokens.
- JWT validation establishes identity. Authorization is still checked for every protected resource.

## 8. Abuse Prevention

- Rate limiting per IP and per email on prelogin, login, registration start, hint, and reauthentication.
- Temporary lockout after repeated failed logins.
- Uniform responses and timing for existence-sensitive endpoints.
- Email verification tokens are single-use, hashed at rest, and expire after a short period.

## 9. Known Security Limitations

Client-side encryption does not protect against every attack.

- The web client is delivered by the server. A compromised server could ship malicious JavaScript.
- Active XSS may access plaintext data or invoke cryptographic operations.
- Malware or malicious browser extensions may read memory or the DOM.
- Compromised dependencies may execute malicious code.
- The hint is stored in plaintext and may weaken security if users write unsafe hints.
- A weak Master Password remains vulnerable to offline guessing if the database is stolen.
- No account recovery exists in the initial version.

Security controls reduce risk but do not guarantee absolute protection.

## 10. Security Validation

Planned validation includes:

- Authentication and authorization tests.
- Email verification and token lifecycle tests.
- Lock, unlock, and re-prompt behavior tests.
- Cryptographic implementation tests, including known-answer and tamper tests.
- Input validation tests.
- XSS and CSRF security checks.
- Rate limiting and enumeration tests.
- Dependency security reviews.
- Access isolation tests.

An independent security review is required before using the application to store real sensitive credentials.

## 11. Current Status

This document describes the proposed security architecture and threat model. Controls are not considered implemented until they have been developed and tested. See ADR-002 for the reasoning behind the authentication and key design.
