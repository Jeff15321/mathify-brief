import { expect, test, type Page } from '@playwright/test';

async function beginPractice(page: Page) {
  await page.goto('/workspace?new=1');
  await page.getByLabel('Problem photos or PDFs').setInputFiles('examples/problems/01-brackets.png');
  await page.getByRole('button', { name: 'Let’s begin' }).click();
  await expect(page.getByText('Question 1 of 3', { exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test('a typical practice question and its action fit together on each screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await beginPractice(page);
  const question = page.getByRole('region', { name: 'Practice questions', exact: true });
  const feelings = question.getByRole('group', { name: 'How did this question feel? (optional)' });
  const unsure = question.getByRole('radio', { name: "I'm not sure" });
  for (const [device, width, height] of [
    ['phone', 390, 844], ['laptop', 1280, 720], ['tablet', 820, 1180],
  ] as const) {
    await test.step(device, async () => {
      await page.setViewportSize({ width, height });
      if (device === 'laptop') {
        await page.getByRole('button', { name: 'Fit to work' }).click();
        // The uploaded worksheet has dark printed text. Wait for its canvas paint.
        const drawing = page.locator('canvas.excalidraw__canvas.static');
        await expect.poll(() => drawing.evaluate((canvas: HTMLCanvasElement) => {
          const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
          for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i + 3] === 255 && pixels[i] < 75 && pixels[i + 1] < 75 && pixels[i + 2] < 75) return true;
          }
          return false;
        })).toBe(true);
        await unsure.check();
        await feelings.getByRole('button', { name: 'Okay' }).click();
      }
      if (device === 'tablet') await question.getByRole('button', { name: 'Show a hint' }).click();
      const action = question.getByRole('button', { name: device === 'phone' ? 'Skip' : 'Next', exact: true });
      await expect(question.getByRole('heading', { name: 'Practice while you wait' })).toBeInViewport({ ratio: 1 });
      await expect(action).toBeInViewport({ ratio: 1 });
      await expect(feelings).toBeInViewport({ ratio: 1 });
      await expect(question.getByRole('button', { name: 'DEMO: connect to tutor' })).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `artifacts/pilot/practice-fit-${device}.png`, animations: 'disabled' });
    });
  }
});

test('wide math and an open hint scroll locally on narrow screens and in a reduced question panel', async ({ page }) => {
  await beginPractice(page);
  const numerator = '8'.repeat(120);
  const fraction = `$\\frac{${numerator}}{3}$`;
  await page.route('**/api/workspace', async route => {
    const response = await route.fetch();
    const body = await response.json();
    const probe = body.workspace.probing.current;
    probe.questionMarkdown = `How would you estimate ${fraction}?`;
    probe.options[0].textMarkdown = `Start with ${fraction}.`;
    probe.hint = `Look at the size of the numerator in ${fraction} before dividing.`;
    await route.fulfill({ response, json: body });
  });
  await page.reload();
  const panel = page.getByRole('region', { name: 'Practice questions', exact: true });
  await panel.getByRole('button', { name: 'Show a hint' }).click();
  for (const [width, height] of [[320, 568], [667, 375], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    if (width === 1024) await page.getByRole('button', { name: 'Expand Whiteboard' }).click();
    const skip = panel.getByRole('button', { name: 'Skip', exact: true });
    await skip.scrollIntoViewIfNeeded();
    await expect(skip).toBeInViewport({ ratio: 1 });
    expect(await panel.evaluate(section => {
      const bounds = section.getBoundingClientRect();
      return [...section.querySelectorAll('button, label, fieldset')].every(control => {
        const box = control.getBoundingClientRect();
        return box.left >= bounds.left && box.right <= bounds.right;
      });
    })).toBe(true);
    const fractions = panel.locator('.katex').filter({ hasText: numerator });
    await expect(fractions).toHaveCount(3);
    const mathScrollsLocally = await fractions.evaluateAll(formulas => formulas.every(formula => {
      for (let box = formula.parentElement; box && box.tagName !== 'SECTION'; box = box.parentElement) {
        if (getComputedStyle(box).overflowX === 'auto' && box.scrollWidth > box.clientWidth) {
          box.scrollLeft = box.scrollWidth;
          return box.scrollLeft > 0 && !box.querySelector('button, input');
        }
      }
      return false;
    }));
    expect(mathScrollsLocally, `question, answer, and hint at ${width}×${height}`).toBe(true);
  }
  await panel.getByRole('radio', { name: "I'm not sure" }).check();
  await panel.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Another example')).toBeInViewport();
});
