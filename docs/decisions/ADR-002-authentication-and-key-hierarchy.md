# ADR-002: Authentication and Key Hierarchy

- **Status:** Accepted for initial development
- **Date:** December 2026

## 1. Context

Vault stores encrypted credentials. The backend must authenticate users without being able to decrypt their vaults.

The earlier design treated the account password and the vault Master Password as separate secrets and left the zero-knowledge login protocol undefined. The product should instead behave like Bitwarden: email verification at signup, a Master Password with an optional hint, automatic locking after inactivity, and a Master Password re-prompt for sensitive operations.

## 2. Decision

1. Use a single Master Password for both authentication and encryption.
2. Run Argon2id in the browser to derive `masterKey`, then split it with HKDF into two independent keys:
   - `authKey`, sent to the server for authentication.
   - `KEK`, kept in the browser to wrap the vault key.
3. Generate a random `userKey` at registration and store it only as `encrypted_user_key` (AES-256-GCM under KEK).
4. Hash `authKey` again on the server with Argon2id before storing it.
5. Store the KDF salt and parameters per user and return them through a prelogin endpoint.
6. Require email verification before an account exists. Registration is completed from an emailed link.
7. Treat lock and logout as different states. Locking discards keys client-side. Unlocking is verified locally by unwrapping `encrypted_user_key`.
8. Require the Master Password again for sensitive operations, verified by the server through a freshly derived `authKey`.
9. Store an optional plaintext Master Password hint, delivered only by email.

## 3. Alternatives Considered

### Separate account password and Master Password

Advantages:

- Conceptually simple separation.

Disadvantages:

- Two secrets to remember.
- The account password would be hashed server-side from a plaintext submission, which breaks the zero-knowledge property for that password.
- Does not match Bitwarden's behavior.

### Using the email as the KDF salt (Bitwarden's approach)

Advantages:

- No salt needs to be stored or fetched before login.

Disadvantages:

- Email is predictable. A random per-user salt is stronger.
- Changing the email would affect key derivation.

Decision: use a random per-user salt returned by prelogin, with fake deterministic data for unknown emails.

### AES-256-CBC with HMAC (Bitwarden's approach) instead of AES-256-GCM

Advantages:

- Matches Bitwarden's format.

Disadvantages:

- More code to get right. Encrypt-then-MAC must be implemented manually.

Decision: use AES-256-GCM, which is available in the Web Crypto API and provides authenticated encryption with AAD.

### PBKDF2 instead of Argon2id

Advantages:

- Native to the Web Crypto API.

Disadvantages:

- Weaker against GPU and ASIC attacks.

Decision: use Argon2id through a WebAssembly implementation. PBKDF2 can be supported later as an optional legacy KDF through `kdf_params`.

## 4. Consequences

- The Web Crypto API cannot derive Argon2id. A WASM dependency is required and must be reviewed as part of supply-chain security.
- A forgotten Master Password cannot be recovered in the initial version.
- Changing the Master Password re-wraps `userKey` only. Vault items do not need to be re-encrypted.
- Prelogin must return uniform data for unknown emails to prevent account enumeration.
- The hint is stored in plaintext and must be handled as low-sensitivity data.
- Reloading the web application locks the vault because `userKey` is never persisted.

## 5. Reconsideration

This decision may be revisited when adding account recovery, shared vaults (organization keys), two-factor authentication, or passkey-based unlocking.
