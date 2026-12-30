import { expect, test, type Page } from '@playwright/test';

/** Walks one rental from application to deposit refund, in the browser, against the local server. */
const API = 'http://localhost:4000';
const photo = {
  name: 'room.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  ),
};

const localDate = (offsetDays: number) => {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d);
};

async function signInAs(page: Page, name: string) {
  const out = page.getByRole('button', { name: 'Sign out' });
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  if (await out.isVisible()) await out.click();
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name }).click();
  await expect(out).toBeVisible();
}

async function inspect(page: Page, change: Record<string, string> = {}) {
  const selects = page.getByRole('combobox', { name: /condition$/ });
  await expect(selects.first()).toBeVisible();
  for (const select of await selects.all()) {
    const label = (await select.getAttribute('aria-label')) ?? '';
    await select.selectOption(change[label.replace(': condition', '')] ?? 'GOOD');
  }
  for (const target of ['Living room, Walls and ceiling', 'Kitchen, Appliances', 'Bedroom, Floor', 'Bathroom, Floor']) {
    const before = await page.getByRole('img', { name: target }).count();
    await page.getByLabel(`${target}: add photo`).setInputFiles(photo);
    await expect(page.getByRole('img', { name: target })).toHaveCount(before + 1);
  }
}

test('apply, sign, move in and move out with a roommate', async ({ page, request }) => {
  // Apply
  await signInAs(page, 'Ana Tenant');
  await page.getByRole('link', { name: 'Rentals', exact: true }).click();
  await page.getByRole('link', { name: 'Apply for Unit 101, Riverbend Lofts' }).click();
  await page.getByLabel('Phone').fill('614-555-0100');
  await page.getByLabel('Employer').fill('Example Co');
  await page.getByLabel('Monthly income before tax ($)').fill('5,000');
  await page.getByRole('button', { name: 'Add a roommate' }).click();
  await page.getByLabel('Roommate 1 name').fill('Ben Roommate');
  await page.getByLabel('Roommate 1 email').fill('ben@example.com');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Apply and pay $40.00' }).click();
  await expect(page.getByText('A property manager is reading your application')).toBeVisible();
  const applicationUrl = page.url();

  // A manager reviews it, because the roommate has not been screened
  await signInAs(page, 'Morgan Manager');
  await page.goto('/manage');
  await page.getByRole('link', { name: 'Ana Tenant' }).click();
  await expect(page.getByText('have not been screened')).toBeVisible();
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Approved', { exact: true })).toBeVisible();

  // Sign
  await signInAs(page, 'Ana Tenant');
  await page.goto(applicationUrl);
  await page.getByRole('button', { name: 'Reserve and create lease' }).click();
  await page.getByLabel('Type your full name: Ana Tenant').fill('Ana Tenant');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Sign the lease' }).click();
  await expect(page.getByText('Waiting for: Ben Roommate.')).toBeVisible();
  const leaseUrl = page.url();
  await signInAs(page, 'Ben Roommate');
  await page.goto(leaseUrl);
  await page.getByLabel('Type your full name: Ben Roommate').fill('ben roommate');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Sign the lease' }).click();

  // Pay
  await signInAs(page, 'Ana Tenant');
  await page.goto(leaseUrl);
  await page.getByRole('button', { name: /from my bank$/ }).click();
  await expect(page.getByText('The bank is moving the money')).toBeVisible();
  await page.getByRole('button', { name: 'Clear payment' }).click();

  // Move in
  await page.getByRole('button', { name: 'Get my temporary PIN' }).click();
  await expect(page.getByTestId('pin')).toHaveText(/^\d{6}$/);
  await page.getByRole('button', { name: 'I saved my PIN' }).click();
  await inspect(page);
  await page.getByRole('button', { name: 'Finish and get my PIN' }).click();
  await expect(page.getByText('This is your permanent PIN.')).toBeVisible();
  await page.getByRole('button', { name: 'I saved my PIN' }).click();
  await expect(page.getByText('Active', { exact: true })).toBeVisible();

  // Give notice for 45 days from now, then jump the local server there. Rent is charged on the way.
  const moveOut = localDate(45);
  await page.getByLabel('Move-out date').fill(moveOut);
  await page.getByRole('button', { name: 'Give notice' }).click();
  await expect(page.getByText('Moving out', { exact: true })).toBeVisible();
  expect((await request.post(`${API}/local/clock?date=${moveOut}`)).ok()).toBe(true);
  await page.reload();
  await expect(page.getByText('Monthly rent').first()).toBeVisible();

  // Final inspection and deposit
  await signInAs(page, 'Morgan Manager');
  await page.goto(leaseUrl);
  await inspect(page, { 'Kitchen, Appliances': 'DAMAGED' });
  await page.getByRole('button', { name: 'Finish final inspection' }).click();
  await expect(page.getByRole('heading', { name: 'Kitchen, Appliances' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Before: Kitchen, Appliances' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'After: Kitchen, Appliances' })).toBeVisible();
  await page.getByLabel('Deduct for Kitchen, Appliances').fill('150');
  await page.getByLabel('Damage to Kitchen, Appliances').fill('Broken oven door');
  await page.getByRole('button', { name: 'Post deductions and send refund' }).click();
  await expect(page.getByText('Closed', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open the itemized statement (PDF)' })).toBeVisible();
  await expect(page.getByText('$1,050.00').first()).toBeVisible();
});

test('counts a browser once', async ({ page, browser }) => {
  const count = async (p: Page) => {
    await p.goto('/');
    const label = await p.getByLabel(/unique visitors$/).getAttribute('aria-label');
    return Number.parseInt((label ?? '').replaceAll(',', ''), 10);
  };
  const first = await count(page);
  expect(await count(page)).toBe(first);
  const other = await browser.newContext();
  const second = await other.newPage();
  await second.goto('http://localhost:5173/');
  await expect(second.getByLabel(`${first + 1} unique visitors`)).toBeVisible();
  await second.setViewportSize({ width: 360, height: 700 });
  await second.getByRole('navigation', { name: 'Footer' }).scrollIntoViewIfNeeded();
  if (process.env.SHOT) await second.screenshot({ path: process.env.SHOT });
  await other.close();
});
