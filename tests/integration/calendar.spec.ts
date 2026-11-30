import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';

const backendRequire = createRequire(path.resolve('../language-now-hub-backend/package.json'));
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8180';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9199';
const firebase = backendRequire('firebase-admin');
const app = firebase.initializeApp({ projectId: 'demo-calendar-e2e' }, 'playwright-calendar');
const db = app.firestore();
const API = 'http://127.0.0.1:3101/api/v1';
const password = 'CalendarTest123!';
const nextMonday = new Date();
nextMonday.setDate(nextMonday.getDate() + ((8 - nextMonday.getDay()) % 7 || 7));
const week = `${nextMonday.getFullYear()}-${String(nextMonday.getMonth() + 1).padStart(2, '0')}-${String(nextMonday.getDate()).padStart(2, '0')}`;
const slotRef = (hour: number, day = 0) => db.doc(`availability/teacher/slots/${week}_d${day}_h${hour}`);

async function loginApi(request: APIRequestContext, role: string) {
  const response = await request.post(`${API}/auth/login`, { data: { email: `${role}@calendar.test`, password } });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()).idToken as string;
}
async function login(page: Page, role: string) {
  await page.goto('/platform/login');
  await page.getByLabel('Email', { exact: true }).fill(`${role}@calendar.test`);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await expect(page).toHaveURL(new RegExp(`/platform/${role}$`));
}
async function openWeek(page: Page, role: 'teacher' | 'admin') {
  await page.goto(role === 'teacher' ? '/platform/teacher/availability' : '/platform/admin/teachers');
  const response = page.waitForResponse(r => r.url().includes(`/availability/${role === 'teacher' ? 'my' : 'teacher/teacher'}/${week}`) && r.request().method() === 'GET');
  await page.getByRole('button', { name: 'Next week', exact: true }).first().click();
  expect((await response).ok()).toBeTruthy();
}
async function setSlot(hour: number, type = 'virtual', dayIndex = 0) {
  await slotRef(hour, dayIndex).set({ teacherId: 'teacher', weekStart: week, dayIndex, hourIndex: hour, type,
    status: 'available', origin: 'manual', createdAt: firebase.firestore.Timestamp.now(), updatedAt: firebase.firestore.Timestamp.now() });
}

test.beforeEach(async ({ request }) => {
  // Fixed local URLs + a demo project make accidentally wiping real data impossible.
  expect((await request.delete('http://127.0.0.1:8180/emulator/v1/projects/demo-calendar-e2e/databases/(default)/documents')).ok()).toBeTruthy();
  expect((await request.delete('http://127.0.0.1:9199/emulator/v1/projects/demo-calendar-e2e/accounts')).ok()).toBeTruthy();
  for (const role of ['admin', 'teacher', 'student']) {
    await app.auth().createUser({ uid: role, email: `${role}@calendar.test`, password, displayName: `Calendar ${role}` });
    await app.auth().setCustomUserClaims(role, { role });
    await db.doc(`users/${role}`).set({ uid: role, email: `${role}@calendar.test`, displayName: `Calendar ${role}`, role,
      languages: ['English'], ...(role === 'student' ? { assignedTeacherId: 'teacher' } : {}), createdAt: firebase.firestore.Timestamp.now() });
  }
  await db.doc('credit_wallets/student').set({ userId: 'student', balance: 20, totalPurchased: 20, updatedAt: firebase.firestore.Timestamp.now() });
});

