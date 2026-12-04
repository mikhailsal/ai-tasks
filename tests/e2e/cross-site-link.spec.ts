import { once } from 'node:events';
import { createServer } from 'node:http';
import { expect, test, type Page } from '@playwright/test';
import { projectBoardServer } from '../fixtures/project-board.js';

/** Another site (localhost against the app's 127.0.0.1) whose page links to `target`. */
async function linkingSite(target: string) {
  const site = createServer((_request, response) => {
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.end(`<!doctype html><a href="${target}">Открыть задачи</a>`);
  });
  site.listen(0, '127.0.0.1');
  await once(site, 'listening');
  const address = site.address();
  if (address === null || typeof address === 'string') throw new Error('No linking site port');
  return {
    origin: `http://localhost:${address.port}/`,
    close: () =>
      new Promise<void>((resolve) => {
        site.close(() => resolve());
        site.closeAllConnections();
      }),
  };
}

async function followLink(page: Page, origin: string) {
  await page.goto(origin);
  await page.getByRole('link', { name: 'Открыть задачи', exact: true }).click();
  await expect(page.getByText('ORIGIN_REJECTED')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('a link from another site opens the page on the first visit and once installed (QA F11)', async ({
  page,
}) => {
  const server = await projectBoardServer();
  const site = await linkingSite(`${server.origin}/projects`);
  try {
    await followLink(page, site.origin);
    await page.evaluate('navigator.serviceWorker.ready.then(() => undefined)');
    await expect
      .poll(() => page.evaluate('Boolean(navigator.serviceWorker.controller)'))
      .toBe(true);
    // The installed app's service worker now forwards the same link.
    await followLink(page, site.origin);
  } finally {
    await page.context().close();
    await site.close();
    await server.close();
  }
});
