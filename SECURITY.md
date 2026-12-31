# Security

## Report a problem

Please do not open a public issue. On GitHub open the **Security** tab of this project and press **Report a vulnerability**. Only the maintainer sees the report. Use made-up data in it, never a real customer.

This is a one-person project, so there is no promised answer time. Fixes go to the `main` branch only.

## What it protects against

- **A stolen `customers.db`.** Names, phones, e-mails, plates and requests are locked with AES-256-GCM. Each value has its own random nonce and is tied to its own row and column.
- **Password guessing.** scrypt (N = 2^17, r = 8, p = 1), and five wrong tries mean a five minute wait. The wait is forgotten when the app restarts.
- **Other websites in the same browser.** The app answers only to its own address, listens only on this computer, and its session cookie cannot be read by page scripts.
- **An open screen.** It signs out after 15 minutes without use, also when the computer was asleep.

## What it does not protect against

- **Someone who already controls the computer.** A program running under your account can read what you see.
- **A user who misuses the file.** Every password opens the same data key. "Advisor" is a limit inside the app, not inside the file.
- **Old copies.** A deleted customer stays in old copies. A removed user, or an old password, still opens copies made before the change.
- **Someone who can write to the file.** Changed names and plates are noticed. Changed dates, mileage, status, roles, log lines and missing rows are not.
- **Downloaded customer files.** They are plain text. Delete them when you are done.
- **Fault records.** `records.db` has no names, phones or plates, and is not locked. Any program on the computer can add to it.
- **Other people on the same computer.** On macOS and Linux only your account can read the database files. On Windows this depends on the folder, so keep it inside your own user folder.

No security expert has reviewed this project.

## If a password or a file leaks

1. **A password leaked, the file did not:** sign in and change it under **My password**. If it belongs to someone else, a manager removes that user and adds them again.
2. **The file leaked too:** changing the password does not lock that copy again. Treat the customer data as exposed if the password was weak or known.
3. Tell your data protection officer at once. KVKK and GDPR set short deadlines for reporting a breach.
4. OpenServiceBay has no API keys or cloud account, so there is nothing else to cancel.
