import { expect, test, type Page } from '@playwright/test';
import { HINTS } from '../src/challenge-hints';

async function enter(page: Page): Promise<void> {
  await page.goto('.');
  await expect(page.locator('#challenge')).toBeVisible();
  await expect(page.locator('#student-code')).toBeVisible();
}

async function loadWorked(page: Page): Promise<void> {
  const disclosure = page.locator('#student-worked');
  if ((await disclosure.getAttribute('open')) === null) await disclosure.locator('summary').click();
  await page.locator('#student-load-worked').click();
}

async function runBatch(page: Page, trials: number): Promise<number> {
  await page.locator('#student-trials').fill(String(trials));
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 180_000 });
  await expect(page.locator('#student-completed')).toHaveText(String(trials));
  return Number(await page.locator('#student-wins').textContent());
}

test.describe('Python Challenge', () => {
  test.describe.configure({ mode: 'serial' });
  test.setTimeout(300_000);

  test('standard identity, order, immutable releases, lazy runtime and legacy links remain exact', async ({ page }) => {
    const pythonRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/pyodide/')) pythonRequests.push(request.url());
    });
    await enter(page);
    await expect(page.locator('.cl-hero + .challenge-callout a')).toHaveText(
      '🎯 Challenge — write your own attack in Python and measure it →',
    );
    await expect(page.locator('#challenge h2')).toHaveText('Challenge');
    await expect(page.locator('.challenge-kind')).toHaveText('Distinguish');
    await expect(page.locator('.challenge-level')).toHaveText('Beginner');
    await expect(page.locator('#challenge')).toHaveAttribute('data-language', 'python');
    await expect(page.locator('#challenge')).toHaveAttribute('data-runner-release', '2026.12.29.1');
    await expect(page.locator('#challenge')).toHaveAttribute('data-pyodide-version', '314.0.8');
    await expect(page.locator('input[name="student-language"]')).toHaveCount(0);
    await expect(page.locator('#student-code')).toHaveValue(/^def adversary\(oracle\) -> int:/);
    expect(await page.locator('[data-challenge-part]').evaluateAll((nodes) =>
      nodes.map((node) => (node as HTMLElement).dataset.challengePart),
    )).toEqual(['title', 'goal', 'intro', 'reference', 'editor', 'execution', 'results', 'solution', 'share', 'kit']);
    await expect(page.locator('#student-python-kit a')).toHaveAttribute('href', 'stego-suite-python-kit.zip');
    for (const anchor of ['student-adversary', 'attack-challenge', 'challenge']) {
      await page.goto(`#${anchor}`);
      await expect(page).toHaveURL(/#challenge$/);
      await expect(page.locator('#student-code')).toBeVisible();
    }
    expect(pythonRequests).toEqual([]);
  });

  test('known pair-count program succeeds nearly always while a constant guess stays at the fair baseline', async ({ page }) => {
    await enter(page);
    await loadWorked(page);
    const knownWins = await runBatch(page, 40);
    expect(knownWins).toBeGreaterThanOrEqual(38);
    await page.locator('#student-code').fill('def adversary(oracle) -> int:\n    return 0\n');
    const baselineWins = await runBatch(page, 100);
    expect(baselineWins).toBeGreaterThan(29);
    expect(baselineWins).toBeLessThan(71);
  });

  test('remembering earlier pictures and shifting the pairs both stay near the fair baseline', async ({ page }) => {
    await enter(page);
    // Under the old fixed cover this program won every game after the first cover: the cover came back.
    const remember = [
      'import sys',
      'def adversary(oracle) -> int:',
      '    rgb = oracle.image()["rgb"]',
      '    store = sys.modules.setdefault("_rows", type(sys)("_rows"))',
      '    seen = getattr(store, "seen", set())',
      '    store.seen = seen',
      '    row = bytes(rgb[:192])',
      '    guess = 0 if row in seen else 1',
      '    seen.add(row)',
      '    return guess',
      '',
    ].join('\n');
    await page.locator('#student-code').fill(remember);
    const remembered = await runBatch(page, 40);
    // Every cover is new, so the program returns 1 in every game: wins = number of fills, Binomial(40, 1/2).
    expect(remembered).toBeGreaterThanOrEqual(10);
    expect(remembered).toBeLessThanOrEqual(30);
    // Control: the worked program with the pairs (1,2), (3,4), ... instead of (0,1), (2,3), ...
    await loadWorked(page);
    const worked = await page.locator('#student-code').inputValue();
    const control = worked.replace('for even in range(0, 256, 2):', 'for even in range(1, 255, 2):');
    expect(control).not.toBe(worked);
    await page.locator('#student-code').fill(control);
    const controlWins = await runBatch(page, 40);
    expect(controlWins).toBeGreaterThanOrEqual(10);
    expect(controlWins).toBeLessThanOrEqual(30);
  });

  test('caught refusals still end the run, True counts as 1, and the panel opens below the sticky header', async ({ page }) => {
    await enter(page);
    for (const [source, message] of [
      ['def adversary(oracle) -> int:\n    oracle.image()\n    try:\n        oracle.image()\n    except Exception:\n        pass\n    return 1\n', 'image may be called once'],
      ['def adversary(oracle) -> int:\n    try:\n        oracle.image(0)\n    except Exception:\n        pass\n    return 1\n', 'image takes no argument'],
    ] as const) {
      await page.locator('#student-code').fill(source);
      await page.locator('#student-run').click();
      await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 180_000 });
      await expect(page.locator('#student-state')).toContainText(message);
      await expect(page.locator('#student-completed')).toHaveText('0');
    }
    await page.locator('#student-code').fill('def adversary(oracle) -> int:\n    oracle.image(None)\n    return True\n');
    await runBatch(page, 10);
    const guessedOne = Number(await page.locator('#student-bit0-guess1').textContent()) + Number(await page.locator('#student-bit1-guess1').textContent());
    expect(guessedOne).toBe(10);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('.');
    await page.locator('.challenge-callout a').click();
    await expect(page).toHaveURL(/#challenge$/);
    await expect.poll(async () => {
      const header = await page.locator('.cl-topbar').boundingBox();
      const panel = await page.locator('#challenge').boundingBox();
      return header && panel ? Math.round(panel.y - (header.y + header.height)) : -1;
    }).toBeGreaterThanOrEqual(0);
    // The lab draws buttons full width; in the panel they must not squeeze the editor's label.
    const label = await page.locator('#student-code-label').boundingBox();
    const reset = await page.locator('#student-reset').boundingBox();
    expect(label!.width).toBeGreaterThan(200);
    expect(reset!.width).toBeLessThan(300);
    const run = await page.locator('#student-run').boundingBox();
    const step = await page.locator('#student-step').boundingBox();
    expect(Math.abs(run!.y - step!.y)).toBeLessThan(4);
  });

  test('edits retire results, no-op events preserve them, reruns are fresh, and duplicates are ignored', async ({ page }) => {
    await enter(page);
    await page.locator('#student-code').fill('def adversary(oracle) -> int:\n    return 0\n');
    await page.locator('#student-trials').fill('10');
    await page.locator('#student-run').click();
    const first = await page.locator('#student-state').getAttribute('data-run-id');
    await page.locator('#student-run').dispatchEvent('click');
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 180_000 });
    await expect(page.locator('#student-batches-attempted')).toHaveText('1');
    await page.locator('#student-code').dispatchEvent('input');
    await page.locator('#student-trials').dispatchEvent('input');
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete');
    await expect(page.locator('#student-state')).toHaveAttribute('data-run-id', first!);
    await page.locator('#student-run').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 180_000 });
    const second = await page.locator('#student-state').getAttribute('data-run-id');
    expect(second).not.toBe(first);
    await expect(page.locator('#student-batches-attempted')).toHaveText('2');
    await page.locator('#student-code').fill('def adversary(oracle) -> int:\n    return 1\n');
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'retired');
    await expect(page.locator('#student-state')).toContainText('Run again');
  });

  test('fail-closed errors identify wrong types, oracle refusal, exception, timeout and oversized sharing', async ({ page }) => {
    await enter(page);
    for (const [source, message] of [
      ['def adversary(oracle) -> int:\n    return 2\n', 'must return the number 0 or 1'],
      ['def adversary(oracle) -> int:\n    oracle.image()\n    oracle.image()\n    return 0\n', 'image may be called once'],
      ["def adversary(oracle) -> int:\n    raise ValueError('student boom')\n", 'student boom'],
    ] as const) {
      await page.locator('#student-code').fill(source);
      await page.locator('#student-run').click();
      await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 180_000 });
      await expect(page.locator('#student-state')).toContainText(message);
      await expect(page.locator('#student-completed')).toHaveText('0');
    }
    await page.locator('#student-code').fill('def adversary(oracle) -> int:\n    while True:\n        pass\n');
    await page.locator('#student-run').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 180_000 });
    await expect(page.locator('#student-state')).toContainText('time limit');
    await page.locator('#student-code').fill('def adversary(oracle) -> int:\n    return 0\n');
    await runBatch(page, 10);
    await page.locator('#student-code').fill(`# ${'x'.repeat(9000)}\ndef adversary(oracle) -> int:\n    return 0\n`);
    await page.locator('#student-share').click();
    await expect(page.locator('#student-share-status')).toContainText('too long to share as a link');
  });

  test('runtime-load failure names the cause, links the kit, and recovers', async ({ page }) => {
    await page.route('**/pyodide/**', (route) => route.fulfill({ status: 404, body: 'gone' }));
    await enter(page);
    await page.locator('#student-code').fill('def adversary(oracle) -> int:\n    return 0\n');
    await page.locator('#student-run').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 60_000 });
    await expect(page.locator('#student-state')).toContainText('Python could not be loaded');
    await expect(page.locator('#student-python-fallback a')).toHaveAttribute('href', 'stego-suite-python-kit.zip');
    await page.unroute('**/pyodide/**');
    await runBatch(page, 10);
  });

  test('Share my solution puts only code in the fragment and never auto-runs it', async ({ page, context }) => {
    await enter(page);
    const source = 'def adversary(oracle) -> int:\n    return 1  # shared\n';
    await page.locator('#student-code').fill(source);
    await page.locator('#student-share').click();
    const link = await page.locator('#student-share-link').inputValue();
    const url = new URL(link);
    expect(url.search).toBe('');
    expect(url.hash.startsWith('#share=')).toBe(true);
    const second = await context.newPage();
    const requests: string[] = [];
    second.on('request', (request) => requests.push(request.url()));
    await second.goto(link);
    await expect(second.locator('#student-code')).toHaveValue(source);
    await expect(second.locator('#student-share-status')).toContainText('It has not been run');
    await expect(second.locator('#student-attempted')).toHaveText('0');
    expect(requests.some((request) => request.includes('share='))).toBe(false);
    expect(requests.some((request) => request.includes('/pyodide/'))).toBe(false);
  });
});

test('every exercise has its own three hints, opened one at a time above the solution', async ({ page }) => {
  await page.goto('./#challenge');
  const exercise = page.locator('#student-exercise');
  await expect(exercise).toBeVisible();
  const items = page.locator('#student-hint-list > li');
  const next = page.locator('#student-hint-next');
  const ids = await exercise.locator('option').evaluateAll((all) => all.map((option) => (option as HTMLOptionElement).value));
  expect([...ids].sort()).toEqual(Object.keys(HINTS).sort());
  for (const [id, hints] of Object.entries(HINTS)) {
    await exercise.selectOption(id);
    await expect(items).toHaveCount(0);
    for (const [index, text] of [hints.look, hints.idea, hints.outline].entries()) {
      await next.click();
      await expect(items).toHaveCount(index + 1);
      await expect(items.last().locator('p')).toHaveText(text);
    }
    await expect(next).toBeHidden();
  }
  expect(await page.locator('#student-hints').evaluate((hints) => hints.nextElementSibling?.id)).toBe('student-worked');
});
