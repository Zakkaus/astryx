// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file DateRangeInputSheet.interaction.browser.spec.ts
 * @input The built DateRangeInput stories "With Value" (the default
 *   presentation) and "Touch Sheet", real touch input and the interaction
 *   harness
 * @output Interaction proofs for the range bottom sheet under a finger, in
 *   Chromium and WebKit: the default opens the sheet on a phone; a tap marks
 *   a start, a tap in a later month ends the range; Apply closes; the field's
 *   clear empties it; a tablet shows two months side by side; and under
 *   reduced motion a key into another month scrolls it into view at once
 * @position Interaction tests of DateRangeSheetFrame.tsx and RangeMonthList.tsx
 *   (`*.interaction.browser.spec.ts`, run by `pnpm test:interaction`)
 */

import {
  expect,
  test,
  type Locator,
  type Page,
} from '@astryxdesign/a11y-spec/playwright';
import {
  openStory,
  touchDriver,
  withStorybook,
  type TouchDriver,
} from '@astryxdesign/interaction-harness';

const storybook = withStorybook(test);

async function tapCenter(driver: TouchDriver, locator: Locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (box == null) {
    throw new Error('no box');
  }
  await driver.tap({x: box.x + box.width / 2, y: box.y + box.height / 2});
}

/** Waits until the open sheet's box stays put across 100 ms. */
async function untilSheetRests(page: Page) {
  const panel = page.locator('dialog[open] .astryx-bottom-sheet').first();
  let previous = JSON.stringify(await panel.boundingBox());
  for (let attempt = 0; attempt < 50; attempt++) {
    await page.waitForTimeout(100);
    const current = JSON.stringify(await panel.boundingBox());
    if (current === previous) {
      return;
    }
    previous = current;
  }
  throw new Error('the sheet never came to rest');
}

async function openSheet(page: Page, story: string) {
  await openStory(page, storybook(), story);
  const driver = await touchDriver(page);
  const trigger = page.locator('button[aria-haspopup="dialog"]').last();
  await trigger.waitFor();
  await tapCenter(driver, trigger);
  const sheet = page.getByRole('dialog', {name: /dates|period/i});
  await expect(sheet).toBeVisible();
  await untilSheetRests(page);
  return {driver, trigger, sheet};
}

function dayIn(sheet: Locator, iso: string): Locator {
  return sheet.locator(`button[data-date="${iso}"]`);
}

test('the default presentation opens the bottom sheet under a finger', async ({
  page,
}) => {
  const {sheet} = await openSheet(page, 'core-daterangeinput--with-value');
  await expect(
    sheet.getByRole('heading', {name: 'Report period'}),
  ).toBeVisible();
  // The month of the range's start opens at the top of the scroll.
  await expect(sheet.getByRole('grid', {name: 'March 2026'})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Previous month'})).toHaveCount(
    0,
  );
});

test('a tap marks a start, a tap in a later month ends the range, and Apply closes', async ({
  page,
}) => {
  const {driver, trigger, sheet} = await openSheet(
    page,
    'core-daterangeinput--with-value',
  );
  const apply = sheet.getByRole('button', {name: 'Apply'});
  await tapCenter(driver, dayIn(sheet, '2026-03-28'));
  await expect(apply).toHaveAttribute('aria-disabled', 'true');
  // The field keeps its range until the end is picked.
  await expect(trigger).toHaveText(/Mar 10/);
  const april = dayIn(sheet, '2026-04-03');
  await tapCenter(driver, april);
  await expect(trigger).toHaveText(/Mar 28.*Apr 3/);
  await expect(apply).not.toHaveAttribute('aria-disabled', 'true');
  await expect(
    sheet.locator('button[data-date="2026-03-31"]').locator('..'),
  ).toHaveAttribute('aria-selected', 'true');
  await tapCenter(driver, apply);
  await expect(sheet).toBeHidden();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toHaveText(/Mar 28.*Apr 3/);
});

test('one weekday row draws above the months; each grid keeps hidden column headers', async ({
  page,
}) => {
  const {sheet} = await openSheet(page, 'core-daterangeinput--touch-sheet');
  const july = sheet.getByRole('grid', {name: 'July 2026'});
  await expect(july).toBeVisible();
  // The grid's headers are there for assistive technology and draw nothing.
  const headerBoxes = await july.getByRole('columnheader').evaluateAll(cells =>
    cells.map(cell => {
      const box = cell.getBoundingClientRect();
      return Math.max(box.width, box.height);
    }),
  );
  expect(headerBoxes).toHaveLength(7);
  for (const size of headerBoxes) {
    expect(size).toBeLessThanOrEqual(1);
  }
  // The sheet's own row draws the seven names once, above the months.
  const drawnRows = await sheet.evaluate(
    dialog =>
      Array.from(dialog.querySelectorAll('[aria-hidden="true"]')).filter(
        row =>
          row.closest('[role="grid"]') == null &&
          row.children.length === 7 &&
          row.getBoundingClientRect().height > 8,
      ).length,
  );
  expect(drawnRows).toBe(1);
});

