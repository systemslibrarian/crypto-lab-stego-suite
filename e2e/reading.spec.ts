import { expect, test } from '@playwright/test';

const expected = [
  ['doi:10.1007/10719724_5', 'https://doi.org/10.1007/10719724_5'],
  ['doi:10.1117/12.465263', 'https://doi.org/10.1117/12.465263'],
  ['doi:10.1007/3-540-45496-9_21', 'https://doi.org/10.1007/3-540-45496-9_21'],
  ['doi:10.1007/978-1-4684-4730-9_5', 'https://doi.org/10.1007/978-1-4684-4730-9_5'],
  ['doi:10.1109/5.771065', 'https://doi.org/10.1109/5.771065'],
  ['doi:10.1109/TIFS.2012.2190402', 'https://doi.org/10.1109/TIFS.2012.2190402'],
  ['doi:10.1186/1687-417x-2014-1', 'https://doi.org/10.1186/1687-417x-2014-1'],
  ['doi:10.48550/arXiv.1410.6656', 'https://doi.org/10.48550/arXiv.1410.6656'],
] as const;

test('Further reading is visible on initial load outside main in pinned order', async ({ page }) => {
  await page.goto('.');
  const section = page.locator('#further-reading');
  await expect(section).toBeVisible();
  await expect(section.getByRole('heading', { name: 'Further reading' })).toBeVisible();
  await expect(page.locator('main #further-reading')).toHaveCount(0);
  const links = section.locator('a');
  await expect(links).toHaveCount(expected.length);
  for (let index = 0; index < expected.length; index += 1) {
    await expect(links.nth(index)).toHaveText(expected[index]![0]);
    await expect(links.nth(index)).toHaveAttribute('href', expected[index]![1]);
  }
});
