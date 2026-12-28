# System Architecture

## 1. Overview

Vault is a full-stack SaaS password manager designed to securely store and manage users' credentials. Its account and encryption model follows Bitwarden's approach.

The application follows a **Modular Monolith** architecture. Its main components are:

- Frontend
- Backend
- Database
- External Services (email delivery)

The frontend is responsible for user interactions and all cryptographic operations. The backend manages email verification, authentication, authorization, business logic, and data persistence.

Sensitive vault data is encrypted on the client before being transmitted to the backend.

## 2. Functional Requirements

### 2.1 Authentication

- Registration with email verification. The user receives an email link, then sets a Master Password and an optional hint.
- Login and logout using the Master Password.
- Access token renewal.
- Master Password hint delivery by email.
- Master Password change.
- Email change with verification.
- Device and session management.

### 2.2 Vault Management

- Create and access the personal vault.
- Lock and unlock the vault.
- Create, read, update, and delete vault items.
- Support different item types:
  - Credentials
  - Secure notes
  - Payment cards
- Search and organize vault items.

### 2.3 Session and Lock Behavior

- The vault locks automatically after a configurable period of inactivity.
- A configurable timeout action chooses between lock (Master Password only) and logout (full login).
- Reloading the page locks the vault.
- Sensitive operations ask for the Master Password again before executing.

### 2.4 Password Generator

- Generate random passwords.
- Configure password length.
- Include or exclude uppercase and lowercase letters.
- Include numbers and special characters.

### 2.5 Security Features

- Password strength assessment.
- Detection of reused passwords.
- Device and session management.
- Audit log of security events.

These requirements describe the intended product behavior and may evolve during development.

## 3. Non-Functional Requirements

| Category        | Requirement                                                         |
| --------------- | ------------------------------------------------------------------- |
| Security        | Sensitive vault data must not be stored as plaintext on the backend |
| Performance     | Common operations should have reasonable response times             |
| Scalability     | The architecture should support increasing numbers of users         |
| Availability    | The service should remain accessible and recover from failures      |
| Maintainability | Modules should have clear responsibilities                          |
| Reliability     | Failures should not cause unintended data loss                      |
| Compatibility   | Support modern browsers                                             |

Additional security and reliability goals:

- Encryption and decryption happen on the client.
- The Master Password, masterKey, KEK, and userKey are never transmitted to the backend.
- User data is isolated through server-side authorization.
- Sensitive operations are protected against replay and tampering where applicable.
- Network failures must not result in inconsistent or incomplete data operations.
- Existence-sensitive endpoints must not reveal whether an email is registered.

## 4. High-Level Architecture

```text
+--------------------------------+
|            Frontend            |
|                                |
| React UI                       |
| Application Logic              |
| Session / Lock Manager         |
| API Client                     |
| Crypto Engine                  |
+---------------+----------------+
                |
             HTTPS
                |
          REST API
                |
+---------------v----------------+       +----------------+
|             Backend            |------>| Email service  |
|                                |       +----------------+
| Routes                         |
| Middleware                     |
| Controllers                    |
| Services                       |
| Data Access Layer              |
+---------------+----------------+
                |
              Prisma
                |
+---------------v----------------+
|            Database            |
|                                |
|           PostgreSQL           |
+--------------------------------+
```

## 5. Frontend Responsibilities

The frontend is responsible for:

- Rendering the user interface.
- Managing application state.
- Handling registration, login, lock, and unlock workflows.
- Communicating with backend APIs.
- Encrypting and decrypting vault data.
- Holding cryptographic keys in memory during an unlocked session.
- Prompting for the Master Password before sensitive operations.

### Crypto Engine

The Crypto Engine is a client-side component responsible for:

- Deriving masterKey with Argon2id (WebAssembly implementation).
- Deriving authKey and KEK with HKDF (Web Crypto API).
- Generating userKey and wrapping or unwrapping it with AES-256-GCM.
- Encrypting and decrypting vault items.
- Managing encryption metadata and versions.
- Clearing all key material on lock.

### Session / Lock Manager

- Tracks the three session states: logged out, locked, and unlocked.
- Runs the inactivity timer and applies the configured timeout action.
- Stores the access token in memory only.

## 6. Backend Architecture

The backend follows a layered structure.

```text
HTTP Request
     |
     v
   Router
     |
     v
 Middleware
     |
     v
 Controller
     |
     v
  Service
     |
     v
 Data Access
     |
     v
 Database
```

| Layer       | Responsibility                                     |
| ----------- | -------------------------------------------------- |
| Router      | Maps HTTP requests to handlers                     |
| Middleware  | Authentication, validation, rate limiting          |
| Controller  | Handles HTTP input and output                      |
| Service     | Implements business rules                          |
| Data Access | Communicates with the database                     |

### Initial Backend Modules

| Module | Responsibility                                                         |
| ------ | ---------------------------------------------------------------------- |
| Auth   | Email verification, registration, prelogin, login, tokens, hint        |
| User   | Account management, Master Password change, email change               |
| Vault  | Encrypted item operations                                              |
| Device | Registered device management                                           |
| Audit  | Security-related event records                                         |
| Mail   | Sending verification and hint emails                                   |

## 7. API Contracts

Each endpoint should specify:

- HTTP method and URL.
- Authentication requirements.
- Request schema.
- Response schema.
- Possible error responses.
- Authorization rules.

### 7.1 Endpoint Overview

