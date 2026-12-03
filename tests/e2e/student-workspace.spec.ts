import { drawOnWhiteboard } from './whiteboard';
import { readDraftCheckpoint } from './draft-checkpoint';
import { expect, test } from '@playwright/test';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAKUlEQVR4nO3OIQEAAAACIP+f1hkWWEB6FgEBAQEBAQEBAQEBAQEBgXdgl/rw4unIZ5cAAAAASUVORK5CYII=', 'base64');
const photo = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG });

test('optional faces stay with their own question through Next, Skip and early finish', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/workspace?new=1');
  await page.getByLabel('Problem photos or PDFs').setInputFiles('examples/problems/01-brackets.png');
  await page.getByRole('button', { name: 'Let’s begin' }).click();

  const feelings = page.getByRole('group', { name: 'How did this question feel? (optional)' });
  const good = feelings.getByRole('button', { name: 'Good', exact: true });
  const okay = feelings.getByRole('button', { name: 'Okay', exact: true });
  const frown = feelings.getByRole('button', { name: 'Not great', exact: true });
  const next = page.getByRole('button', { name: 'Next', exact: true });
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  await expect(feelings.getByRole('button', { pressed: true })).toHaveCount(0);
  await good.click();
  await expect(next).toHaveCount(0);
  await expect(skip).toBeEnabled();
  await good.click();
  await expect(good).toHaveAttribute('aria-pressed', 'false');

  const answer = page.locator('input[name="s1-main"][value="A"]');
  await answer.check();
  await okay.click();
  await good.click();
  await expect.poll(async () => (await readDraftCheckpoint(page))?.feeling).toBe('smile');
  await page.reload();
  await expect(good).toHaveAttribute('aria-pressed', 'true');
  await expect(okay).toHaveAttribute('aria-pressed', 'false');
  await expect(answer).toBeChecked();
  await expect(skip).toHaveCount(0);
  await page.getByRole('button', { name: 'Fit to work' }).click();
  await page.screenshot({ path: 'artifacts/pilot/question-feelings-desktop.png', animations: 'disabled' });
  await next.click();

  await expect(page.getByText('Another example')).toBeVisible();
  await expect(feelings.getByRole('button', { pressed: true })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('input[name="s1-easier"][value="B"]').check();
  await frown.click();
  await expect(frown).toHaveAttribute('aria-pressed', 'true');
  await expect(skip).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear answer' }).click();
  await expect(next).toHaveCount(0);
  await expect(frown).toHaveAttribute('aria-pressed', 'true');
  await skip.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'artifacts/pilot/question-feelings-phone.png', animations: 'disabled' });
  await skip.click();

  await expect(page.getByText('Question 2 of 3')).toBeVisible();
  await expect(feelings.getByRole('button', { pressed: true })).toHaveCount(0);
  await okay.click();
  await page.getByRole('button', { name: 'DEMO: connect to tutor' }).click();
  await expect(page.getByRole('heading', { name: 'Tutor Brief' })).toBeVisible();
  const { workspace } = await (await request.get('/api/workspace')).json();
  expect(workspace.brief.results).toMatchObject([
    { probeId: 's1-main', feeling: 'smile', outcome: 'incorrect', selectedOptionId: 'A' },
    { probeId: 's1-easier', feeling: 'frown', outcome: 'skipped', selectedOptionId: null },
    { probeId: 's2-main', feeling: 'neutral', outcome: 'unanswered', selectedOptionId: null },
  ]);
  await page.setViewportSize({ width: 1280, height: 720 });
  const evidence = page.getByRole('region', { name: 'Confidence on the report' });
  await expect(evidence).toBeInViewport({ ratio: 1 });
  await expect(evidence).toContainText('1 skipped · 1 unanswered');
  await expect(evidence).toContainText('How questions felt · 1 “Good” · 1 “Okay” · 1 “Not great”');
  await expect(page.getByRole('region', { name: 'Suggested start' })).toContainText('For the Distributive property follow-up, the student chose “Not great”.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'artifacts/pilot/question-feelings-tutor.png', animations: 'disabled' });
  await page.getByText('Practice question results', { exact: true }).click();
  for (const label of ['Good', 'Okay', 'Not great']) {
    await expect(page.getByText(`Felt “${label}”`, { exact: true })).toBeVisible();
  }
});

