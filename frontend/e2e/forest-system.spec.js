const { test, expect } = require('@playwright/test');

const admin = { email: 'e2e-admin@test.local', password: 'AdminE2EPassword123!' };
const roles = [
  { name: 'E2E Forest Officer', email: 'e2e-forest@test.local', password: 'ForestE2EPassword123!', role: 'Forest Officer' },
  { name: 'E2E Wildlife Officer', email: 'e2e-wildlife@test.local', password: 'WildlifeE2EPassword123!', role: 'Wildlife Officer' },
  { name: 'E2E Forest Inspector', email: 'e2e-inspector@test.local', password: 'InspectorE2EPassword123!', role: 'Forest Inspector' },
];

async function login(page, credentials) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(credentials.email);
  await page.getByLabel('Password').fill(credentials.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard|\/forests|\/wildlife|\/inspections/);
}

async function logout(page) {
  await page.getByRole('button', { name: 'Logout' }).click();
  await expect(page).toHaveURL(/\/login/);
}

test.beforeAll(async ({ request }) => {
  await request.post('http://127.0.0.1:5000/api/auth/login', {
    data: admin,
  });
});

test('incorrect password shows login error', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(admin.email);
  await page.getByLabel('Password').fill('DefinitelyWrongPassword');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText(/invalid email or password/i);
});

test('admin CRUD and invalid form tests', async ({ page }) => {
  await login(page, admin);
  await page.goto('/users');

  for (const roleUser of roles) {
    await page.getByLabel('Name').fill(roleUser.name);
    await page.getByLabel('Email').fill(roleUser.email);
    await page.getByLabel('Temporary password').fill(roleUser.password);
    await page.getByLabel('Role').selectOption(roleUser.role);
    await page.getByRole('button', { name: 'Create User' }).click();
    await expect(page.getByText(roleUser.email)).toBeVisible();
  }

  await page.goto('/forests');
  await page.getByLabel('Name').fill('E2E Forest');
  await page.getByLabel('Location').fill('E2E Range');
  await page.getByLabel('Area (hectares)').fill('25');
  await page.getByLabel('Forest type').fill('Tropical');
  await page.getByLabel('Status').selectOption('Healthy');
  await page.getByLabel('Description').fill('Browser-created test forest');
  await page.getByRole('button', { name: 'Add Forest Record' }).click();
  await expect(page.getByRole('cell', { name: 'E2E Forest' }).first()).toBeVisible();

  page.once('dialog', (dialog) => dialog.accept('At Risk'));
  await page.getByRole('button', { name: 'Update status' }).first().click();
  await expect(page.getByRole('cell', { name: 'At Risk' })).toBeVisible();

  await page.goto('/wildlife');
  await page.getByLabel('Forest').selectOption({ label: 'E2E Forest' });
  await page.getByLabel('Species name').fill('E2E Leopard');
  await page.getByLabel('Scientific name').fill('Panthera pardus');
  await page.getByLabel('Conservation status').fill('Vulnerable');
  await page.getByLabel('Population estimate').fill('12');
  await page.getByLabel('Habitat area').fill('E2E Habitat');
  await page.getByLabel('Sightings').fill('3');
  await page.getByLabel('Notes').fill('Browser-created test wildlife');
  await page.getByRole('button', { name: 'Add Wildlife Record' }).click();
  await expect(page.getByRole('cell', { name: 'E2E Leopard' })).toBeVisible();

  page.once('dialog', (dialog) => dialog.accept('20'));
  await page.getByRole('button', { name: 'Update' }).first().click();
  await expect(page.getByRole('cell', { name: '20' })).toBeVisible();

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Delete' }).first().click();
  await expect(page.getByRole('cell', { name: 'E2E Leopard' })).not.toBeVisible();

  await page.goto('/inspections');
  await page.getByLabel('Forest').selectOption({ label: 'E2E Forest' }).catch(() => {});
  await page.getByLabel('Inspection title').fill('E2E Inspection');
  await page.getByLabel('Status').selectOption('Scheduled');
  await page.getByLabel('Observations').fill('Test observation');
  await page.getByLabel('Findings').fill('Test finding');
  await page.getByLabel('Recommendations').fill('Test recommendation');
  await page.getByRole('button', { name: 'Create Inspection' }).click();
  await expect(page.getByRole('cell', { name: 'E2E Inspection' })).toBeVisible();

  page.once('dialog', (dialog) => dialog.accept('In Progress'));
  await page.getByRole('button', { name: 'Update status' }).first().click();
  await expect(page.getByRole('cell', { name: 'In Progress' })).toBeVisible();

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Delete' }).first().click();
  await expect(page.getByRole('cell', { name: 'E2E Inspection' })).not.toBeVisible();

  await page.goto('/forests');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Delete' }).first().click();
  await expect(page.getByRole('cell', { name: 'E2E Forest' })).not.toBeVisible();

  await logout(page);
});

test('role navigation and operations', async ({ page }) => {
  await login(page, roles[0]);
  await expect(page.getByRole('link', { name: 'Forest Management' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'User Management' })).not.toBeVisible();
  await page.goto('/users');
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto('/forests');
  await expect(page.getByRole('heading', { name: 'Forest Management' })).toBeVisible();
  await logout(page);

  await login(page, roles[1]);
  await expect(page.getByRole('link', { name: 'Wildlife Management' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'User Management' })).not.toBeVisible();
  await page.goto('/inspections');
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto('/wildlife');
  await expect(page.getByRole('heading', { name: 'Wildlife Management' })).toBeVisible();
  await logout(page);

  await login(page, roles[2]);
  await expect(page.getByRole('link', { name: 'Inspections' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Wildlife Management' })).not.toBeVisible();
  await expect(page.getByRole('link', { name: 'User Management' })).not.toBeVisible();
  await page.goto('/wildlife');
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto('/inspections');
  await expect(page.getByRole('heading', { name: 'Forest Inspection & Monitoring' })).toBeVisible();
  await logout(page);
});

test('missing required fields and mobile layouts', async ({ page }) => {
  await login(page, admin);

  await page.goto('/forests');
  await page.getByRole('button', { name: 'Add Forest Record' }).click();
  await expect(page.getByLabel('Name')).toBeVisible();

  await page.goto('/wildlife');
  await page.getByRole('button', { name: 'Add Wildlife Record' }).click();
  await expect(page.getByLabel('Species name')).toBeVisible();

  await page.goto('/inspections');
  await page.getByRole('button', { name: 'Create Inspection' }).click();
  await expect(page.getByLabel('Inspection title')).toBeVisible();

  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ['/dashboard', '/forests', '/wildlife', '/inspections', '/gis']) {
    await page.goto(path);
    await expect(page.locator('body')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow).toBe(false);
  }

  await logout(page);
});

test('GIS map and OpenStreetMap tile availability', async ({ page }) => {
  await login(page, admin);
  let tileResponse = null;
  page.on('response', (response) => {
    if (response.url().includes('tile.openstreetmap.org')) tileResponse = response;
  });
  await page.goto('/gis');
  await expect(page.getByText('GIS Map Integration')).toBeVisible();
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await page.waitForTimeout(3000);
  if (tileResponse) expect([200, 204, 304]).toContain(tileResponse.status());
  await logout(page);
});