test('real login and teacher create/delete survive reload and week changes', async ({ page }) => {
  await login(page, 'teacher');
  await openWeek(page, 'teacher');
  const cell = page.locator('[data-slot-cell="0-8"]');
  await cell.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Virtual', exact: true }).click();
  await expect(cell.getByText('Virtual', { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect.poll(async () => (await slotRef(8).get()).data()?.status).toBe("available");
  await cell.click();
  await page.getByRole('button', { name: 'Yes, remove', exact: true }).click();
  await expect(cell.getByText('Virtual', { exact: true })).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Next week', exact: true }).first().click();
  await expect(cell.getByText('Virtual', { exact: true })).toHaveCount(0);
  expect((await slotRef(8).get()).data().deleted).toBe(true);
});

test('admin deletion of recurring availability remains deleted after reload', async ({ page }) => {
  await db.doc('availabilityTemplates/teacher/slots/0_8').set({ teacherId: 'teacher', dayIndex: 0, hourIndex: 8, type: 'virtual' });
  await login(page, 'admin');
  await openWeek(page, 'admin');
  const cell = page.locator('[data-slot-cell="0-8"]');
  await expect(cell.getByText('Virtual', { exact: true })).toBeVisible();
  await cell.click();
  await page.getByRole('button', { name: 'Remove this slot', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Edit Slot' })).not.toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Next week', exact: true }).click();
  await expect(cell.getByText('Virtual', { exact: true })).toHaveCount(0);
  expect((await slotRef(8).get()).data().deleted).toBe(true);
  expect((await db.doc('availabilityTemplates/teacher/slots/0_8').get()).exists).toBe(true);
});

test('teacher sees actual travel validation and can retry a valid class type', async ({ page }) => {
  await setSlot(9, 'in-person');
  await login(page, 'teacher');
  await openWeek(page, 'teacher');
  await page.locator('[data-slot-cell="0-8"]').click();
  const picker = page.getByRole('dialog');
  await picker.getByRole('button', { name: 'Virtual', exact: true }).click();
  await expect(picker.getByRole('alert')).toContainText('travel');
  expect((await slotRef(8).get()).exists).toBe(false);
  await picker.getByRole('button', { name: 'In-Person', exact: true }).click();
  await expect(picker).not.toBeVisible();
  expect((await slotRef(8).get()).data().type).toBe('in-person');
});

test('real API denies cross-role writes and enforces teacher notice', async ({ request }) => {
  const teacher = await loginApi(request, 'teacher');
  const student = await loginApi(request, 'student');
  const body = { weekStart: week, dayIndex: 0, hourIndex: 8, type: 'virtual' };
  for (const token of [teacher, student]) {
    const denied = await request.post(`${API}/availability/teacher/teacher`, { headers: { Authorization: `Bearer ${token}` }, data: body });
    expect(denied.status()).toBe(403);
  }
  const denied = await request.post(`${API}/availability/my`, { headers: { Authorization: `Bearer ${student}` }, data: body });
  expect(denied.status()).toBe(403);
  const past = await request.post(`${API}/availability/my`, { headers: { Authorization: `Bearer ${teacher}` }, data: { ...body, weekStart: '2020-01-06' } });
  expect(past.status()).toBe(403);
  expect(await past.text()).toContain('48 hours');
});

test('concurrent mixed availability writes cannot bypass the travel rule', async ({ request }) => {
  const token = await loginApi(request, 'teacher');
  const headers = { Authorization: `Bearer ${token}` };
  const responses = await Promise.all([
    request.post(`${API}/availability/my`, { headers, data: { weekStart: week, dayIndex: 0, hourIndex: 8, type: 'virtual' } }),
    request.post(`${API}/availability/my`, { headers, data: { weekStart: week, dayIndex: 0, hourIndex: 9, type: 'in-person' } }),
  ]);
  expect(responses.map(r => r.status()).sort()).toEqual([201, 400]);
});

test('student reservation and repeated admin cancellation refund exactly once in Firestore', async ({ request }) => {
  await setSlot(8);
  const student = await loginApi(request, 'student');
  const admin = await loginApi(request, 'admin');
  const booked = await request.post(`${API}/bookings`, { headers: { Authorization: `Bearer ${student}` },
    data: { weekStart: week, dayIndex: 0, hourIndex: 8, type: 'virtual', mode: 'fixed', isRecurring: false } });
  expect(booked.status(), await booked.text()).toBe(201);
  const booking = await booked.json();
  expect((await db.doc('credit_wallets/student').get()).data().balance).toBe(19);
  const cancelled = await Promise.all([1, 2].map(() => request.post(`${API}/bookings/${booking.id}/admin-cancel`, {
    headers: { Authorization: `Bearer ${admin}` }, data: { refundCredit: true },
  })));
  for (const result of cancelled) expect(result.status(), await result.text()).toBe(201);
  expect((await db.doc('credit_wallets/student').get()).data().balance).toBe(20);
  expect((await slotRef(8).get()).data().deleted).toBe(true);
});

test('student cannot reschedule into an occupied slot or lose the original reservation', async ({ request }) => {
  await setSlot(8); await setSlot(10);
  const student = await loginApi(request, 'student');
  const headers = { Authorization: `Bearer ${student}` };
  const create = (hourIndex: number) => request.post(`${API}/bookings`, { headers,
    data: { weekStart: week, dayIndex: 0, hourIndex, type: 'virtual', mode: 'fixed', isRecurring: false } });
  const first = await create(8); expect(first.status()).toBe(201); const booking = await first.json();
  expect((await create(10)).status()).toBe(201);
  const moved = await request.post(`${API}/bookings/${booking.id}/reschedule`, { headers,
    data: { newWeekStart: week, newDayIndex: 0, newHourIndex: 10 } });
  expect(moved.status()).toBe(400);
  expect((await slotRef(8).get()).data().bookingId).toBe(booking.id);
});

for (const role of ['student', 'teacher']) {
  test(`${role} account lifecycle blocks login, refresh and existing tokens without losing data`, async ({ request }) => {
    const sessionResponse = await request.post(`${API}/auth/login`, { data: { email: `${role}@calendar.test`, password } });
    const session = await sessionResponse.json();
    const admin = await loginApi(request, 'admin');
    const headers = { Authorization: `Bearer ${admin}` };
    await setSlot(8);
    await db.doc('bookings/preserved').set({ id: 'preserved', studentId: 'student', teacherId: 'teacher', status: 'confirmed' });
    const previous = (await db.doc(`users/${role}`).get()).data();
    const deactivate = await request.patch(`${API}/users/${role}/status`, { headers, data: { disabled: true } });
    expect(deactivate.status(), await deactivate.text()).toBe(200);
    expect((await app.auth().getUser(role)).disabled).toBe(true);
    expect((await db.doc(`users/${role}`).get()).data()).toMatchObject({ ...previous, disabled: true, statusChangedBy: 'admin' });
    const loginBlocked = await request.post(`${API}/auth/login`, { data: { email: `${role}@calendar.test`, password } });
    expect(loginBlocked.status()).toBe(401);
    expect((await request.get(`${API}/users/me`, { headers: { Authorization: `Bearer ${session.idToken}` } })).status()).toBe(401);
    expect((await request.post(`${API}/auth/refresh`, { data: { refreshToken: session.refreshToken } })).status()).toBe(401);
    // Repeated deactivation is safe and does not delete other records.
    expect((await request.patch(`${API}/users/${role}/status`, { headers, data: { disabled: true } })).status()).toBe(200);
    expect((await db.doc('credit_wallets/student').get()).data().balance).toBe(20);
    expect((await db.doc('bookings/preserved').get()).data().status).toBe('confirmed');
    expect((await slotRef(8).get()).exists).toBe(true);
    expect((await request.patch(`${API}/users/${role}/status`, { headers, data: { disabled: false } })).status()).toBe(200);
    expect((await app.auth().getUser(role)).disabled).toBe(false);
    expect((await request.get(`${API}/users/me`, { headers: { Authorization: `Bearer ${session.idToken}` } })).status()).toBe(401);
    expect((await request.post(`${API}/auth/refresh`, { data: { refreshToken: session.refreshToken } })).status()).toBe(401);
    const freshToken = await loginApi(request, role);
    expect((await request.get(`${API}/users/me`, { headers: { Authorization: `Bearer ${freshToken}` } })).status()).toBe(200);
    expect((await request.get(`${API}/users/me`, { headers: { Authorization: `Bearer ${session.idToken}` } })).status()).toBe(401);
    // Auth Emulator 13.35.1 encodes refresh tokens only from UID/provider and
    // reconstructs auth_time from the latest login: old and fresh refresh strings
    // are identical. Post-login refresh revocation is covered by backend tests
    // using Firebase's production contract (auth_time remains the original login).

  });
}

test('only admin can change status; malformed status and admin targets are rejected', async ({ request }) => {
  for (const role of ['teacher', 'student']) {
    const token = await loginApi(request, role);
    for (const disabled of [true, false]) {
      const response = await request.patch(`${API}/users/student/status`, { headers: { Authorization: `Bearer ${token}` }, data: { disabled } });
      expect(response.status()).toBe(403);
    }
    const escalation = await request.post(`${API}/users`, { headers: { Authorization: `Bearer ${token}` }, data: { uid: role, email: `${role}@calendar.test`, displayName: 'Escalation', role: 'admin' } });
    expect(escalation.status()).toBe(403);
  }
  expect((await request.patch(`${API}/users/student/status`, { data: { disabled: true } })).status()).toBe(401);
  const admin = await loginApi(request, 'admin');
  const headers = { Authorization: `Bearer ${admin}` };
  for (const data of [{ disabled: 'false' }, {}, { disabled: true, role: 'admin' }]) {
    expect((await request.patch(`${API}/users/student/status`, { headers, data })).status()).toBe(400);
  }
  expect((await request.patch(`${API}/users/admin/status`, { headers, data: { disabled: true } })).status()).toBe(400);
  expect((await request.patch(`${API}/users/missing/status`, { headers, data: { disabled: true } })).status()).toBe(404);
  expect((await db.doc('users/student').get()).data().disabled).not.toBe(true);
});

test('admin can deactivate a student, find Disabled students and reactivate after reload', async ({ page, browser }) => {
  const studentContext = await browser.newContext();
  const studentPage = await studentContext.newPage();
  await login(studentPage, 'student');
  await login(page, 'admin');
  await page.goto('/platform/admin/students');
  const row = page.getByRole('row').filter({ hasText: 'student@calendar.test' });
  await row.getByRole('button', { name: 'Deactivate', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  expect((await db.doc('users/student').get()).data().disabled).not.toBe(true);
  await row.getByRole('button', { name: 'Deactivate', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm deactivate', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(row).toHaveCount(0);
  await page.getByRole('button', { name: /Disabled students/ }).click();
  await expect(row).toContainText('Disabled');
  await page.screenshot({ path: '/tmp/account-status-students.png', animations: 'disabled' });
  await studentPage.reload();
  await expect(studentPage).toHaveURL(/\/platform\/login$/);
  expect(await studentPage.evaluate(() => localStorage.getItem('idToken'))).toBeNull();
  await page.reload();
  await page.getByRole('button', { name: /Disabled students/ }).click();
  await row.getByRole('button', { name: 'Reactivate', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm reactivate', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(row).toHaveCount(0);
  await page.getByRole('button', { name: /Active students/ }).click();
  await expect(row).toContainText('Calendar student');
  await login(studentPage, 'student');
  await studentContext.close();
});

test('mobile admin can deactivate and reactivate a teacher', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'admin');
  await page.goto('/platform/admin/teachers');
  await page.getByRole('button', { name: 'Teacher Info', exact: true }).click();
  await page.getByRole('button', { name: 'Deactivate', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm deactivate', exact: true }).click();
  await expect(page.getByText('No teachers registered yet.')).toBeVisible();
  await page.getByText('Disabled teachers (1)', { exact: true }).click();
  await expect(page.locator('details')).toContainText('teacher@calendar.test');
  await page.screenshot({ path: '/tmp/account-status-teachers-mobile.png', animations: 'disabled' });
  await page.reload();
  await page.getByText('Disabled teachers (1)', { exact: true }).click();
  await page.getByRole('button', { name: 'Reactivate', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm reactivate', exact: true }).click();
  await expect(page.getByText('Disabled teachers (0)', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Teacher Info', exact: true })).toBeVisible();
});

test('disabled accounts cannot receive new admin bookings or teacher assignments', async ({ request }) => {
  await setSlot(8);
  const admin = await loginApi(request, 'admin');
  const headers = { Authorization: `Bearer ${admin}` };
  const body = { teacherId: 'teacher', studentId: 'student', weekStart: week, dayIndex: 0, hourIndex: 8, type: 'virtual', override: true };
  for (const role of ['teacher', 'student']) {
    expect((await request.patch(`${API}/users/${role}/status`, { headers, data: { disabled: true } })).status()).toBe(200);
    const booked = await request.post(`${API}/bookings/admin`, { headers, data: body });
    expect(booked.status(), await booked.text()).toBe(400);
    expect(await booked.text()).toContain('disabled');
    expect((await request.patch(`${API}/users/student/assign-teacher`, { headers, data: { teacherUid: 'teacher' } })).status()).toBe(400);
    expect((await request.patch(`${API}/users/${role}/status`, { headers, data: { disabled: false } })).status()).toBe(200);
  }
  expect((await db.doc('credit_wallets/student').get()).data().balance).toBe(20);
  expect((await slotRef(8).get()).data().status).toBe('available');
});


test('failed status change keeps the student visible and supports retry', async ({ page }) => {
  await login(page, 'admin');
  await page.goto('/platform/admin/students');
  const row = page.getByRole('row').filter({ hasText: 'student@calendar.test' });
  await page.route('**/users/student/status', route => route.fulfill({ status: 503, json: { message: 'Could not finish updating its status; please retry.' } }), { times: 1 });
  await row.getByRole('button', { name: 'Deactivate', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm deactivate', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('please retry');
  await expect(page.locator('tbody tr').filter({ hasText: 'student@calendar.test' })).toBeVisible();
  expect((await db.doc('users/student').get()).data().disabled).not.toBe(true);
  await page.getByRole('button', { name: 'Confirm deactivate', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(row).toHaveCount(0);
  expect((await db.doc('users/student').get()).data().disabled).toBe(true);
});

function previousWeek() {
  const date = new Date(nextMonday);
  date.setDate(date.getDate() - 14);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
async function openPreviousWeek(page: Page, role: 'admin' | 'teacher') {
  await page.goto(role === 'admin' ? '/platform/admin/teachers' : '/platform/teacher/availability');
  const loaded = page.waitForResponse(r => r.url().includes(`/availability/${role === 'admin' ? 'teacher/teacher' : 'my'}/${previousWeek()}`) && r.request().method() === 'GET');
  await page.getByRole('button', { name: 'Previous week', exact: true }).first().click();
  expect((await loaded).ok()).toBeTruthy();
}

test('admin creates and removes a past 6:00 in-person class during time off next to a virtual class', async ({ page }) => {
  const past = previousWeek();
  const early = db.doc(`availability/teacher/slots/${past}_d0_h0`);
  await db.doc(`availability/teacher/slots/${past}_d0_h1`).set({ teacherId: 'teacher', weekStart: past, dayIndex: 0, hourIndex: 1, type: 'virtual', status: 'available' });
  await db.doc('blockedPeriods/teacher/periods/leave').set({ id: 'leave', teacherId: 'teacher', from: past, to: past });
  await login(page, 'admin');
  await openPreviousWeek(page, 'admin');
  const cell = page.locator('[data-slot-cell="0-0"]');
  await cell.click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'In-Person', exact: true })).toBeEnabled();
  await page.getByRole('dialog').getByRole('button', { name: 'In-Person', exact: true }).click();
  await page.getByRole('button', { name: 'Add Class', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Add Class', exact: true })).not.toBeVisible();
  await expect.poll(async () => (await early.get()).data()?.status).toBe('available');
  await page.reload();
  await page.getByRole('button', { name: 'Previous week', exact: true }).click();
  await expect(cell.getByText('In-Person', { exact: true })).toBeVisible();
  await expect(cell).toHaveAttribute('aria-disabled', 'false');
  await expect(cell.locator('.bg-muted')).toBeVisible();
  await cell.click();
  await page.getByRole('button', { name: 'Remove this slot', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Edit Slot', exact: true })).not.toBeVisible();
  await expect.poll(async () => (await early.get()).data()?.deleted).toBe(true);
  await page.reload();
  await page.getByRole('button', { name: 'Previous week', exact: true }).click();
  await expect(cell.getByText('In-Person', { exact: true })).toHaveCount(0);
});

test('mobile admin cancels a completed past booking while teacher history remains read-only', async ({ page, browser }) => {
  const past = previousWeek();
  const ref = db.doc(`availability/teacher/slots/${past}_d0_h0`);
  await ref.set({ teacherId: 'teacher', weekStart: past, dayIndex: 0, hourIndex: 0, type: 'virtual', status: 'booked', bookedBy: 'student', bookingId: 'past-completed' });
  await db.doc('bookings/past-completed').set({ id: 'past-completed', studentId: 'student', teacherId: 'teacher', weekStart: past, dayIndex: 0, hourIndex: 0, type: 'virtual', status: 'completed', creditCost: 1 });
  const teacherContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const teacherPage = await teacherContext.newPage();
  await login(teacherPage, 'teacher');
  await openPreviousWeek(teacherPage, 'teacher');
  await expect(teacherPage.getByRole('button', { name: '6:00 Calendar student', exact: true })).toBeDisabled();
  await expect(teacherPage.getByRole('button', { name: '7:00', exact: true })).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'admin');
  await openPreviousWeek(page, 'admin');
  await page.getByRole('button', { name: '6:00 Calendar student', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel Class', exact: true }).click();
  await page.getByRole('button', { name: 'No refund', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, cancel', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Class Details', exact: true })).not.toBeVisible();
  expect((await db.doc('bookings/past-completed').get()).data().status).toBe('cancelled');
  expect((await db.doc('credit_wallets/student').get()).data().balance).toBe(20);
  expect((await ref.get()).data().deleted).toBe(true);
  await teacherContext.close();
});

test('admin recurring picker accepts early in-person and adjacent virtual classes', async ({ page }) => {
  await login(page, 'admin');
  await openWeek(page, 'admin');
  await page.getByRole('button', { name: 'Recurring', exact: true }).click();
  await page.getByRole('button', { name: '6:00', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'In-Person', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByRole('button', { name: '7:00', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Virtual', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.locator('[data-slot-cell="0-0"]').getByText('In-Person', { exact: true })).toBeVisible();
  await expect(page.locator('[data-slot-cell="0-1"]').getByText('Virtual', { exact: true })).toBeVisible();
  expect((await db.doc('availabilityTemplates/teacher/slots/0_0').get()).data().adminOverride).toBe(true);
  await page.reload();
  await page.getByRole('button', { name: 'Next week', exact: true }).click();
  await expect(page.locator('[data-slot-cell="0-0"]').getByText('In-Person', { exact: true })).toBeVisible();
  await expect(page.locator('[data-slot-cell="0-1"]').getByText('Virtual', { exact: true })).toBeVisible();
});

test('teacher cannot obtain admin scheduling exceptions by setting override or calling admin endpoints', async ({ request }) => {
  const teacher = await loginApi(request, 'teacher');
  const admin = await loginApi(request, 'admin');
  const headers = { Authorization: `Bearer ${teacher}` };
  const adminHeaders = { Authorization: `Bearer ${admin}` };
  const early = { weekStart: week, dayIndex: 0, hourIndex: 0, type: 'in-person', override: true };
  const outsideHours = await request.post(`${API}/availability/my`, { headers, data: early });
  expect(outsideHours.status()).toBe(400);
  expect(await outsideHours.text()).toContain('7:00');
  await setSlot(9, 'in-person');
  const adjacent = { weekStart: week, dayIndex: 0, hourIndex: 8, type: 'virtual', override: true };
  const travel = await request.post(`${API}/availability/my`, { headers, data: adjacent });
  expect(travel.status()).toBe(400);
  expect(await travel.text()).toContain('travel');
  expect((await request.post(`${API}/availability/my`, { headers, data: { ...adjacent, adminOverride: true } })).status()).toBe(400);
  expect((await request.post(`${API}/availability/teacher/teacher`, { headers, data: early })).status()).toBe(403);
  expect((await request.delete(`${API}/availability/teacher/teacher/${week}/0/9`, { headers })).status()).toBe(403);
  await db.doc('blockedPeriods/teacher/periods/leave').set({ id: 'leave', teacherId: 'teacher', from: week, to: week });
  const off = await request.post(`${API}/availability/my`, { headers, data: { ...adjacent, hourIndex: 12 } });
  expect(off.status()).toBe(400);
  expect(await off.text()).toContain('time off');
  const assigned = await request.post(`${API}/bookings/admin`, { headers: adminHeaders, data: { studentId: 'student', teacherId: 'teacher', ...early, override: false } });
  expect(assigned.status(), await assigned.text()).toBe(201);
  const booking = await assigned.json();
  expect((await request.post(`${API}/bookings/${booking.id}/admin-cancel`, { headers, data: {} })).status()).toBe(403);
  expect((await request.delete(`${API}/availability/my/${week}/0/0`, { headers })).status()).toBe(403);
  expect((await request.post(`${API}/bookings/${booking.id}/admin-cancel`, { headers: adminHeaders, data: { refundCredit: false } })).status()).toBe(201);
});

test('admin can remove a disabled teacher past class without reactivating the account', async ({ page }) => {
  const past = previousWeek();
  await app.auth().updateUser('teacher', { disabled: true });
  await db.doc('users/teacher').update({ disabled: true });
  const ref = db.doc(`availability/teacher/slots/${past}_d0_h8`);
  await ref.set({ teacherId: 'teacher', weekStart: past, dayIndex: 0, hourIndex: 8, type: 'virtual', status: 'available' });
  await login(page, 'admin');
  await page.goto('/platform/admin/teachers');
  await page.getByText('Disabled teachers (1)', { exact: true }).click();
  await page.getByRole('button', { name: 'View calendar', exact: true }).click();
  await page.getByRole('button', { name: 'Previous week', exact: true }).click();
  const cell = page.locator('[data-slot-cell="0-8"]');
  await expect(cell.getByText('Virtual', { exact: true })).toBeVisible();
  await cell.click();
  await page.getByRole('button', { name: 'Remove this slot', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Edit Slot', exact: true })).not.toBeVisible();
  await expect.poll(async () => (await ref.get()).data()?.deleted).toBe(true);
  expect((await app.auth().getUser('teacher')).disabled).toBe(true);
  expect((await db.doc('users/teacher').get()).data().disabled).toBe(true);
});