test('Skip and “I\'m not sure” lead to different questions and different tutor observations', async ({ page }) => {
  await page.goto('/workspace?new=1');
  await page.getByLabel('Your math question').fill('Solve 2(x + 3) = 14.');
  await page.getByRole('button', { name: 'Let’s begin' }).click();

  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  const unsure = page.getByRole('radio', { name: "I'm not sure", exact: true });
  await expect(page.getByText('Question 1 of 3')).toBeVisible();
  await unsure.check();
  await expect(skip).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear answer' }).click();
  await skip.click();
  await expect(page.getByText('Question 2 of 3')).toBeVisible();
  await page.reload();
  await expect(unsure).not.toBeChecked();
  await unsure.check();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Another example')).toBeVisible();
  await skip.click();
  await expect(page.getByText('Question 3 of 3')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toHaveCount(0);
  await skip.click();

  await expect(page.getByRole('heading', { name: 'Tutor Brief' })).toBeVisible();
  await page.reload();
  const evidence = page.getByRole('region', { name: 'Confidence on the report' });
  await expect(evidence).toContainText('1 of 3 core practice questions answered');
  await expect(evidence).toContainText("0 incorrect · 1 “I'm not sure”");
  await expect(evidence).toContainText('3 skipped · 0 unanswered');
  await expect(evidence.getByText('How questions felt')).toHaveCount(0);
  const start = page.getByRole('region', { name: 'Suggested start' });
  await expect(start).toContainText('The student chose Skip 3 times.');
  await expect(start).toContainText('Would you like to start with your own question or try an example together?');
  await expect(start).toContainText('Inverse operations');
  await expect(start).toContainText('Follow-up skipped');
  await page.getByText('Practice question results', { exact: true }).click();
  await expect(page.getByText('Skipped', { exact: true })).toHaveCount(3);
});

test('intake gives the whiteboard the left half on desktop and its own tab on phones', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/workspace?new=1');
  const board = page.getByRole('region', { name: 'Whiteboard', exact: true });
  const problem = page.getByRole('region', { name: 'Your problem' });
  await expect(board.locator('canvas.excalidraw__canvas.interactive')).toBeVisible();
  const left = await board.boundingBox();
  const right = await problem.boundingBox();
  if (!left || !right) throw new Error('Both workspace panels should be visible');
  expect(Math.abs(left.width - right.width)).toBeLessThanOrEqual(1);
  expect(left.x + left.width).toBeCloseTo(right.x, 0);

  await page.setViewportSize({ width: 390, height: 844 });
  const question = page.getByLabel('Your math question');
  await question.fill('Solve 2x = 8.');
  await page.getByRole('button', { name: 'Whiteboard', exact: true }).click();
  await expect(board.locator('canvas.excalidraw__canvas.interactive')).toBeVisible();
  await page.getByRole('button', { name: 'Your problem', exact: true }).click();
  await expect(question).toHaveValue('Solve 2x = 8.');
});

test('batch upload stays in one workspace, persists selection and sends it without Next', async ({ page, request }) => {
  await page.goto('/workspace?new=1');
  await expect(page.getByText(/Practice questions help your tutor/)).toBeVisible();
  await page.getByLabel('Problem photos or PDFs').setInputFiles([photo('page-1.png'), photo('page-2.png')]);
  await expect(page.getByAltText('Preview of page-1.png')).toBeVisible();
  await expect(page.getByAltText('Preview of page-2.png')).toBeVisible();
  await expect(page.getByText(/same file appears more than once/)).toBeVisible();
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('mathify-pilot-events-v1') ?? '[]').filter((event: { eventName: string }) => event.eventName === 'draft_saved').length)).toBeGreaterThan(0);
  await page.reload();
  await expect(page.getByAltText('Preview of page-2.png')).toBeVisible();
  await page.getByRole('button', { name: 'Let’s begin' }).click();
  await expect(page.getByText('Question 1 of 3')).toBeVisible();
  const savedBeforeReload = await page.evaluate(() => JSON.parse(localStorage.getItem('mathify-pilot-events-v1') ?? '[]').filter((event: { eventName: string }) => event.eventName === 'draft_saved').length);
  await page.locator('input[name="s1-main"][value="B"]').check();
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('mathify-pilot-events-v1') ?? '[]').filter((event: { eventName: string }) => event.eventName === 'draft_saved').length)).toBeGreaterThan(savedBeforeReload);
  await page.reload();
  await expect(page.locator('input[name="s1-main"][value="B"]')).toBeChecked();
  await page.screenshot({ path: 'artifacts/pilot/student-desktop.png' });
  await expect(page.getByText('Loading uploaded images…')).toHaveCount(0);
  await page.getByRole('button', { name: 'DEMO: connect to tutor' }).click();
  await expect(page.getByRole('heading', { name: 'Tutor Brief' })).toBeVisible();
  const { workspace } = await (await request.get('/api/workspace')).json();
  expect(workspace.attachments).toHaveLength(2);
  expect(workspace.brief.core.attempted).toBe(1);
  expect(workspace.brief.results[0].selectedOptionId).toBe('B');
  expect(workspace.brief.retries.total).toBe(0);
});
test('phone practice questions retain the hint and answer while the student draws', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/workspace?new=1');
  await page.getByLabel('Your math question').fill('Solve 2(x + 3) = 14.');
  await page.getByRole('button', { name: 'Let’s begin' }).click();
  await expect(page.getByText('Question 1 of 3')).toBeVisible();
  await page.locator('input[name="s1-main"][value="IDK"]').check();
  await page.getByRole('button', { name: 'Show a hint' }).click();
  await expect.poll(async () => (await readDraftCheckpoint(page))?.hintOpened).toBe(true);
  await page.reload();
  await expect(page.getByText('Hint:', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Whiteboard', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Practice questions' })).toBeHidden();
  await drawOnWhiteboard(page);
  await page.getByRole('button', { name: 'Practice questions', exact: true }).click();
  await expect(page.locator('input[name="s1-main"][value="IDK"]')).toBeChecked();
  await expect(page.getByText('Hint:', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Whiteboard' })).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'DEMO: connect to tutor' }).click();
  await expect(page.getByRole('heading', { name: 'Tutor Brief' })).toBeVisible();
  await expect(page.getByAltText("Student's whiteboard")).toBeVisible();
  expect((await (await request.get('/api/workspace')).json()).workspace.brief.results[0].hintOpened).toBe(true);
});
test('a sixth file is rejected explicitly while existing files remain', async ({ page }) => {
  await page.goto('/workspace?new=1');
  await page.getByLabel('Problem photos or PDFs').setInputFiles([photo('kept.png')]);
  await expect(page.getByAltText('Preview of kept.png')).toBeVisible();
  await page.getByLabel('Problem photos or PDFs').setInputFiles(Array.from({ length: 5 }, (_, n) => photo(`${n}.png`)));
  await expect(page.getByRole('alert').filter({ hasText: 'up to 5 files' })).toBeVisible();
  await expect(page.getByAltText('Preview of kept.png')).toBeVisible();
  await expect(page.getByAltText('Preview of 0.png')).toHaveCount(0);
});
