import { describe, expect, it, vi } from 'vitest';

vi.mock('./router', () => ({ onNavigate: () => undefined }));
const { canReload } = await import('./update');

const page = (sheet: boolean, ...values: string[]) =>
  ({ querySelector: () => (sheet ? {} : null), querySelectorAll: () => values.map((value) => ({ value })) }) as unknown as Document;

describe('canReload', () => {
  it('reloads only where nothing can be lost', () => {
    expect(canReload('/', page(false, ''))).toBe(true);
    expect(canReload('/', page(true))).toBe(false);
    expect(canReload('/stats', page(false, '82'))).toBe(false);
    expect(canReload('/products/new', page(false))).toBe(false);
  });
});
