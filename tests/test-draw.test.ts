import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TEST_PREPARE_ONLY_FLAG, testPrepareOnly } from '../src/debug/testDraw';

describe('frames on request stays a test-harness mode', () => {
  it('needs WebDriver and the boolean flag together', () => {
    expect(testPrepareOnly({ webdriver: true }, { [TEST_PREPARE_ONLY_FLAG]: true })).toBe(true);
    // a player's browser: no WebDriver, whatever a page script or extension put on window
    expect(testPrepareOnly({ webdriver: false }, { [TEST_PREPARE_ONLY_FLAG]: true })).toBe(false);
    expect(testPrepareOnly({}, { [TEST_PREPARE_ONLY_FLAG]: true })).toBe(false);
    // WebDriver alone (every Playwright case that does not opt in) keeps painting
    expect(testPrepareOnly({ webdriver: true }, {})).toBe(false);
    // values a URL parameter, storage or a save could carry are strings or numbers, never `true`
    for (const v of ['true', '1', 1, 'yes', {}]) expect(testPrepareOnly({ webdriver: true }, { [TEST_PREPARE_ONLY_FLAG]: v })).toBe(false);
  });

  it('is read only through the gate, from window, never from URL, storage or saves', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|js)$/.test(name)) files.push(p);
      }
    };
    walk('src');
    const readers = files.filter((f) => readFileSync(f, 'utf8').includes(TEST_PREPARE_ONLY_FLAG));
    expect(readers.map((f) => f.replaceAll('\\', '/'))).toEqual(['src/debug/testDraw.ts']);
    const gate = readFileSync('src/debug/testDraw.ts', 'utf8');
    expect(gate).not.toMatch(/localStorage|sessionStorage|location|URLSearchParams|params/);
    const boot = readFileSync('src/boot.ts', 'utf8');
    expect(boot).toContain('const prepareOnly = testPrepareOnly(navigator, window);');
    expect(files.filter((f) => /testPrepareOnly\(/.test(readFileSync(f, 'utf8')) && !f.endsWith('testDraw.ts')).map((f) => f.replaceAll('\\', '/'))).toEqual(['src/boot.ts']);
  });
});