| Method | URL                               | Auth      | Purpose                                         |
| ------ | --------------------------------- | --------- | ----------------------------------------------- |
| POST   | /api/v1/auth/register/start       | None      | Send verification email                         |
| POST   | /api/v1/auth/register/finish      | Token     | Create account with keys                        |
| POST   | /api/v1/auth/prelogin             | None      | Get kdf_salt and kdf_params                     |
| POST   | /api/v1/auth/login                | authKey   | Verify authKey, issue tokens                    |
| POST   | /api/v1/auth/refresh              | Refresh   | Rotate refresh token, issue access token        |
| POST   | /api/v1/auth/logout               | Access    | Revoke current session                          |
| POST   | /api/v1/auth/hint                 | None      | Email the Master Password hint                  |
| GET    | /api/v1/account/keys              | Access    | Get encrypted_user_key and KDF data (unlock)    |
| POST   | /api/v1/account/password          | Access + authKey | Change Master Password                   |
| POST   | /api/v1/account/email/start       | Access + authKey | Start email change                       |
| POST   | /api/v1/account/email/confirm     | Token     | Confirm new email                               |
| DELETE | /api/v1/account                   | Access + authKey | Delete account                           |
| GET    | /api/v1/devices                   | Access    | List devices                                    |
| DELETE | /api/v1/devices/:id               | Access    | Revoke a device                                 |
| POST   | /api/v1/devices/revoke-all        | Access + authKey | Revoke all sessions                      |
| GET    | /api/v1/vault/items               | Access    | List encrypted items                            |
| POST   | /api/v1/vault/items               | Access    | Create encrypted item                           |
| PUT    | /api/v1/vault/items/:id           | Access    | Update encrypted item                           |
| DELETE | /api/v1/vault/items/:id           | Access    | Delete item                                     |

"Access + authKey" means a valid access token plus a freshly derived authKey in the request body, produced after a Master Password re-prompt.

### 7.2 Example: Start Registration

`POST /api/v1/auth/register/start`

Request:

```json
{
  "email": "user@example.com"
}
```

Response (always the same, `202 Accepted`):

```json
{
  "message": "If the address can be registered, an email has been sent."
}
```

### 7.3 Example: Finish Registration

`POST /api/v1/auth/register/finish`

Request:

```json
{
  "token": "verification-token-from-email-link",
  "email": "user@example.com",
  "authKey": "base64-encoded-32-bytes",
  "kdfSalt": "base64-encoded-16-bytes",
  "kdfParams": {
    "algorithm": "argon2id",
    "memoryKiB": 65536,
    "iterations": 3,
    "parallelism": 4
  },
  "encryptedUserKey": "base64(iv || ciphertext || tag)",
  "hint": "optional hint",
  "cryptoVersion": 1
}
```

Response:

```json
{
  "id": "user-123",
  "createdAt": "2026-12-07T10:00:00Z"
}
```

### 7.4 Example: Prelogin

`POST /api/v1/auth/prelogin`

Request:

```json
{
  "email": "user@example.com"
}
```

Response:

```json
{
  "kdfSalt": "base64-encoded-16-bytes",
  "kdfParams": {
    "algorithm": "argon2id",
    "memoryKiB": 65536,
    "iterations": 3,
    "parallelism": 4
  }
}
```

For unknown emails the same shape is returned with deterministic values derived from the email and a server secret.

### 7.5 Example: Login

`POST /api/v1/auth/login`

Request:

```json
{
  "email": "user@example.com",
  "authKey": "base64-encoded-32-bytes",
  "deviceName": "Chrome on Windows"
}
```

Response:

```json
{
  "accessToken": "jwt",
  "encryptedUserKey": "base64(iv || ciphertext || tag)",
  "kdfSalt": "base64-encoded-16-bytes",
  "kdfParams": { "algorithm": "argon2id", "memoryKiB": 65536, "iterations": 3, "parallelism": 4 },
  "cryptoVersion": 1
}
```

The refresh token is set as an HttpOnly cookie.

### 7.6 Example: Create Vault Item

`POST /api/v1/vault/items`

Request:

```json
{
  "id": "client-generated-uuid",
  "encryptedPayload": "base64(iv || ciphertext || tag)",
  "cryptoVersion": 1
}
```

Response:

```json
{
  "id": "client-generated-uuid",
  "revision": 1,
  "createdAt": "2026-12-07T10:00:00Z"
}
```

The frontend encrypts the complete item before sending it. The backend derives the vault from the authenticated user.

### 7.7 Example: Retrieve Vault Items

`GET /api/v1/vault/items`

Response:

```json
{
  "items": [
    {
      "id": "item-123",
      "encryptedPayload": "base64(iv || ciphertext || tag)",
      "cryptoVersion": 1,
      "revision": 1
    }
  ]
}
```

The frontend decrypts the received payloads with userKey.

### 7.8 Standard Error Responses

| HTTP Status | Meaning                            |
| ----------- | ---------------------------------- |
| 400         | Invalid request                    |
| 401         | Authentication required or invalid |
| 403         | Access denied                      |
| 404         | Resource not found                 |
| 409         | Resource conflict (revision)       |
| 429         | Too many requests                  |
| 500         | Internal server error              |

## 8. Architectural Principles

- Modular Monolith instead of Microservices for the initial version.
- Separation of concerns between application layers.
- REST API for frontend-backend communication.
- Client-side encryption for all sensitive vault data.
- One Master Password, with independent keys derived for authentication and encryption.
- Server-side authorization for every protected resource.
- Explicit validation of incoming requests.
- Uniform responses for endpoints that could reveal account existence.

## 9. Current Status

This document describes the proposed architecture and requirements. It will be updated as implementation progresses and technical decisions become more concrete. See ADR-002 for the authentication and key design decision.
