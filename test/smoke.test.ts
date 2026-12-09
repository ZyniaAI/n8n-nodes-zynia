import { describe, expect, it } from 'vitest';
import pkg from '../package.json';

describe('package', () => {
	it('is a scoped n8n community package with no runtime dependencies', () => {
		expect(pkg.name).toBe('@zyniatech/n8n-nodes-zynia');
		expect(pkg.keywords).toContain('n8n-community-node-package');
		expect((pkg as Record<string, unknown>).dependencies).toBeUndefined();
		expect(pkg.license).toBe('MIT');
	});
});