test('a focused day stays mounted and focused when its month scrolls away', async ({
  page,
}) => {
  const {sheet} = await openSheet(page, 'core-daterangeinput--touch-sheet');
  const day = dayIn(sheet, '2026-07-15');
  await day.focus();
  await expect(day).toBeFocused();
  await sheet.evaluate(dialog => {
    const scroller = Array.from(dialog.querySelectorAll('*')).find(
      element =>
        getComputedStyle(element).overflowY === 'auto' &&
        element.scrollHeight > element.clientHeight,
    );
    if (scroller == null) {
      throw new Error('no sheet scroller');
    }
    scroller.scrollTop += 9000;
  });
  // Far months mount, and the focused day's month stays mounted with them.
  await expect(
    sheet.getByRole('grid', {name: /\b20(2[89]|3\d)\b/}).first(),
  ).toBeAttached();
  await expect(sheet.getByRole('grid', {name: 'July 2026'})).toBeAttached();
  await page.waitForTimeout(300);
  await expect(day).toBeFocused();
  expect(
    await page.evaluate(
      () => document.activeElement?.closest('dialog[open]') != null,
    ),
  ).toBe(true);
});

test('the field clear empties the range', async ({page}) => {
  await openStory(page, storybook(), 'core-daterangeinput--with-value');
  const driver = await touchDriver(page);
  const trigger = page.locator('button[aria-haspopup="dialog"]').last();
  await tapCenter(driver, page.getByRole('button', {name: /clear/i}));
  await expect(trigger).toHaveText('Select date range');
});

test.describe('on a tablet', () => {
  test.use({viewport: {width: 820, height: 1180}});

  test('two months sit side by side, each under its weekday row', async ({
    page,
  }) => {
    const {sheet} = await openSheet(page, 'core-daterangeinput--touch-sheet');
    const july = sheet.getByRole('grid', {name: 'July 2026'});
    const august = sheet.getByRole('grid', {name: 'August 2026'});
    await expect(july).toBeVisible();
    await expect(august).toBeVisible();
    const julyBox = await july.boundingBox();
    const augustBox = await august.boundingBox();
    if (julyBox == null || augustBox == null) {
      throw new Error('no grid boxes');
    }
    // The opening month is the first column, and both months are on screen.
    const sheetBox = await sheet.boundingBox();
    if (sheetBox == null) {
      throw new Error('no sheet box');
    }
    expect(julyBox.x).toBeGreaterThanOrEqual(sheetBox.x);
    expect(augustBox.x + augustBox.width).toBeLessThanOrEqual(
      sheetBox.x + sheetBox.width,
    );
    expect(Math.abs(julyBox.y - augustBox.y)).toBeLessThan(1);
    expect(augustBox.x).toBeGreaterThan(julyBox.x + julyBox.width);
    expect(Math.abs(julyBox.width - augustBox.width)).toBeLessThan(1);
    await expect(july.getByRole('columnheader')).toHaveCount(7);
    await expect(july.getByRole('columnheader').first()).toBeVisible();
  });
});

test.describe('under reduced motion', () => {
  test.use({contextOptions: {reducedMotion: 'reduce'}});

  test('a key into the next month brings it into view at once', async ({
    page,
  }) => {
    const {sheet} = await openSheet(page, 'core-daterangeinput--touch-sheet');
    const last = dayIn(sheet, '2026-07-31');
    await last.focus();
    await page.keyboard.press('ArrowRight');
    const next = dayIn(sheet, '2026-08-01');
    await expect(next).toBeFocused();
    // One frame after the key, the month is already in view: nothing scrolls
    // over time.
    const positions = await page.evaluate(async () => {
      const read = () =>
        document
          .querySelector('button[data-date="2026-08-01"]')
          ?.getBoundingClientRect().top ?? null;
      const first = read();
      await new Promise(resolve => requestAnimationFrame(resolve));
      await new Promise(resolve => requestAnimationFrame(resolve));
      return [first, read()];
    });
    expect(positions[0]).not.toBeNull();
    expect(positions[0]).toBe(positions[1]);
  });
});
