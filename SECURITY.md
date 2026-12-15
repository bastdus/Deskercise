# Security policy

## Supported versions

Only the latest release published on the browser stores receives security fixes.

## Reporting a vulnerability

**Please do not open a public issue.** Report it privately through GitHub:
[Security → Report a vulnerability](https://github.com/bastdus/Deskercise/security/advisories/new).

Include what you found, how to reproduce it and its impact. You can expect a first answer within a
week. Once fixed, the advisory is published with credit to you (unless you prefer otherwise).

## Scope

Deskercise has no server and makes no network requests. The most sensitive areas are:

- **Importing files** (shared exercises, programs, challenges and backups): every file is treated
  as untrusted, size-capped, strictly validated and never rendered as HTML.
  See [docs/JSON_FORMAT.md](docs/JSON_FORMAT.md) §8.
- **Extension permissions**: any way to make the extension read websites, run remote code or send
  data off the device.
- **Local data integrity**: anything that could silently corrupt or erase a user's history.

Out of scope: issues that require a compromised browser or operating system, and attacks that need
the user to install a modified build.
