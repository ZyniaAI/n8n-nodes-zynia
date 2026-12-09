// Copies the gateway's public OpenAPI document into contract/openapi.json.
// Usage: npm run contract -- https://gateway.zynia.io
import { writeFile } from 'node:fs/promises';

const base = (process.argv[2] ?? '').replace(/\/+$/, '');
if (!/^https:\/\//.test(base)) {
	console.error('Usage: npm run contract -- https://<gateway host>');
	process.exit(1);
}
const res = await fetch(`${base}/v1/openapi.json`);
if (!res.ok) {
	console.error(`GET ${base}/v1/openapi.json -> ${res.status}`);
	process.exit(1);
}
let doc;
try {
	doc = await res.json();
} catch {
	console.error(`GET ${base}/v1/openapi.json did not return JSON`);
	process.exit(1);
}
if (!doc || typeof doc !== 'object' || !doc.paths || typeof doc.paths !== 'object') {
	console.error(`GET ${base}/v1/openapi.json is not an OpenAPI document (no "paths" object)`);
	process.exit(1);
}
doc.servers = [{ url: 'https://gateway.zynia.io/v1' }];
await writeFile(
	new URL('../contract/openapi.json', import.meta.url),
	JSON.stringify(doc, null, 2) + '\n',
);
console.log(
	`contract/openapi.json: OpenAPI ${doc.openapi}, ${Object.keys(doc.paths).length} paths`,
);
