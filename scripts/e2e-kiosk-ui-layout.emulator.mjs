/**
 * Program Manager Kiosk UI layout capture + assertions (Emulator only, no production access).
 *
 * Drives the real QuickPrintFlow in Chrome against the Firebase Emulator and the local Condition Lab Kiosk API,
 * with a fixed fixture so before/after screenshots are comparable:
 *   - 24 members (22 share the initial ㄱ so the initial filter shows 20+ results)
 *   - one member with an 8-exercise Trainer default (popup), one plain member for the rule-based flow
 *   - three CHEST programs with 6–7 exercises (rule-based recommendation + alternatives + analysis)
 * For each viewport (1920x1080, 1366x768, 1080x1920) it captures member selection (selected), condition
 * (all answered), recommendation and the Trainer popup, and checks: no horizontal overflow, primary action
 * inside the viewport, selected card visible, popup actions visible, long lists scroll inside their container.
 *
 *   node scripts/e2e-kiosk-ui-layout.emulator.mjs --label=after      (assertions enforced)
 *   node scripts/e2e-kiosk-ui-layout.emulator.mjs --label=before     (capture + metrics only)
 * Screenshots: outputs/ui-layout/<label>/<screen>-<W>x<H>.png, metrics: outputs/ui-layout/<label>/metrics.json
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createPrintAgent } from '../windows-print-agent/server.mjs';
import { createKioskDeviceCredential } from '../windows-print-agent/kiosk-device-credential.mjs';

const PROJECT_ID = 'basecamp-e2e-local';
const APP_ID = 'basecamp_e2e_test';
const AUTH_HOST = '127.0.0.1:19099';
const FIRESTORE_HOST = '127.0.0.1:18080';
const API_PORT = 4021;
const PM_PORT = 5189;
const AGENT_PORT = 43199;
const PM_ROOT = process.cwd();
const label = process.argv.find((argument) => argument.startsWith('--label='))?.slice('--label='.length) ?? 'after';
const enforce = label !== 'before';
const outDir = path.join(PM_ROOT, 'outputs', 'ui-layout', label);
const conditionLabCandidates = [process.env.CONDITION_LAB_ROOT, path.resolve(PM_ROOT, '../condition-lab'), path.resolve(PM_ROOT, '../../../condition-lab')].filter(Boolean);
const CL_ROOT = conditionLabCandidates.find((candidate) => existsSync(path.join(candidate, 'package.json')));
if (!CL_ROOT) throw new Error(`Condition Lab checkout is required (tried ${conditionLabCandidates.join(', ')}).`);
if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PROJECT_ID !== PROJECT_ID) throw new Error('Refusing to run: non-emulator project.');
process.env.FIREBASE_PROJECT_ID = PROJECT_ID; process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST; process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_HOST;

const load = (relative) => import(pathToFileURL(path.join(CL_ROOT, relative)).href);
const { chromium } = createRequire(path.join(CL_ROOT, 'package.json'))('@playwright/test');
const [{ createEmulatorAdminTokenVerifier }, { createEmulatorFirestoreContext }, { createAuthBoundary }, { createTrustedIssuance }, { createKioskSessionActivationHandler }, handoffHttp, { checksumKnowledgeItems, FIRESTORE_SNAPSHOT_SCHEMA_VERSION }, { createKioskMemberSessionService }, { createKioskMemberSessionHandler }, { createKioskWorkoutSessionSaver }, sessionHttp, { createKioskReadService }, readHttp] = await Promise.all([
  load('server/auth/firebaseAdminVerifier.js'), load('server/auth/firebaseAdminFirestore.js'), load('server/auth/authBoundary.js'), load('server/auth/trustedIssuance.js'),
  load('server/kiosk/kioskSessionActivationHandler.js'), load('server/http/kioskSessionActivationHttpAdapter.js'), load('packages/exercise-knowledge/runtime/firestoreSnapshotStore.js'),
  load('server/kiosk/kioskMemberSessions.js'), load('server/kiosk/kioskMemberSessionHandler.js'), load('server/kiosk/kioskWorkoutSessionHandler.js'), load('server/http/kioskMemberSessionHttpAdapter.js'), load('server/kiosk/kioskReadService.js'), load('server/kiosk/kioskReadHandler.js'),
]);
const [{ createKioskDeviceEnrollment }, deviceHttp, { createKioskPrintRecorder }] = await Promise.all([load('server/kiosk/kioskDeviceEnrollment.js'), load('server/http/kioskDeviceAuthHttpAdapter.js'), load('server/kiosk/kioskPrintRecordHandler.js')]);

const prefix = `pm_e2e_ui_${Date.now()}`;
const adminUid = `${prefix}_admin`;
const memberNames = ['김민준', '김서연', '김도윤', '김하은', '김시우', '김지유', '김주원', '김서윤', '김예준', '김하린', '김지호', '김수아', '김준우', '김지아', '김현우', '김채원', '김건우', '김다은', '김우진', '김소율', '김선우', '김윤서'];
const members = [...memberNames.map((name, index) => ({ id: `${prefix}_m${String(index).padStart(2, '0')}`, name })), { id: `${prefix}_long`, name: '추천장문회원' }, { id: `${prefix}_plain`, name: '초보회원' }];
const longMember = members.find((member) => member.name === '추천장문회원');
const flowMember = members[0];
const trainerProgramId = `${prefix}_trainer_default`;
const programIds = [`${prefix}_chest_a`, `${prefix}_chest_b`, `${prefix}_chest_c`];
const verifier = createEmulatorAdminTokenVerifier({ projectId: PROJECT_ID, authEmulatorHost: AUTH_HOST, appName: `${prefix}_auth` });
const { db } = createEmulatorFirestoreContext({ projectId: PROJECT_ID, firestoreEmulatorHost: FIRESTORE_HOST, appName: `${prefix}_fs` });
const issuance = createTrustedIssuance({ auth: verifier.auth, db, trustedIssuerUids: [adminUid], approvedTrainerUids: [] });
const boundary = createAuthBoundary({ verifyIdToken: verifier.verifyIdToken, expectedProjectId: PROJECT_ID, requireEmulator: true, emulatorHost: AUTH_HOST });
const profile = (id) => db.doc(`artifacts/${APP_ID}/public/data/profiles/${id}`);
const memberProgram = (id) => db.doc(`artifacts/${APP_ID}/private/data/memberWorkoutPrograms/${id}`);
const publicProgram = (id) => db.doc(`artifacts/${APP_ID}/public/data/programs/${id}`);
const knowledge = db.doc(`artifacts/${APP_ID}/public/data/sharedKnowledgeRuntime/current`);
const knowledgeItem = (id, name, bodyPart) => ({ id, status: 'active', name, englishName: id, aliases: [], tags: [], purpose: [], bodyPart, primaryMuscle: name, secondaryMuscles: [], equipment: 'barbell', coachingCues: [], commonMistakes: [], contraindications: [], progressionExerciseIds: [], regressionExerciseIds: [], relatedExerciseIds: [] });
const chestExercises = [['bench_press', '벤치 프레스'], ['incline_press', '인클라인 덤벨 프레스'], ['dumbbell_fly', '덤벨 플라이'], ['push_up', '푸시업'], ['cable_crossover', '케이블 크로스오버'], ['chest_dip', '체스트 딥스'], ['pec_deck', '펙덱 플라이']];

let previousKnowledge = null; let gateway; let vite; let browser; let agent; let agentDeviceId = null; let credentialDir = null; let deviceId = `${prefix}_kiosk`;
const failures = []; const metrics = {};
const check = (condition, message) => { if (condition) return; failures.push(message); console.log(`${enforce ? 'FAIL' : 'NOTE'} ${message}`); };

const cleanup = async () => {
  await browser?.close().catch(() => {});
  if (vite && !vite.killed) { if (process.platform === 'win32') await new Promise((resolve) => spawn('taskkill', ['/pid', String(vite.pid), '/t', '/f'], { stdio: 'ignore' }).on('exit', resolve).on('error', resolve)); else vite.kill(); }
  if (gateway?.listening) await new Promise((resolve) => gateway.close(resolve));
  await agent?.close().catch(() => {});
  if (credentialDir) await rm(credentialDir, { recursive: true, force: true }).catch(() => {});
  const privateData = `artifacts/${APP_ID}/private/data`;
  const deviceIds = [deviceId, agentDeviceId].filter(Boolean);
  const scoped = (await Promise.all([
    ...['authKioskEnrollmentCodes', 'authKioskDeviceAudit', 'authKioskDeviceChallenges', `${privateData}/kioskSessions`, `${privateData}/kioskSessionAudit`, `${privateData}/kioskSessionDevices`].flatMap((name) => deviceIds.map((id) => db.collection(name).where('deviceId', '==', id).get())),
  ])).flatMap((snapshot) => snapshot.docs);
  await Promise.all([
    ...scoped.map((doc) => doc.ref.delete()),
    ...deviceIds.map((id) => db.doc(`authKioskDevices/${id}`).delete().catch(() => {})),
    ...deviceIds.map((id) => verifier.auth.deleteUser(`kiosk:${id}`).catch(() => {})),
    ...members.map((member) => profile(member.id).delete()), memberProgram(trainerProgramId).delete(), ...programIds.map((id) => publicProgram(id).delete()),
    verifier.auth.deleteUser(adminUid).catch(() => {}),
    previousKnowledge ? knowledge.set(previousKnowledge) : knowledge.delete(),
  ]);
};
const watchdog = setTimeout(async () => { console.error('UI layout watchdog: exceeded 600s'); await cleanup().catch(() => {}); process.exit(1); }, 600_000);

try {
  // Remove stale fixtures from an interrupted earlier run of this script only.
  for (const collectionPath of [`artifacts/${APP_ID}/public/data/profiles`, `artifacts/${APP_ID}/public/data/programs`, `artifacts/${APP_ID}/private/data/memberWorkoutPrograms`]) {
    const stale = await db.collection(collectionPath).get();
    await Promise.all(stale.docs.filter((doc) => doc.id.startsWith('pm_e2e_ui_') && !doc.id.startsWith(prefix)).map((doc) => doc.ref.delete()));
  }
  const existing = await knowledge.get(); previousKnowledge = existing.exists ? existing.data() : null;
  const items = [knowledgeItem('squat', '스쿼트', 'legs'), knowledgeItem('lunge', '런지', 'legs'), knowledgeItem('row', '바벨 로우', 'back'), ...chestExercises.map(([id, name]) => knowledgeItem(id, name, 'chest'))];
  await knowledge.set({ revision: Number(previousKnowledge?.revision || 0) + 1, schemaVersion: FIRESTORE_SNAPSHOT_SCHEMA_VERSION, knowledgeVersion: '3.0.0', updatedAt: new Date().toISOString(), updatedBy: `${prefix}:ui-layout-seed`, exerciseCount: items.length, checksum: await checksumKnowledgeItems(items), items });
  await verifier.auth.createUser({ uid: adminUid });
  await Promise.all(members.map((member) => profile(member.id).set({ id: member.id, name: member.name, role: 'member' })));
  const now = new Date();
  const chestProgram = (id, title, count, sets) => publicProgram(id).set({ title, category: 'CHEST', difficulty: 'GENERAL', memo: '', favorite: false, usageCount: 0, isArchived: false, createdAt: now, updatedAt: now, exercises: chestExercises.slice(0, count).map(([exerciseId, name], index) => ({ id: `${id}_e${index + 1}`, name, sets, memo: 'Reps 10-12 | Rest 60s', order: index + 1, catalogExerciseId: exerciseId })) });
  await Promise.all([
    memberProgram(trainerProgramId).set({ id: trainerProgramId, memberId: longMember.id, name: '트레이너 8종목 장문 루틴', isDefault: true, status: 'active', revision: 1, exercises: Array.from({ length: 8 }, (_, index) => ({ exerciseId: ['squat', 'lunge', 'row', 'bench_press'][index % 4], name: ['스쿼트', '런지', '바벨 로우', '벤치 프레스'][index % 4], order: index + 1, plannedSets: (index % 4) + 2, memo: `${index + 1}번 운동은 템포를 천천히 유지하고 마지막 세트에서 자세가 무너지지 않도록 호흡과 코어 긴장을 끝까지 유지합니다.` })), updatedAt: now, createdAt: now }),
    chestProgram(programIds[0], '가슴 볼륨 루틴 A', 7, 4), chestProgram(programIds[1], '가슴 근력 루틴 B', 6, 5), chestProgram(programIds[2], '가슴 입문 루틴 C', 6, 3),
  ]);
  await issuance.registerKioskDevice({ issuerUid: adminUid, deviceId, label: 'UI layout kiosk' });
  const deviceEnrollmentToken = (await issuance.issueKioskDeviceToken({ issuerUid: adminUid, deviceId })).customToken;

  const kioskSessions = createKioskMemberSessionService({ authBoundary: boundary, db, issuance, appId: APP_ID });
  const sessionServer = sessionHttp.createKioskMemberSessionHttpServer({ handleKioskMemberSession: createKioskMemberSessionHandler({ sessions: kioskSessions, saveWorkoutSession: createKioskWorkoutSessionSaver({ sessions: kioskSessions, db, appId: APP_ID }), recordPrint: createKioskPrintRecorder({ sessions: kioskSessions, db, appId: APP_ID }) }) });
  const readServer = readHttp.createKioskReadHttpServer({ handleKioskRead: readHttp.createKioskReadHandler({ authBoundary: boundary, issuance, sessions: kioskSessions, reads: createKioskReadService({ db, appId: APP_ID, rankingCacheMs: 0 }) }) });
  const handoffServer = handoffHttp.createKioskSessionActivationHttpServer({ handleKioskSessionActivation: createKioskSessionActivationHandler({ authBoundary: boundary, db, issuance }) });
  const deviceEnrollment = createKioskDeviceEnrollment({ auth: verifier.auth, db, projectId: PROJECT_ID, appId: APP_ID });
  const deviceServer = deviceHttp.createKioskDeviceAuthHttpServer({ enrollment: deviceEnrollment });
  gateway = handoffHttp.createLocalApiGateway({ routes: [{ match: readHttp.isKioskReadPath, server: readServer }, { match: deviceHttp.isKioskDeviceAuthPath, server: deviceServer }, { match: sessionHttp.isKioskMemberSessionPath, server: sessionServer }, { match: handoffHttp.isKioskSessionActivationPath, server: handoffServer }] });
  await new Promise((resolve, reject) => { gateway.once('error', reject); gateway.listen(API_PORT, '127.0.0.1', resolve); });

  const origin = `http://127.0.0.1:${PM_PORT}`;
  const operator = { kind: 'admin-cli', operator: 'e2e', host: 'e2e' };
  const issuedCode = await deviceEnrollment.issueEnrollmentCode({ actor: operator, label: 'UI layout agent kiosk' }); agentDeviceId = issuedCode.deviceId;
  const cipherKey = randomBytes(32);
  const protector = { kind: 'test-aes-gcm', protect: async (data) => { const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', cipherKey, iv); return Buffer.concat([iv, cipher.update(data), cipher.final(), cipher.getAuthTag()]); }, unprotect: async (data) => { const decipher = createDecipheriv('aes-256-gcm', cipherKey, data.subarray(0, 12)); decipher.setAuthTag(data.subarray(-16)); return Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]); } };
  credentialDir = await mkdtemp(path.join(tmpdir(), 'pm-ui-layout-cred-'));
  const agentCredential = createKioskDeviceCredential({ config: { apiBaseUrl: `http://127.0.0.1:${API_PORT}`, projectId: PROJECT_ID, appId: APP_ID }, protector, credentialPath: path.join(credentialDir, 'device-credential.json') });
  const redeemed = await agentCredential.enroll(issuedCode.code);
  await deviceEnrollment.approveDevice({ actor: operator, deviceId: redeemed.deviceId, fingerprint: redeemed.keyFingerprint });
  // Printing is never reached by this script; the agent only provides the device identity.
  const printBackend = { getStatus: async () => ({ printerConfigured: true, configuredPrinter: 'E2E Printer', printerAvailable: true, printerStatus: 'Normal', defaultPrinter: 'E2E Printer' }), submit: async () => { throw new Error('UI layout script never prints'); } };
  agent = createPrintAgent({ port: AGENT_PORT, allowedOrigins: [origin], deviceTokenOrigins: [origin], logger: { info: async () => {}, error: async (message) => console.error(`[ui-layout][agent] ${String(message)}`) }, backend: printBackend, pdfPipeline: { create: async () => { throw new Error('no print'); } }, deviceCredential: async () => ({ getCustomToken: async () => agentCredential.getCustomToken() }) });
  await agent.listen();

  vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--host', '127.0.0.1', '--port', String(PM_PORT), '--strictPort'], { cwd: PM_ROOT, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'], env: {
    ...process.env,
    VITE_FIREBASE_USE_EMULATOR: 'true', VITE_FIREBASE_EMULATOR_HOST: '127.0.0.1', VITE_FIRESTORE_EMULATOR_PORT: '18080', VITE_FIREBASE_AUTH_EMULATOR_PORT: '19099',
    VITE_FIREBASE_API_KEY: 'emulator-test-key', VITE_FIREBASE_AUTH_DOMAIN: 'localhost', VITE_FIREBASE_PROJECT_ID: PROJECT_ID, VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT_ID}.appspot.com`, VITE_FIREBASE_MESSAGING_SENDER_ID: '000000000000', VITE_FIREBASE_APP_ID: '1:000000000000:web:e2etest',
    VITE_CONDITION_LAB_APP_ID: APP_ID, VITE_BASECAMP_API_BASE_URL: origin, VITE_KIOSK_API_PROXY_TARGET: `http://127.0.0.1:${API_PORT}`, VITE_KIOSK_DEVICE_AGENT_ENDPOINT: `http://127.0.0.1:${AGENT_PORT}`,
    VITE_PRINT_RUNTIME: 'windows-agent', VITE_PRINT_AGENT_ENDPOINT: `http://127.0.0.1:${AGENT_PORT}`, VITE_GEMINI_API_KEY: '',
  } });
  let viteLog = ''; vite.stdout.on('data', (chunk) => { viteLog += chunk; }); vite.stderr.on('data', (chunk) => { viteLog += chunk; });
  for (let attempt = 0; attempt < 60; attempt += 1) { try { if ((await fetch(origin)).ok) break; } catch { /* starting */ } await new Promise((resolve) => setTimeout(resolve, 500)); if (attempt === 59) throw new Error(`Program Manager dev server did not start.\n${viteLog.slice(-2000)}`); }
  await fetch(`${origin}/program-manager/print`).catch(() => {});

  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_BROWSER_CHANNEL || 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await context.addInitScript((token) => { window.__kiosk_device_token = token; window.print = () => {}; }, deviceEnrollmentToken);
  const page = await context.newPage();
  page.setDefaultTimeout(30_000); page.setDefaultNavigationTimeout(90_000);
  const pageErrors = []; page.on('pageerror', (error) => pageErrors.push(error.message));
  const firebaseHosts = new Set(); page.on('request', (request) => { const host = new URL(request.url()).host; if (/googleapis\.com|firebaseio\.com|firebaseapp\.com/.test(host)) firebaseHosts.add(host); });

  const begin = async () => {
    await page.goto(`${origin}/program-manager/print`);
    await page.getByRole('button', { name: '프로그램 시작', exact: true }).click();
    await page.getByText('회원 선택', { exact: false }).first().waitFor({ state: 'visible', timeout: 15_000 });
  };
  const pickInitial = async (initial) => { const button = page.getByRole('button', { name: initial, exact: true }); if (await button.getAttribute('aria-pressed') !== 'true') await button.click(); };
  const continueWith = async (name) => { await page.getByRole('button', { name: `${name} 회원으로 계속하기` }).click(); await page.getByText('회원의 오늘 상태를 알려주세요.', { exact: false }).waitFor({ timeout: 15_000 }); };
  const leave = async () => { await page.getByRole('link', { name: '처음으로' }).click(); await page.waitForLoadState('load'); await page.waitForTimeout(1500); };
  const shoot = async (name, width, height) => { const file = path.join(outDir, `${name}-${width}x${height}.png`); await page.screenshot({ path: file }); return path.relative(PM_ROOT, file); };
  // Page-level geometry: horizontal overflow and whether an element sits fully inside the viewport (and its scroll parent).
  const overflowX = () => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth);
  const fullyVisible = (locator) => locator.evaluate((element) => {
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return false;
    let clip = { top: 0, left: 0, bottom: window.innerHeight, right: window.innerWidth };
    for (let node = element.parentElement; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === 'contents') continue;
      if (/(auto|scroll|hidden)/.test(style.overflowY + style.overflowX)) { const rect = node.getBoundingClientRect(); clip = { top: Math.max(clip.top, rect.top), left: Math.max(clip.left, rect.left), bottom: Math.min(clip.bottom, rect.bottom), right: Math.min(clip.right, rect.right) }; }
    }
    return box.top >= clip.top - 1 && box.left >= clip.left - 1 && box.bottom <= clip.bottom + 1 && box.right <= clip.right + 1;
  });
  const countFullyVisible = async (locator) => { let visible = 0; for (const item of await locator.all()) if (await fullyVisible(item)) visible += 1; return visible; };

  await mkdir(outDir, { recursive: true });
  // Portrait-first: the 1080x1920 kiosk is the primary device; landscape sizes are enhancements / fallback.
  // Portrait-only "above the fold" rule: what the member must see or tap is visible without scrolling, and the
  // primary action sits in a bar pinned to the bottom of the viewport.
  const pinnedBar = (selector) => page.evaluate((query) => { const element = document.querySelector(query); if (!element) return null; const box = element.getBoundingClientRect(); return { top: box.top, bottom: box.bottom, pinned: box.bottom <= window.innerHeight + 1 && box.bottom >= window.innerHeight - 48 }; }, selector);
  // Polish metrics (measurement only): element heights, grid gaps, and dead space between content and the pinned bar.
  const box = (selector) => page.evaluate((query) => { const element = document.querySelector(query); if (!element) return null; const rect = element.getBoundingClientRect(); return { top: Math.round(rect.top), bottom: Math.round(rect.bottom), height: Math.round(rect.height) }; }, selector);
  const lowestBottom = (locator) => locator.evaluateAll((elements) => Math.round(Math.max(...elements.map((element) => element.getBoundingClientRect().bottom))));
  // WCAG contrast of a selected choice card: label/description colour against the card fill composited over the page.
  const selectedContrast = (locator) => locator.evaluate((button) => {
    const parse = (value) => { const parts = value.match(/[\d.]+/g).map(Number); return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 }; };
    const over = (top, bottom) => ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
    const luminance = ({ r, g, b }) => { const channel = (value) => { const v = value / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b); };
    const ratio = (left, right) => { const [high, low] = [luminance(left), luminance(right)].sort((a, b) => b - a); return Math.round(((high + 0.05) / (low + 0.05)) * 100) / 100; };
    const fill = over(parse(getComputedStyle(button).backgroundColor), { r: 0, g: 0, b: 0, a: 1 });
    const texts = [...button.querySelectorAll('p, span')].filter((element) => element.children.length === 0 && element.textContent.trim());
    return { label: ratio(over(parse(getComputedStyle(texts[0]).color), fill), fill), description: texts[1] ? ratio(over(parse(getComputedStyle(texts[1]).color), fill), fill) : null, labelColor: getComputedStyle(texts[0]).color, fill: getComputedStyle(button).backgroundColor };
  });
  for (const [width, height] of [[1080, 1920], [1920, 1080], [1366, 768]]) {
    const key = `${width}x${height}`; const m = (metrics[key] = {}); const portrait = height > width;
    await page.setViewportSize({ width, height });

    // 1. Member selection: initial ㄱ → 22 results, one selected.
    await begin(); await pickInitial('ㄱ');
    const memberButtons = page.getByRole('button', { name: /^김.. 회원 선택$/ });
    await memberButtons.first().waitFor();
    await page.getByRole('button', { name: `${flowMember.name} 회원 선택` }).click();
    await page.waitForTimeout(800);
    m.memberResults = await memberButtons.count();
    m.membersFullyVisible = await countFullyVisible(memberButtons);
    m.memberOverflowX = await overflowX();
    const memberContinue = page.getByRole('button', { name: `${flowMember.name} 회원으로 계속하기` });
    m.memberContinueVisible = await fullyVisible(memberContinue);
    m.selectedCardVisible = await fullyVisible(page.getByRole('button', { name: `${flowMember.name} 회원 선택` }));
    m.memberListScrolls = await memberButtons.first().evaluate((element) => { for (let node = element.parentElement; node; node = node.parentElement) { const style = getComputedStyle(node); if (/(auto|scroll)/.test(style.overflowY)) return node.scrollHeight > node.clientHeight; } return false; });
    m.headerHeight = (await box('header'))?.height;
    m.stepIndicatorHeight = (await box('nav[aria-label="진행 단계"]'))?.height;
    m.memberGridGap = await memberButtons.first().evaluate((element) => getComputedStyle(element.parentElement).rowGap);
    m.memberCardHeightAll = await page.getByRole('button', { name: `${flowMember.name} 회원 선택` }).evaluate((element) => Math.round(element.getBoundingClientRect().height));
    const searchBox = await page.locator('.kiosk-member-keyboard').first().evaluate((element) => { const rect = element.getBoundingClientRect(); return { bottom: Math.round(rect.bottom), height: Math.round(rect.height) }; }).catch(() => null);
    const initialsBox = await box('[role="group"][aria-label="초성 선택"]');
    m.searchHeight = searchBox?.height; m.initialButtonHeight = await page.getByRole('button', { name: 'ㄱ', exact: true }).evaluate((element) => Math.round(element.getBoundingClientRect().height));
    m.searchToInitialsGap = searchBox && initialsBox ? initialsBox.top - searchBox.bottom : null;
    m.memberListBottom = await lowestBottom(memberButtons);
    m.memberScreenshot = await shoot('member', width, height);
    check(m.memberResults >= 20, `${key} member: ${m.memberResults} search results (>= 20)`);
    check(m.memberOverflowX <= 0, `${key} member: no horizontal overflow (${m.memberOverflowX}px)`);
    check(m.memberContinueVisible, `${key} member: continue action fully visible`);
    check(m.selectedCardVisible, `${key} member: selected card visible`);
    if (portrait) {
      m.memberBar = await pinnedBar('[data-kiosk-panel]');
      m.memberDeadSpace = Math.round(m.memberBar.top - m.memberListBottom);
      check(m.memberDeadSpace >= 0, `${key} member: list does not overlap the action bar (${m.memberDeadSpace}px)`);
      check(m.memberBar?.pinned, `${key} member: action bar pinned to the bottom (${JSON.stringify(m.memberBar)})`);
      check(m.membersFullyVisible === m.memberResults, `${key} member: all ${m.memberResults} results above the fold (${m.membersFullyVisible})`);
      m.memberCardHeight = await page.getByRole('button', { name: `${flowMember.name} 회원 선택` }).evaluate((element) => element.getBoundingClientRect().height);
      check(m.memberCardHeight >= 100, `${key} member: portrait member cards are >= 100px (${m.memberCardHeight})`);
      check(Math.abs(m.searchHeight - m.initialButtonHeight) <= 4 && m.searchToInitialsGap >= 8 && m.searchToInitialsGap <= 16, `${key} member: search field aligned with the initials, 8-16px apart (${m.searchHeight}/${m.initialButtonHeight}, gap ${m.searchToInitialsGap})`);
    }

    // 2. Condition: every group answered.
    await continueWith(flowMember.name);
    await page.getByRole('button', { name: '가슴', exact: true }).first().click();
    await page.getByRole('button', { name: /평균적인 피로 상태/ }).click();
    await page.getByRole('button', { name: /^좋음/ }).click();
    await page.getByRole('button', { name: /^충분함/ }).click();
    await page.getByRole('button', { name: /^없음/ }).click();
    const recommend = page.getByRole('button', { name: /프로그램 추천 받기|트레이너 추천 확인 중/ });
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some((button) => button.innerText.includes('프로그램 추천 받기') && !button.disabled), null, { timeout: 20_000 });
    await page.waitForTimeout(500);
    m.conditionOverflowX = await overflowX();
    m.recommendActionVisible = await fullyVisible(recommend);
    m.conditionChoicesFullyVisible = await countFullyVisible(page.locator('button[aria-pressed]'));
    m.conditionChoicesTotal = await page.locator('button[aria-pressed]').count();
    m.bodyMapAreaHeight = await page.locator('svg[role="img"]').first().evaluate((element) => Math.round(element.parentElement.getBoundingClientRect().height));
    m.bodyTargetCardHeight = await page.locator('svg[role="img"]').first().evaluate((element) => Math.round(element.closest('.MuiCard-root').getBoundingClientRect().height));
    const selectedFatigue = page.getByRole('button', { name: /평균적인 피로 상태/ });
    m.conditionCardHeight = await selectedFatigue.evaluate((element) => Math.round(element.getBoundingClientRect().height));
    m.selectedContrast = await selectedContrast(selectedFatigue);
    m.unselectedContrast = await selectedContrast(page.getByRole('button', { name: /운동하기 편안한 상태/ }));
    m.conditionContentBottom = await lowestBottom(page.locator('button[aria-pressed]:visible'));
    check(m.selectedContrast.label >= 4.5, `${key} condition: selected label contrast >= 4.5 (${m.selectedContrast.label})`);
    m.conditionScreenshot = await shoot('condition', width, height);
    check(m.conditionOverflowX <= 0, `${key} condition: no horizontal overflow (${m.conditionOverflowX}px)`);
    check(m.recommendActionVisible, `${key} condition: recommend action fully visible`);
    if (portrait) {
      m.conditionBar = await pinnedBar('[data-kiosk-panel]');
      m.conditionDeadSpace = Math.round(m.conditionBar.top - m.conditionContentBottom);
      check(m.conditionDeadSpace >= 0, `${key} condition: choices do not overlap the action bar (${m.conditionDeadSpace}px)`);
      check(m.conditionBar?.pinned, `${key} condition: action bar pinned to the bottom (${JSON.stringify(m.conditionBar)})`);
      check(m.conditionChoicesFullyVisible === 18, `${key} condition: all 18 choices above the fold (${m.conditionChoicesFullyVisible})`);
    }

    // 3. Rule-based recommendation (6–7 exercises + analysis + alternatives).
    await recommend.click();
    await page.getByText('오늘의 추천 프로그램').first().waitFor({ timeout: 15_000 });
    await page.waitForTimeout(800);
    const proceed = page.getByRole('button', { name: '이 프로그램으로 진행하기' });
    m.recommendationOverflowX = await overflowX();
    m.recommendationProceedVisible = await fullyVisible(proceed);
    m.recommendationTitle = await page.getByText(/가슴 (볼륨|근력|입문) 루틴/).first().innerText();
    m.recommendationAnalysisVisible = await page.getByText('추천 분석').first().isVisible();
    m.recommendationRowHeight = await page.locator('[data-kiosk-scroll="recommendation-exercises"] > div').first().evaluate((element) => Math.round(element.getBoundingClientRect().height));
    m.analysisBlockPadding = await page.getByText('확인사항', { exact: true }).evaluate((element) => getComputedStyle(element.parentElement).padding);
    m.recommendationContentBottom = (await box('aside[aria-label="추천 분석"]'))?.bottom;
    m.secondaryActionContrast = await page.getByRole('button', { name: '운동 구성 편집하기' }).evaluate((button) => ({ color: getComputedStyle(button).color, border: getComputedStyle(button).borderColor, background: getComputedStyle(button).backgroundColor, height: Math.round(button.getBoundingClientRect().height) }));
    m.recommendationScreenshot = await shoot('recommendation', width, height);
    check(m.recommendationOverflowX <= 0, `${key} recommendation: no horizontal overflow (${m.recommendationOverflowX}px)`);
    check(m.recommendationProceedVisible, `${key} recommendation: proceed action fully visible`);
    check(m.recommendationAnalysisVisible, `${key} recommendation: analysis visible`);
    const exerciseRows = page.locator('[data-kiosk-scroll="recommendation-exercises"] > div');
    m.recommendationRows = await exerciseRows.count();
    m.recommendationRowsFullyVisible = await countFullyVisible(exerciseRows);
    if (portrait) {
      m.recommendationBar = await pinnedBar('[data-kiosk-actions]');
      m.recommendationDeadSpace = Math.round(m.recommendationBar.top - m.recommendationContentBottom);
      check(m.recommendationDeadSpace >= 0, `${key} recommendation: content does not overlap the action bar (${m.recommendationDeadSpace}px)`);
      check(m.recommendationBar?.pinned, `${key} recommendation: action bar pinned to the bottom (${JSON.stringify(m.recommendationBar)})`);
      check(m.recommendationRows >= 6 && m.recommendationRowsFullyVisible === m.recommendationRows, `${key} recommendation: full exercise list above the fold (${m.recommendationRowsFullyVisible}/${m.recommendationRows})`);
    } else {
      // Landscape balance: the right column (analysis + actions) is content-sized, the CTA sits right under the analysis.
      const main = await box('section[aria-label="추천 프로그램"]');
      const insights = await box('aside[aria-label="추천 분석"]');
      const actions = await box('[data-kiosk-actions]');
      m.recommendationLandscape = {
        mainBottom: Math.round(main.bottom),
        sidebarTop: Math.round(insights.top),
        sidebarHeight: Math.round(actions.bottom - insights.top),
        insightsHeight: Math.round(insights.bottom - insights.top),
        insightsToActionsGap: Math.round(actions.top - insights.bottom),
        sidebarBottom: Math.round(actions.bottom),
        bottomDifference: Math.round(actions.bottom - main.bottom),
        spaceBelowSidebar: Math.round(height - actions.bottom),
      };
      check(m.recommendationLandscape.insightsToActionsGap <= 24, `${key} recommendation: CTA sits directly under the analysis (${m.recommendationLandscape.insightsToActionsGap}px gap)`);
    }
    await leave();

    // 4. Trainer popup with 8 long-memo exercises.
    await begin(); await pickInitial('ㅊ');
    await page.getByRole('button', { name: `${longMember.name} 회원 선택` }).click();
    await continueWith(longMember.name);
    const dialog = page.getByRole('dialog', { name: '트레이너 추천 프로그램' });
    await dialog.waitFor({ timeout: 20_000 }); await page.waitForTimeout(600);
    const geometry = await page.evaluate(() => {
      const element = document.querySelector('[role="dialog"]'); const paper = element.getBoundingClientRect(); const list = element.querySelector('.MuiDialogContent-root');
      return { paper: { top: paper.top, bottom: paper.bottom, left: paper.left, right: paper.right, width: paper.width }, listScrolls: list.scrollHeight > list.clientHeight, rows: element.querySelectorAll('li').length,
        buttons: [...element.querySelectorAll('button')].map((button) => { const box = button.getBoundingClientRect(); return { text: button.innerText, top: box.top, bottom: box.bottom, height: box.height }; }) };
    });
    m.popup = { ...geometry, rowsFullyVisible: await countFullyVisible(dialog.locator('li')) };
    m.popupOverflowX = await overflowX();
    m.popupScreenshot = await shoot('popup', width, height);
    check(geometry.paper.top >= 0 && geometry.paper.bottom <= height && geometry.paper.left >= 0 && geometry.paper.right <= width, `${key} popup: paper inside viewport`);
    check(geometry.buttons.length === 2 && geometry.buttons.every((button) => button.bottom <= Math.min(height, geometry.paper.bottom) && button.height >= 64), `${key} popup: both actions visible and >= 64px`);
    check(geometry.rows === 8, `${key} popup: 8 rows rendered (${geometry.rows})`);
    check(m.popup.rowsFullyVisible === 8 || geometry.listScrolls, `${key} popup: rows that do not fit scroll inside the list`);
    check(m.popupOverflowX <= 0, `${key} popup: no horizontal overflow`);
    if (portrait) check(m.popup.rowsFullyVisible === 8 && !geometry.listScrolls, `${key} popup: all 8 exercises readable without scrolling`);
    await dialog.getByRole('button', { name: '다른 운동 선택' }).click();
    await dialog.waitFor({ state: 'detached', timeout: 10_000 });
    await leave();
    console.log(`[ui-layout] ${key} ${JSON.stringify(m)}`);
  }
  check(pageErrors.length === 0, `no page errors: ${pageErrors.join(' | ')}`);
  check(firebaseHosts.size === 0, `no production Firebase hosts: ${[...firebaseHosts].join(',')}`);
  assert.equal(JSON.stringify((await memberProgram(trainerProgramId).get()).data()?.isDefault), 'true', 'trainer program unchanged');
} catch (error) {
  failures.push(`script error: ${error?.stack ?? error}`);
  console.error(error);
} finally {
  clearTimeout(watchdog);
  await cleanup().catch((error) => console.error('cleanup failed', error));
  await mkdir(outDir, { recursive: true }).catch(() => {});
  await writeFile(path.join(outDir, 'metrics.json'), JSON.stringify({ label, enforce, failures, metrics }, null, 2)).catch(() => {});
  console.log(`UI layout metrics: ${path.join(outDir, 'metrics.json')}`);
  const hardFailures = failures.filter((failure) => enforce || failure.startsWith('script error'));
  console.log(hardFailures.length ? `UI layout: FAIL (${hardFailures.length})` : `UI layout: ${enforce ? 'PASS' : 'CAPTURED'}`);
  process.exit(hardFailures.length ? 1 : 0);
}
