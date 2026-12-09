import type { MockInstance } from 'vitest';

// Vitest setup file

// Suppress console output during tests without replacing global.console,
// so that errors thrown inside console methods are still catchable.
let consoleSpy: { log: MockInstance; warn: MockInstance; error: MockInstance };

beforeAll(() => {
  consoleSpy = {
    log: vi.spyOn(console, 'log').mockImplementation(() => {}),
    warn: vi.spyOn(console, 'warn').mockImplementation(() => {}),
    error: vi.spyOn(console, 'error').mockImplementation(() => {}),
  };
});

afterAll(() => {
  consoleSpy.log.mockRestore();
  consoleSpy.warn.mockRestore();
  consoleSpy.error.mockRestore();
});
