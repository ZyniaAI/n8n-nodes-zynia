# n8n-nodes-zynia

[Zynia](https://zynia.io) is a gateway for Meta's WhatsApp Business Platform. This package adds two nodes to n8n: **Zynia Trigger** starts a workflow on WhatsApp and Zynia events, and **Zynia** sends messages and reads your numbers and templates.

[![npm version](https://img.shields.io/npm/v/@zyniatech/n8n-nodes-zynia)](https://www.npmjs.com/package/@zyniatech/n8n-nodes-zynia)

- [Installation](#installation)
- [Credentials](#credentials)
- [Zynia Trigger](#zynia-trigger)
- [Zynia](#zynia)
- [Errors](#errors)
- [Other endpoints](#other-endpoints)
- [Example workflows](#example-workflows)
- [Compatibility](#compatibility)
- [License](#license)

## Installation

**Self-hosted n8n:** go to **Settings › Community Nodes › Install**, enter `@zyniatech/n8n-nodes-zynia`, accept the risk notice and install.

**n8n Cloud:** the nodes appear in the node panel after n8n verifies the package. Until then, use a self-hosted instance.

In the node panel, search for **Zynia**: one entry holds both the actions and the trigger. On an empty canvas, **Add first step** lists the trigger.

See the [community nodes installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) for details.

## Credentials

The nodes use the **Zynia API** credential.

1. In Zynia, open **Developer › API keys**, enter a name and select **Generate API key**.
2. Choose the access of the key. In the portal the options are **Full access** and **Webhooks only (n8n, Make, Zapier)**:
   - **Webhooks only** is enough for Zynia Trigger. It can only create, list, read and delete webhooks, and fetch event samples.
   - **Full access** is needed by the Zynia node, because it sends messages and reads numbers and templates. A key with **Webhooks only** access gets the scope error described under [Errors](#errors).
3. Copy the key. Zynia shows it only once.
4. In n8n, create a **Zynia API** credential and paste the key.

| Field    | Default                    | Notes                                                                                     |
| -------- | -------------------------- | ----------------------------------------------------------------------------------------- |
| API Key  | none                       | Required.                                                                                 |
| Base URL | `https://gateway.zynia.io` | Change it only to use another Zynia environment. Required. It must start with `https://`. |

The credential test calls `GET /v1/webhooks` on the Base URL (trailing slashes removed). Both access levels can call it, so the test passes for either key.

The API key is only sent over HTTPS. With a Base URL that is not a plain `https://` address (no username, query or fragment), the test and the nodes stop with `The Base URL of the Zynia API credential must use HTTPS`, and no request is made. The same holds for the HTTP Request node with this credential: a URL that is not HTTPS stops with `The Zynia API key is only sent over HTTPS, and this request uses another protocol`.

## Zynia Trigger

Starts the workflow when Zynia delivers an event. The node uses REST hooks: n8n subscribes to the events through the Zynia API, and Zynia sends each event to the n8n webhook URL.

### Choose events

Select one or more **Events**. At least one is required. The [table below](#events) lists all 28.

### Activate and deactivate

- **Activate:** the node creates a webhook subscription with `POST /v1/webhooks`. It sends the n8n webhook URL, the events and the description `n8n: <workflow name>` (cut to 100 characters). Zynia returns a signing secret, and n8n stores it with the workflow.
- The subscription shows in **Developer › Webhooks** with the label **Created by the API** and the name of the API key. In the portal you can only disable it. Change events and URL in n8n. If you disable it while the workflow is active, events stop: deactivate and activate the workflow to create a new one.
- If a subscription stored by the workflow no longer matches the events or the URL of the node when you activate it, the node deletes it and creates a new one.
- **Deactivate:** the node deletes the subscription (the portal then shows it as disabled, with its deliveries). If it is already gone (404), or the API key was revoked (401, 403), the node ignores that and finishes deactivating. The workflow does not stay stuck.

### Test and production subscriptions

**Listen for test event** (the node's test mode) creates its own test subscription, with its own ID and secret. It points to the test URL, and the node deletes it when the test ends (the portal then shows it as disabled). The production subscription of an active workflow is not touched, so you can test while the workflow is active. Zynia counts both against the limit below.

### Signature check

Zynia signs each delivery in the `X-Zynia-Signature` header, with the secret of the subscription. The node checks it on the raw body, and also checks that the timestamp in the header is within 5 minutes. If the signature is missing or invalid, the node answers `401` with `{"error":"invalid_signature"}` and does not start the workflow.

### Output

Each execution gets one item: the body of the delivery, unchanged, plus a `_zynia` object built from the delivery headers.

| Field                | Header                | Meaning                                                                            |
| -------------------- | --------------------- | ---------------------------------------------------------------------------------- |
| `_zynia.event_id`    | `X-Zynia-Event-Id`    | ID of the event. The same on every retry.                                          |
| `_zynia.event_field` | `X-Zynia-Event-Field` | The event type, for example `messages`.                                            |
| `_zynia.delivery_id` | `X-Zynia-Delivery-Id` | ID of this delivery to your subscription.                                          |
| `_zynia.attempt`     | `X-Zynia-Attempt`     | Attempt number, starting at 1. Zynia retries failed deliveries for about 24 hours. |

A field is `null` when its header is missing.

Example for `messages` (Meta's format, with the `_zynia` object added; the `_zynia` values are illustrative):

```json
{
	"object": "whatsapp_business_account",
	"entry": [
		{
			"id": "000000000000001",
			"changes": [
				{
					"field": "messages",
					"value": {
						"messaging_product": "whatsapp",
						"metadata": {
							"display_phone_number": "15550000000",
							"phone_number_id": "000000000000002"
						},
						"contacts": [
							{
								"profile": { "name": "Sample Customer" },
								"wa_id": "15550000001",
								"user_id": "US.0000000000000000001"
							}
						],
						"messages": [
							{
								"from": "15550000001",
								"from_user_id": "US.0000000000000000001",
								"id": "wamid.SAMPLE_INBOUND_0001",
								"timestamp": "1795780800",
								"type": "text",
								"text": { "body": "Olá! Esta é uma mensagem de exemplo." }
							}
						]
					}
				}
			]
		}
	],
	"_zynia": {
		"event_id": "4f0e6d3a-8f0b-4a53-9a55-2c1d7a9e5b10",
		"event_field": "messages",
		"delivery_id": "b7c1a2f4-3d5e-4f60-8a71-9b0c1d2e3f40",
		"attempt": 1
	}
}
```

Zynia's own events (the `campaign.*`, `conversation.*` and `contact.*` types) have a different shape: `{ "object": "zynia", "type", "id", "occurred_at", "data" }`.

To get a sample of any other event, call the samples endpoint with an API key:

```bash
curl -H "Authorization: Bearer $ZYNIA_API_KEY" \
  https://gateway.zynia.io/v1/webhooks/samples/statuses
```

The answer is `{ "data": [ ... ] }`. The sample is fixed and never contains your data. Its IDs are fixed too, so do not deduplicate on them.

### Retries, duplicates and order

- Zynia can deliver the same event more than once. Deduplicate on `_zynia.event_id`. It does not change across retries.
- Zynia does not guarantee the order of deliveries. If order matters, sort by the time inside the event: `timestamp` on Meta events such as messages and statuses, and `occurred_at` on Zynia's own events.

### Events

| Name                            | Value                                | Description                                                                  |
| ------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------- |
| Message Received                | `messages`                           | A customer sent a message to one of your numbers                             |
| Message Status                  | `statuses`                           | A message you sent was sent, delivered, read or failed                       |
| Template Status Updated         | `message_template_status_update`     | Meta approved, rejected or paused a template                                 |
| Template Quality Updated        | `message_template_quality_update`    | The quality rating of a template changed                                     |
| Template Components Updated     | `message_template_components_update` | The components of a template changed                                         |
| Template Category Updated       | `template_category_update`           | Meta changed the category of a template                                      |
| Phone Number Quality Updated    | `phone_number_quality_update`        | The quality rating or messaging limit of a number changed                    |
| Phone Number Name Updated       | `phone_number_name_update`           | Meta reviewed the display name of a number                                   |
| Account Updated                 | `account_update`                     | The WhatsApp Business Account changed (for example, a ban or a policy issue) |
| Account Review Updated          | `account_review_update`              | Meta finished reviewing the WhatsApp Business Account                        |
| Account Alert                   | `account_alerts`                     | Meta sent an alert about the WhatsApp Business Account                       |
| Business Capability Updated     | `business_capability_update`         | The messaging limits or capabilities of the business changed                 |
| User Preferences Changed        | `user_preferences`                   | A customer stopped or resumed marketing messages in WhatsApp                 |
| Security Event                  | `security`                           | A security setting of a number changed (for example, two-step verification)  |
| Message Deliveries (Messenger)  | `message_deliveries`                 | A Messenger delivery event, listed because Meta has it in the catalog        |
| Messaging Postbacks (Messenger) | `messaging_postbacks`                | A Messenger postback, listed because Meta has it in the catalog              |
| Business App Message Sent       | `smb_message_echoes`                 | Your team sent a message from the WhatsApp Business app (coexistence)        |
| Business App Contacts Synced    | `smb_app_state_sync`                 | Contacts of the WhatsApp Business app were synced (coexistence)              |
| Business App History Synced     | `history`                            | Past messages of the WhatsApp Business app were synced (coexistence)         |
| Campaign Started                | `campaign.started`                   | A campaign started sending                                                   |
| Campaign Paused                 | `campaign.paused`                    | A campaign was paused, by hand or automatically                              |
| Campaign Completed              | `campaign.completed`                 | A campaign finished sending                                                  |
| Campaign Canceled               | `campaign.canceled`                  | A campaign was canceled                                                      |
| Conversation Assigned           | `conversation.assigned`              | A conversation was assigned, transferred, released or handed over by the bot |
| Conversation Reopened           | `conversation.reopened`              | A resolved conversation was reopened                                         |
| Conversation Status Changed     | `conversation.status_changed`        | A conversation changed status (for example, resolved)                        |
| Contact Opted Out               | `contact.opted_out`                  | A contact withdrew consent for marketing, utility or all messages            |
| Contact Opted In                | `contact.opted_in`                   | A contact gave consent for marketing, utility or all messages                |

`message_deliveries` and `messaging_postbacks` are Messenger events. They are in the list because Meta has them in its catalog. You do not need them for WhatsApp.

### Limits and requirements

- A company can have at most 50 webhook subscriptions created by the API. This does not count the webhooks you add in the portal. When the limit is reached, activation fails with the message "Your company already has 50 webhook subscriptions created by the API". Deactivate unused workflows, or disable unused subscriptions in **Developer › Webhooks**.
- If the node cannot delete a subscription (Zynia unreachable, or n8n stopped during a test), the subscription stays active and counts toward that limit. Disable it in **Developer › Webhooks**.
- **Key rotation:** when you rotate the API key in Zynia, update the credential in n8n with the new key and activate the workflow again. Until then, the node cannot manage its subscription and the activation fails with "This API key was rotated".
- **Public HTTPS URL:** Zynia delivers only to a public HTTPS URL. Set the `WEBHOOK_URL` environment variable of n8n to the public address of your instance, or start n8n behind a tunnel. Before it creates a subscription, the node checks the URL like the gateway does, and refuses it when:
  - it is not `https`;
  - it uses a port other than 443;
  - it contains a username or password;
  - the host is `localhost`, ends in `.local` or `.internal`, or is a private, loopback or link-local IP address (including IPv6 forms that map to them);
  - it is longer than 2048 characters.

## Zynia

Use the Zynia node to send messages and read data. It needs an API key with **Full access**. Each operation runs once per input item. The node can also be used as a tool by an AI Agent; on n8n versions that ask for it, set `N8N_COMMUNITY_PACKAGES_ALLOW_TOOL_USAGE=true`.

The **Phone Number** parameter (where it exists) has two modes: **From List** shows the numbers of the API key, and **By ID** takes the phone number ID (digits only).

### Message › Send Text

Sends a text message.

| Parameter    | Notes                                                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Phone Number | The number that sends the message.                                                                                        |
| To           | The recipient's WhatsApp number, with the country code, for example `5511999990000`. Everything except digits is removed. |
| Text         | Up to 4096 characters.                                                                                                    |
| Options      | **Preview URL** (default off): show a preview of the first link. **Idempotency Key**: see [Errors](#errors).              |

Free text reaches a customer only if the customer wrote to you in the last 24 hours. Outside that window, send a template.

Output: Meta's answer, passed through.

```json
{
	"messaging_product": "whatsapp",
	"contacts": [{ "input": "5511999990000", "wa_id": "5511999990000" }],
	"messages": [{ "id": "wamid.HBgLNTUxMTk5OTk5MDAwMBUCABEYEjQ1" }]
}
```

If the answer is a replay of an earlier request with the same Idempotency Key, the item also has `"_zynia": { "idempotent_replayed": true }`. If the message went out but the number is not released for marketing, it has `"_zynia": { "readiness_missing": ["business_verification"] }` (the values are the keys of the readiness checklist). This applies to Send Template as well.

### Message › Send Template

Sends an approved template.

| Parameter    | Notes                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Phone Number | The number that sends the message.                                                                                                   |
| To           | As in Send Text.                                                                                                                     |
| Template     | The approved templates of the number's WhatsApp Business Account, listed as name, language and category. Stored as `name\|language`. |
| Variables    | One field per variable of the chosen template. All are required.                                                                     |
| Options      | **Components (JSON)** and **Idempotency Key**.                                                                                       |

**Variables.** The node reads the template and shows one field for each value it needs:

- body and text header variables, positional (`{{1}}`) or named (`{{first_name}}`);
- a media header (image, video, document or GIF): a link (URL) or a media ID (digits only);
- the dynamic part of a URL button;
- the code of a copy-code button.

A blank value counts as missing, and the node stops with `Missing template variables: ...`.

**Components (JSON).** Meta's template `components`, sent as they are instead of the Variables fields. Use it for templates the node cannot fill: location headers, carousels and other button types. For those templates the Variables area shows a notice, and the node refuses to send without this option. The value can be a JSON string or an expression that returns an array. An empty value or `[]` means not set. Anything else that is not a JSON array is an error.

**Consent.** Zynia checks the consent of the recipient before it sends a template. If the recipient has not consented, the gateway answers `409 consent_required` and the node shows the reason (see [Errors](#errors)). Register the opt-in in Zynia or with `POST /v1/contacts/consent`.

**Template lookups.** To fill the variables, the node reads the template from Meta through Zynia. Zynia allows 30 of these reads per minute per API key, shared with Template › Get Many and the lists in the editor. The node keeps each template for 5 minutes, so a change to a template can take up to 5 minutes to show. With Components (JSON) set, the node does not read the template.

Output: Meta's answer, as for Send Text.

### Phone Number › Get Many

Returns the phone numbers of the API key. It has no parameters. One item per number:

```json
{
	"phone_number_id": "123456789012345",
	"waba_id": "102290129340398",
	"display_phone_number": "+55 11 99999-0000",
	"verified_name": "Acme",
	"quality_rating": "GREEN",
	"status": "CONNECTED",
	"onboarding_state": "active"
}
```

`display_phone_number`, `verified_name`, `quality_rating` and `status` can be `null`. `onboarding_state` is one of `token_exchanged`, `subscribed`, `registered`, `active` and `failed`.

### Template › Get Many

Returns the message templates of a WhatsApp Business Account.

| Parameter                 | Default  | Notes                                                                                                           |
| ------------------------- | -------- | --------------------------------------------------------------------------------------------------------------- |
| WhatsApp Business Account | none     | **From List** (the accounts of the key) or **By ID**.                                                           |
| Return All                | off      | Follows the pages until there are no more.                                                                      |
| Limit                     | 50       | Shown when Return All is off. Minimum 1.                                                                        |
| Filters › Name            | none     | Templates whose name contains this text.                                                                        |
| Filters › Status          | Approved | All, Approved, Disabled, Paused, Pending or Rejected. Without the filter, only approved templates are returned. |

Output: one item per template, as Meta returns it (the fields depend on Meta):

```json
{
	"id": "1000000000000001",
	"name": "order_shipped",
	"language": "en_US",
	"status": "APPROVED",
	"category": "UTILITY"
}
```

## Errors

When Zynia or Meta refuse a request, the node stops with a short message and, where it helps, a description. Turn on **Continue On Fail** to get an item with `error`, `description` and `httpCode` instead.

| Message                                                              | Cause and what to do                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Invalid or revoked API key                                           | HTTP 401. Create a key in **Developer › API keys** and update the credential.                                                                                                                                                                                         |
| This API key only allows webhooks                                    | The key is **Webhooks only**. Sending messages and listing numbers or templates need **Full access**.                                                                                                                                                                 |
| The phone number is suspended by your plan                           | It still receives messages. Sending resumes when the plan has room for it.                                                                                                                                                                                            |
| The phone number is not ready to send yet                            | Finish connecting it in Zynia.                                                                                                                                                                                                                                        |
| The phone number left the Cloud API from the WhatsApp Business app   | It still receives messages. Sending resumes when it reconnects.                                                                                                                                                                                                       |
| A request with this idempotency key is still in progress             | Wait for it to finish, or use another key.                                                                                                                                                                                                                            |
| Your company already has 50 webhook subscriptions created by the API | Deactivate unused ones in **Developer › Webhooks**.                                                                                                                                                                                                                   |
| This API key was rotated                                             | Update the credential with the new key, then activate the workflow again.                                                                                                                                                                                             |
| Phone number not found                                               | It is not one of the numbers of this API key.                                                                                                                                                                                                                         |
| WhatsApp Business Account not found                                  | It is not one of the accounts of this API key.                                                                                                                                                                                                                        |
| Webhook subscription not found                                       | The subscription does not exist (anymore).                                                                                                                                                                                                                            |
| Invalid request                                                      | The gateway refused the request. The description has the gateway's message.                                                                                                                                                                                           |
| Route not found                                                      | Check the Base URL in the credential.                                                                                                                                                                                                                                 |
| Zynia had an internal error                                          | Try again shortly.                                                                                                                                                                                                                                                    |
| The recipient has not consented to this template                     | `409 consent_required`. The description gives the reason: the contact opted out, there is no opt-in on record, or the opt-in was declared but not confirmed (marketing needs a confirmed one). If the template is not in the catalog yet, it is treated as marketing. |
| Meta's call limit for this WhatsApp Business Account is reached      | `429 meta_rate_limited`: Meta holds the account's template calls for up to an hour. Try again after the seconds in the description. Retry On Fail will not outlast it.                                                                                                |
| Rate limit reached                                                   | Try again after the number of seconds in the description, or turn on Retry On Fail with an Idempotency Key.                                                                                                                                                           |
| WhatsApp error `<code>`: `<message>`                                 | Meta refused the request. The description has Meta's message for the user, when there is one.                                                                                                                                                                         |
| Zynia API error (HTTP `<status>`, `<code>`)                          | Any other answer. The description has the gateway's message, when there is one.                                                                                                                                                                                       |

Other messages come from the nodes themselves: `Choose at least one event`, `n8n must be reachable at a public HTTPS URL` and the other URL refusals listed under [Limits and requirements](#limits-and-requirements), `The Base URL of the Zynia API credential must use HTTPS`, `Phone Number must be an ID with digits only` and `WhatsApp Business Account must be an ID with digits only` (an ID given by an expression), `The recipient phone number has no digits`, `Components (JSON) must be a JSON array`, `Template <name> (<language>) was not found`, `Template not supported by this node (...)`, `Missing template variables: ...`, `Phone number <id> is not one of this API key's numbers` and `Unsupported operation: ...`.

### Retry On Fail and Idempotency Key

Network errors and rate limits happen. Turn on **Retry On Fail** in the **Settings** tab of a Zynia node, and set an **Idempotency Key** in its options. If a retry has the same key, Zynia returns the first answer instead of sending the message again.

The key must be unique for each item (up to 255 printable ASCII characters). Build it with an expression from a field of the input item, for example the `_zynia.event_id` of the trigger. A fixed key makes every item after the first return the answer of the first message.

## Other endpoints

The nodes cover the common cases. For any other endpoint of the Zynia API (media, contacts and consent, webhooks), use the **HTTP Request** node:

1. Set **Authentication** to **Predefined Credential Type**.
2. Choose **Zynia API** as the credential type, and select your credential.
3. Use the Base URL of the credential plus the path, for example `https://gateway.zynia.io/v1/contacts/lookup`.

The credential adds the `Authorization: Bearer` header, and only to HTTPS requests. The full API is described in the [OpenAPI document](https://gateway.zynia.io/v1/openapi.json).

## Example workflows

To use one, copy its JSON and paste it into an empty workflow (Ctrl+V or Cmd+V). Then select your **Zynia API** credential in each Zynia node, and change the texts and URLs to your own.

### Auto-reply

Zynia Trigger on `messages`, followed by a Zynia node set to **Message › Send Text**. The trigger gets each inbound message. The Zynia node answers the sender: **To** is `{{ $json.entry[0].changes[0].value.messages[0].from }}` and **Phone Number** is set to **By ID** with `{{ $json.entry[0].changes[0].value.metadata.phone_number_id }}`, the number that received the message. The reply is free text, which is allowed because the customer wrote less than 24 hours ago. Use an IF node first if you only want to answer text messages, because the trigger also gets media and other message types.

```json
{
	"name": "Zynia: auto-reply",
	"nodes": [
		{
			"parameters": {
				"events": ["messages"]
			},
			"type": "@zyniatech/n8n-nodes-zynia.zyniaTrigger",
			"typeVersion": 1,
			"position": [0, 0],
			"name": "Zynia Trigger"
		},
		{
			"parameters": {
				"resource": "message",
				"operation": "sendText",
				"phoneNumberId": {
					"__rl": true,
					"mode": "id",
					"value": "={{ $json.entry[0].changes[0].value.metadata.phone_number_id }}"
				},
				"to": "={{ $json.entry[0].changes[0].value.messages[0].from }}",
				"text": "Thanks for your message! We will reply soon."
			},
			"type": "@zyniatech/n8n-nodes-zynia.zynia",
			"typeVersion": 1,
			"position": [220, 0],
			"name": "Send Text"
		}
	],
	"connections": {
		"Zynia Trigger": {
			"main": [
				[
					{
						"node": "Send Text",
						"type": "main",
						"index": 0
					}
				]
			]
		}
	},
	"settings": {
		"executionOrder": "v1"
	}
}
```

### Lead to CRM

Zynia Trigger on `contact.opted_in`, followed by an **HTTP Request** node that sends the contact to your CRM. The event body has the contact in `data` (for example `data.contact_id` and `data.phone`). Map those fields to the body of the request your CRM expects.

```json
{
	"name": "Zynia: opt-in to CRM",
	"nodes": [
		{
			"parameters": {
				"events": ["contact.opted_in"]
			},
			"type": "@zyniatech/n8n-nodes-zynia.zyniaTrigger",
			"typeVersion": 1,
			"position": [0, 0],
			"name": "Zynia Trigger"
		},
		{
			"parameters": {
				"method": "POST",
				"url": "https://crm.example.com/api/leads",
				"sendBody": true,
				"specifyBody": "json",
				"jsonBody": "={{ JSON.stringify({ phone: $json.data.phone, contact_id: $json.data.contact_id, category: $json.data.category, source: 'whatsapp' }) }}",
				"options": {}
			},
			"type": "n8n-nodes-base.httpRequest",
			"typeVersion": 4.2,
			"position": [220, 0],
			"name": "Send to CRM"
		}
	],
	"connections": {
		"Zynia Trigger": {
			"main": [
				[
					{
						"node": "Send to CRM",
						"type": "main",
						"index": 0
					}
				]
			]
		}
	},
	"settings": {
		"executionOrder": "v1"
	}
}
```

## Compatibility

Tested with n8n 3.5.4 (the `n8nio/n8n` Docker image, Node.js 26). The package uses version 1 of the community node API (`n8nNodesApiVersion: 1`). Earlier n8n versions are untested.

## License

[MIT](LICENSE)
