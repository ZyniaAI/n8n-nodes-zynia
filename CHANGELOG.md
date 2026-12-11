# Changelog

## 0.1.2 (unreleased)

- The API key is only sent over HTTPS: the credential test and the nodes stop when the Base URL is not an `https://` address, and the HTTP Request node with this credential stops on a URL that is not HTTPS.
- A phone number ID or WhatsApp Business Account ID given by an expression must have digits only, as one typed by hand already had to.
- README: the tip about the Brazilian ninth digit is gone. Zynia finds the contact with or without it.

## 0.1.1 (2026-12-09)

- Package author e-mail is now zyniatech@gmail.com, the npm maintainer's address.

## 0.1.0 (2026-12-09)

- Zynia Trigger: starts a workflow on WhatsApp and Zynia events (REST hooks, signed deliveries).
- Zynia: send text and template messages, get many phone numbers and templates.
