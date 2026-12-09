/**
 * The events a Zynia webhook subscription can filter on: the gateway's catalog
 * (src/contexts/integrations/domain/event-types.ts, main 803fa607, 2026-12-08).
 * test/contract.test.ts checks this list against the copy of /v1/openapi.json.
 */
export const META_EVENT_TYPES = [
	'messages',
	'statuses',
	'message_template_status_update',
	'message_template_quality_update',
	'message_template_components_update',
	'template_category_update',
	'phone_number_quality_update',
	'phone_number_name_update',
	'account_update',
	'account_review_update',
	'account_alerts',
	'business_capability_update',
	'user_preferences',
	'security',
	'message_deliveries',
	'messaging_postbacks',
	'smb_message_echoes',
	'smb_app_state_sync',
	'history',
] as const;

export const PLATFORM_EVENT_TYPES = [
	'campaign.started',
	'campaign.paused',
	'campaign.completed',
	'campaign.canceled',
	'conversation.assigned',
	'conversation.reopened',
	'conversation.status_changed',
	'contact.opted_out',
	'contact.opted_in',
] as const;

export const EVENT_TYPES = [...META_EVENT_TYPES, ...PLATFORM_EVENT_TYPES] as const;
export type EventType = (typeof EVENT_TYPES)[number];

const LABELS: Record<EventType, [name: string, description: string]> = {
	messages: ['Message Received', 'A customer sent a message to one of your numbers'],
	statuses: ['Message Status', 'A message you sent was sent, delivered, read or failed'],
	message_template_status_update: [
		'Template Status Updated',
		'Meta approved, rejected or paused a template',
	],
	message_template_quality_update: [
		'Template Quality Updated',
		'The quality rating of a template changed',
	],
	message_template_components_update: [
		'Template Components Updated',
		'The components of a template changed',
	],
	template_category_update: [
		'Template Category Updated',
		'Meta changed the category of a template',
	],
	phone_number_quality_update: [
		'Phone Number Quality Updated',
		'The quality rating or messaging limit of a number changed',
	],
	phone_number_name_update: [
		'Phone Number Name Updated',
		'Meta reviewed the display name of a number',
	],
	account_update: [
		'Account Updated',
		'The WhatsApp Business Account changed (for example, a ban or a policy issue)',
	],
	account_review_update: [
		'Account Review Updated',
		'Meta finished reviewing the WhatsApp Business Account',
	],
	account_alerts: ['Account Alert', 'Meta sent an alert about the WhatsApp Business Account'],
	business_capability_update: [
		'Business Capability Updated',
		'The messaging limits or capabilities of the business changed',
	],
	user_preferences: [
		'User Preferences Changed',
		'A customer stopped or resumed marketing messages in WhatsApp',
	],
	security: [
		'Security Event',
		'A security setting of a number changed (for example, two-step verification)',
	],
	message_deliveries: [
		'Message Deliveries (Messenger)',
		'A Messenger delivery event, listed because Meta has it in the catalog',
	],
	messaging_postbacks: [
		'Messaging Postbacks (Messenger)',
		'A Messenger postback, listed because Meta has it in the catalog',
	],
	smb_message_echoes: [
		'Business App Message Sent',
		'Your team sent a message from the WhatsApp Business app (coexistence)',
	],
	smb_app_state_sync: [
		'Business App Contacts Synced',
		'Contacts of the WhatsApp Business app were synced (coexistence)',
	],
	history: [
		'Business App History Synced',
		'Past messages of the WhatsApp Business app were synced (coexistence)',
	],
	'campaign.started': ['Campaign Started', 'A campaign started sending'],
	'campaign.paused': ['Campaign Paused', 'A campaign was paused, by hand or automatically'],
	'campaign.completed': ['Campaign Completed', 'A campaign finished sending'],
	'campaign.canceled': ['Campaign Canceled', 'A campaign was canceled'],
	'conversation.assigned': [
		'Conversation Assigned',
		'A conversation was assigned, transferred, released or handed over by the bot',
	],
	'conversation.reopened': ['Conversation Reopened', 'A resolved conversation was reopened'],
	'conversation.status_changed': [
		'Conversation Status Changed',
		'A conversation changed status (for example, resolved)',
	],
	'contact.opted_out': [
		'Contact Opted Out',
		'A contact withdrew consent for marketing, utility or all messages',
	],
	'contact.opted_in': [
		'Contact Opted In',
		'A contact gave consent for marketing, utility or all messages',
	],
};

export const eventOptions = EVENT_TYPES.map((value) => ({
	name: LABELS[value][0],
	value,
	description: LABELS[value][1],
}));

/** Same members, whatever the order. */
export function sameSet(a: readonly string[], b: readonly string[]): boolean {
	if (a.length !== b.length) return false;
	const set = new Set(a);
	return set.size === new Set(b).size && b.every((x) => set.has(x));
}
