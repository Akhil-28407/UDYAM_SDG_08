/**
 * Blueprint acceptance suite — every block maps to a section of
 * "Project 08 UDYAM — Software-First Blueprint" (FR-01…FR-06, section F roles, section M API contract,
 * section Q tests T01–T08 and the non-functional requirements). Runs against a throwaway MongoDB database.
 */
import { configureTestEnv, createHarness, inDays } from './harness';

configureTestEnv('bp');

type H = Awaited<ReturnType<typeof createHarness>>;
let h: H;
const uuid = '00000000-0000-4000-8000-000000000000';
const motivation = 'I have built similar tools before and will keep the client informed weekly.';

const briefBody = (over: Record<string, unknown> = {}) => ({
  title: `Brief ${Math.random().toString(36).slice(2, 8)}`, organization: 'Partner Org', clientCode: `BP-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
  problem: 'Records are kept on paper, so deadlines and stock levels are missed every month.', scope: 'A small web tool for the operations lead only.',
  deliverable: 'Deployed web app and a handover guide', skills: ['React'], acceptanceCriteria: ['Works on a phone', 'Exports to CSV'],
  milestoneTemplate: [{ title: 'Prototype', dueDate: inDays(10) }, { title: 'Pilot', dueDate: inDays(20) }], commitment: 'stipend', effortHours: 20, teamSize: 2,
  dueDate: inDays(30), applyBy: inDays(10), confidentiality: 'public', ...over,
});

/** Partner drafts → submits → admin publishes. Returns the brief id. */
async function publishedBrief(over: Record<string, unknown> = {}) {
  const res = await h.api().post('/api/briefs').set(h.as('partner')).send(briefBody({ reviewerId: h.ids.reviewer, ...over })).expect(201);
  await h.api().post(`/api/briefs/${res.body.id}/submit`).set(h.as('partner')).expect(200);
  await h.api().post(`/api/briefs/${res.body.id}/moderate`).set(h.as('admin')).send({ decision: 'approve' }).expect(200);
  return res.body.id as string;
}

/** Student applies, reviewer accepts; returns the work item id. */
async function teamFor(briefId: string, student: string, decide: Record<string, unknown> = {}) {
  const app = await h.api().post(`/api/briefs/${briefId}/applications`).set(h.as(student)).send({ motivation, consentToShare: true }).expect(201);
  const res = await h.api().post(`/api/applications/${app.body.id}/decision`).set(h.as('reviewer')).send({ decision: 'accept', ...decide }).expect(200);
  return res.body.workItemId as string;
}

/** Bring a work item to `in_review`: evidence on every milestone, all criteria met, deliverable linked. */
async function readyAndSubmit(workItemId: string, student: string) {
  const d = await h.api().get(`/api/work-items/${workItemId}`).set(h.as(student)).expect(200);
  for (const m of d.body.milestoneList) await h.api().patch(`/api/work-items/${workItemId}/milestones/${m.id}`).set(h.as(student)).send({ evidenceUrl: `https://github.com/demo/${m.id}`, state: 'completed' }).expect(200);
  for (const c of d.body.criteriaList) await h.api().patch(`/api/work-items/${workItemId}/criteria/${c.id}`).set(h.as(student)).send({ met: true }).expect(200);
  await h.api().patch(`/api/work-items/${workItemId}`).set(h.as(student)).send({ deliverableUrl: 'https://example.org/app' }).expect(200);
  await h.api().post(`/api/work-items/${workItemId}/submit`).set(h.as(student)).expect(200);
  return d.body.criteriaList as { id: string }[];
}

beforeAll(async () => {
  h = await createHarness();
  h.tokens.admin = (await h.signIn('admin@bp.local')).token;
  await h.join('partner', 'partner', 'Pat Partner');
  await h.join('partner2', 'partner', 'Paula Partner');
  await h.join('reviewer', 'reviewer', 'Rita Reviewer');
  await h.join('reviewer2', 'reviewer', 'Ravi Reviewer');
  for (const s of ['s1', 's2', 's3', 's4', 'outsider']) await h.join(s, 'student', `Student ${s.toUpperCase()}`);
});
afterAll(() => h.teardown());

describe('Section M — API contract and standard errors', () => {
  it('401 unauthenticated uses the safe error envelope with a request id', async () => {
    const res = await h.api().get('/api/work-items').expect(401);
    expect(res.body).toMatchObject({ statusCode: 401, message: expect.any(String), requestId: expect.any(String) });
    expect(JSON.stringify(res.body)).not.toMatch(/stack|Mongo|at \w+ \(/);
  });

  it('400 invalid input returns understandable field errors (T02)', async () => {
    const res = await h.api().post('/api/briefs').set(h.as('partner')).send({ title: 'x', dueDate: 'tomorrow' }).expect(400);
    expect(res.body.fields).toEqual(expect.objectContaining({ title: expect.any(String), dueDate: expect.any(String) }));
    expect(res.body.requestId).toBeDefined();
  });

  it('403 forbidden, 404 missing/not-visible and 409 conflicting state', async () => {
    await h.api().post('/api/briefs').set(h.as('s1')).send(briefBody()).expect(403);
    await h.api().get(`/api/briefs/${uuid}`).expect(404);
    await h.api().get('/api/briefs/not-a-uuid').expect(400);
    const id = await publishedBrief();
    await h.api().post(`/api/briefs/${id}/submit`).set(h.as('partner')).expect(409);
  });

  it('GET /api/briefs lists approved briefs with bounded pagination and no restricted fields', async () => {
    const res = await h.api().get('/api/briefs?page=1&limit=5').expect(200);
    expect(res.body).toEqual(expect.objectContaining({ items: expect.any(Array), total: expect.any(Number), page: 1, limit: 5, pages: expect.any(Number) }));
    expect(res.body.items.every((b: { status: string }) => b.status === 'published')).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/@bp\.local|moderationNote"\s*:\s*"/);
    await h.api().get('/api/briefs?limit=500').expect(400);
  });

  it('POST /api/briefs → 201 {id, status}', async () => {
    const res = await h.api().post('/api/briefs').set(h.as('partner')).send(briefBody()).expect(201);
    expect(res.body).toEqual(expect.objectContaining({ id: expect.any(String), status: 'draft' }));
  });

  it('POST /api/work-items creates work from a brief → 201 {id, status, data}; duplicates rejected', async () => {
    const briefId = await publishedBrief();
    await h.api().post('/api/work-items').set(h.as('s1')).send({ briefId }).expect(403);
    await h.api().post('/api/work-items').set(h.as('reviewer2')).send({ briefId }).expect(403);
    const res = await h.api().post('/api/work-items').set(h.as('reviewer')).send({ briefId }).expect(201);
    expect(res.body).toEqual(expect.objectContaining({ id: expect.any(String), status: 'in_progress', data: expect.objectContaining({ teamCode: expect.stringMatching(/-T1$/) }) }));
    await h.api().post('/api/work-items').set(h.as('reviewer')).send({ briefId }).expect(409);
    // The reviewer can then place a student into that exact team.
    const app = await h.api().post(`/api/briefs/${briefId}/applications`).set(h.as('s2')).send({ motivation, consentToShare: true }).expect(201);
    const placed = await h.api().post(`/api/applications/${app.body.id}/decision`).set(h.as('reviewer')).send({ decision: 'accept', workItemId: res.body.id }).expect(200);
    expect(placed.body.workItemId).toBe(res.body.id);
  });
});

describe('FR-01 / T08 — Verified client brief catalogue', () => {
  it('validates dates and required fields before saving', async () => {
    const bad = await h.api().post('/api/briefs').set(h.as('partner')).send(briefBody({ applyBy: inDays(40), dueDate: inDays(30) })).expect(400);
    expect(bad.body.fields.applyBy).toBeDefined();
    const past = await h.api().post('/api/briefs').set(h.as('partner')).send(briefBody({ dueDate: inDays(-1), applyBy: inDays(-3) })).expect(400);
    expect(past.body.fields.dueDate).toBeDefined();
    await h.api().post('/api/briefs').set(h.as('partner')).send(briefBody({ acceptanceCriteria: [] })).expect(400);
  });

  it('rejects duplicate open briefs with the same title (case-insensitive)', async () => {
    const title = 'Duplicate check brief title';
    await h.api().post('/api/briefs').set(h.as('partner')).send(briefBody({ title })).expect(201);
    const dup = await h.api().post('/api/briefs').set(h.as('partner')).send(briefBody({ title: title.toUpperCase() })).expect(409);
    expect(dup.body.fields.title).toBeDefined();
  });

  it('enforces allowed status transitions: approve before publish, only admins moderate', async () => {
    const res = await h.api().post('/api/briefs').set(h.as('partner')).send(briefBody({ reviewerId: h.ids.reviewer })).expect(201);
    await h.api().post(`/api/briefs/${res.body.id}/moderate`).set(h.as('admin')).send({ decision: 'approve' }).expect(409);
    await h.api().post(`/api/briefs/${res.body.id}/submit`).set(h.as('partner')).expect(200);
    await h.api().post(`/api/briefs/${res.body.id}/moderate`).set(h.as('partner')).send({ decision: 'approve' }).expect(403);
    await h.api().post(`/api/briefs/${res.body.id}/moderate`).set(h.as('admin')).send({ decision: 'request_changes' }).expect(400);
    const changes = await h.api().post(`/api/briefs/${res.body.id}/moderate`).set(h.as('admin')).send({ decision: 'request_changes', note: 'Please narrow the scope.' }).expect(200);
    expect(changes.body.status).toBe('changes_requested');
    await h.api().get(`/api/briefs/${res.body.id}`).expect(404);
  });

  it('cannot submit for approval without an assigned reviewer', async () => {
    const res = await h.api().post('/api/briefs').set(h.as('partner')).send(briefBody()).expect(201);
    const r = await h.api().post(`/api/briefs/${res.body.id}/submit`).set(h.as('partner')).expect(400);
    expect(r.body.fields.reviewerId).toBeDefined();
  });

  it('stale content: closed application windows block applying and are hidden by default (T04)', async () => {
    const id = await publishedBrief();
    await h.connection.collection('client_briefs').updateOne({ _id: id as never }, { $set: { applyBy: inDays(-1) } });
    const r = await h.api().post(`/api/briefs/${id}/applications`).set(h.as('s1')).send({ motivation, consentToShare: true }).expect(409);
    expect(r.body.message).toMatch(/closed/i);
    const open = await h.api().get('/api/briefs?limit=50').expect(200);
    expect(open.body.items.map((b: { id: string }) => b.id)).not.toContain(id);
    const all = await h.api().get('/api/briefs?availability=all&limit=50').expect(200);
    expect(all.body.items.find((b: { id: string }) => b.id === id).applicationsOpen).toBe(false);
  });

  it('confidential briefs show a pseudonymous client code publicly', async () => {
    const id = await publishedBrief({ confidentiality: 'confidential', organization: 'Secret Client Pvt Ltd' });
    const res = await h.api().get(`/api/briefs/${id}`).expect(200);
    expect(res.body.organization).toMatch(/^Client /);
    expect(JSON.stringify(res.body)).not.toContain('Secret Client');
  });

  it('application requires consent and a clear confirmation with next action (T01)', async () => {
    const id = await publishedBrief();
    await h.api().post(`/api/briefs/${id}/applications`).set(h.as('s3')).send({ motivation, consentToShare: false }).expect(400);
    const res = await h.api().post(`/api/briefs/${id}/applications`).set(h.as('s3')).send({ motivation, consentToShare: true }).expect(201);
    expect(res.body.status).toBe('pending');
    const detail = await h.api().get(`/api/briefs/${id}`).set(h.as('s3')).expect(200);
    expect(detail.body.myApplication.status).toBe('pending');
    expect(detail.body.permissions.canApply).toBe(false);
  });
});

describe('FR-02 — Work plan and milestones', () => {
  let briefId: string, workItemId: string;

  beforeAll(async () => {
    briefId = await publishedBrief({ teamSize: 1 });
    workItemId = await teamFor(briefId, 's1');
  });

  it('a team workspace copies the brief milestones and acceptance criteria', async () => {
    const res = await h.api().get(`/api/work-items/${workItemId}`).set(h.as('s1')).expect(200);
    expect(res.body.milestoneList.map((m: { title: string }) => m.title)).toEqual(['Prototype', 'Pilot']);
    expect(res.body.criteriaList).toHaveLength(2);
    expect(res.body.permissions).toEqual(expect.objectContaining({ canEdit: true, canSubmit: false }));
    expect(res.body.readiness).toEqual({ milestones: false, criteria: false, deliverable: false });
  });

  it('POST /api/work-items/{id}/milestones: assigned team adds, validates, rejects duplicates', async () => {
    await h.api().post(`/api/work-items/${workItemId}/milestones`).set(h.as('s1')).send({ title: 'Handover', dueDate: 'soon' }).expect(400);
    const res = await h.api().post(`/api/work-items/${workItemId}/milestones`).set(h.as('s1')).send({ title: 'Handover', dueDate: inDays(25) }).expect(201);
    expect(res.body.milestoneList).toHaveLength(3);
    await h.api().post(`/api/work-items/${workItemId}/milestones`).set(h.as('s1')).send({ title: 'handover', dueDate: inDays(26) }).expect(409);
    await h.api().post(`/api/work-items/${workItemId}/milestones`).set(h.as('outsider')).send({ title: 'Sneaky', dueDate: inDays(26) }).expect(404);
  });

  it('team capacity is enforced; a full team cannot take another member (T05)', async () => {
    const app = await h.api().post(`/api/briefs/${briefId}/applications`).set(h.as('s2')).send({ motivation, consentToShare: true }).expect(201);
    await h.api().post(`/api/applications/${app.body.id}/decision`).set(h.as('reviewer')).send({ decision: 'accept', workItemId }).expect(409);
    // The failed placement is rolled back: the application is still pending, not half-accepted.
    const q = await h.api().get('/api/applications/queue').set(h.as('reviewer')).expect(200);
    expect(q.body.find((a: { id: string }) => a.id === app.body.id).status).toBe('pending');
    // Auto-placement opens a second team instead.
    const ok = await h.api().post(`/api/applications/${app.body.id}/decision`).set(h.as('reviewer')).send({ decision: 'accept' }).expect(200);
    expect(ok.body.workItemId).not.toBe(workItemId);
  });

  it('concurrent decisions on one application: exactly one wins, no double write (T05)', async () => {
    const id = await publishedBrief({ teamSize: 3 });
    const app = await h.api().post(`/api/briefs/${id}/applications`).set(h.as('s4')).send({ motivation, consentToShare: true }).expect(201);
    const results = await Promise.all([1, 2, 3].map(() => h.api().post(`/api/applications/${app.body.id}/decision`).set(h.as('reviewer')).send({ decision: 'accept' })));
    expect(results.map(r => r.status).sort()).toEqual([200, 409, 409]);
    const teams = await h.connection.collection('work_items').find({ briefId: id }).toArray();
    expect(teams.reduce((n, t) => n + (t.memberIds as string[]).filter(m => m === h.ids.s4).length, 0)).toBe(1);
  });

  it('empty state: a student with no projects gets an empty list, not an error', async () => {
    const res = await h.api().get('/api/work-items').set(h.as('outsider')).expect(200);
    expect(res.body).toEqual([]);
  });
});

describe('FR-03 — Artifact evidence links', () => {
  let workItemId: string, milestoneId: string;

  beforeAll(async () => {
    workItemId = await teamFor(await publishedBrief(), 's2');
    milestoneId = (await h.api().get(`/api/work-items/${workItemId}`).set(h.as('s2'))).body.milestoneList[0].id;
  });

  it('only http(s) evidence links are accepted', async () => {
    for (const evidenceUrl of ['javascript:alert(1)', 'ftp://files.example.org/x', 'not a link']) {
      const r = await h.api().patch(`/api/work-items/${workItemId}/milestones/${milestoneId}`).set(h.as('s2')).send({ evidenceUrl }).expect(400);
      expect(r.body.fields.evidenceUrl).toBeDefined();
    }
  });

  it('a milestone cannot be completed, or keep its completed state, without evidence', async () => {
    await h.api().patch(`/api/work-items/${workItemId}/milestones/${milestoneId}`).set(h.as('s2')).send({ state: 'completed' }).expect(400);
    await h.api().patch(`/api/work-items/${workItemId}/milestones/${milestoneId}`).set(h.as('s2')).send({ evidenceUrl: 'https://github.com/demo/proto', state: 'completed' }).expect(200);
    await h.api().patch(`/api/work-items/${workItemId}/milestones/${milestoneId}`).set(h.as('s2')).send({ evidenceUrl: null }).expect(400);
  });

  it('maintains a change trail (system check-in + audit log)', async () => {
    const d = await h.api().get(`/api/work-items/${workItemId}`).set(h.as('s2')).expect(200);
    expect(d.body.checkIns.some((c: { kind: string; body: string }) => c.kind === 'system' && /moved to completed/.test(c.body))).toBe(true);
    const audit = await h.api().get('/api/admin/audit?entity=milestone').set(h.as('admin')).expect(200);
    expect(audit.body.items.some((a: { entityId: string; actor: string }) => a.entityId === milestoneId && a.actor === 'Student S2')).toBe(true);
  });

  it('other users cannot see or change the evidence (T03)', async () => {
    await h.api().get(`/api/work-items/${workItemId}`).set(h.as('outsider')).expect(404);
    await h.api().patch(`/api/work-items/${workItemId}/milestones/${milestoneId}`).set(h.as('outsider')).send({ evidenceUrl: 'https://evil.example' }).expect(404);
    await h.api().get(`/api/work-items/${workItemId}`).set(h.as('reviewer2')).expect(404);
  });
});

describe('FR-04 — Reviewer feedback and acceptance', () => {
  let workItemId: string, criteria: { id: string }[];

  beforeAll(async () => {
    workItemId = await teamFor(await publishedBrief(), 's3');
  });

  it('submission is blocked until milestones, criteria and deliverable are ready', async () => {
    const r = await h.api().post(`/api/work-items/${workItemId}/submit`).set(h.as('s3')).expect(400);
    expect(Object.keys(r.body.fields).sort()).toEqual(['criteria', 'deliverableUrl', 'milestones']);
    criteria = await readyAndSubmit(workItemId, 's3');
  });

  it('after submission the work is read-only for the team (invalid transition → 409)', async () => {
    await h.api().patch(`/api/work-items/${workItemId}`).set(h.as('s3')).send({ deliverableUrl: 'https://example.org/v2' }).expect(409);
    await h.api().post(`/api/work-items/${workItemId}/submit`).set(h.as('s3')).expect(409);
  });

  it('only the assigned reviewer records a review; feedback is required', async () => {
    await h.api().post(`/api/work-items/${workItemId}/reviews`).set(h.as('s3')).send({ decision: 'accepted', feedback: 'Looks good to me overall.', criteria: [] }).expect(403);
    await h.api().post(`/api/work-items/${workItemId}/reviews`).set(h.as('reviewer2')).send({ decision: 'accepted', feedback: 'Looks good to me overall.', criteria: [] }).expect(404);
    await h.api().post(`/api/work-items/${workItemId}/reviews`).set(h.as('reviewer')).send({ decision: 'accepted', feedback: 'ok', criteria: [] }).expect(400);
  });

  it('accepting requires every criterion verified; "request changes" reopens the work', async () => {
    const all = criteria.map(c => ({ id: c.id, met: true }));
    const r = await h.api().post(`/api/work-items/${workItemId}/reviews`).set(h.as('reviewer')).send({ decision: 'accepted', feedback: 'Nearly there, one criterion left.', criteria: [{ id: criteria[0].id, met: true }] }).expect(400);
    expect(r.body.fields.criteria).toBeDefined();
    const changes = await h.api().post(`/api/work-items/${workItemId}/reviews`).set(h.as('reviewer')).send({ decision: 'changes_requested', feedback: 'Please add the CSV export before handover.', criteria: [{ id: criteria[0].id, met: true }] }).expect(201);
    expect(changes.body.status).toBe('changes_requested');
    expect(changes.body.permissions.canEdit).toBe(false); // the reviewer cannot edit the team's work
    expect((await h.api().get(`/api/work-items/${workItemId}`).set(h.as('s3'))).body.permissions.canEdit).toBe(true);
    // Reviewer's verified view replaces the self-check: the team must re-check and resubmit.
    expect(changes.body.criteriaList.filter((c: { met: boolean }) => !c.met)).toHaveLength(1);
    await h.api().patch(`/api/work-items/${workItemId}/criteria/${criteria[1].id}`).set(h.as('s3')).send({ met: true }).expect(200);
    await h.api().post(`/api/work-items/${workItemId}/submit`).set(h.as('s3')).expect(200);
    // Double-submitted acceptance: exactly one decision is recorded (T05).
    const both = await Promise.all([1, 2].map(() => h.api().post(`/api/work-items/${workItemId}/reviews`).set(h.as('reviewer')).send({ decision: 'accepted', feedback: 'All criteria verified with the client on a phone.', criteria: all, rating: 4 })));
    expect(both.map(b => b.status).sort()).toEqual([201, 409]);
    const final = await h.api().get(`/api/work-items/${workItemId}`).set(h.as('s3')).expect(200);
    expect(final.body.status).toBe('accepted');
    expect(final.body.reviews).toHaveLength(2);
    expect(final.body.reviews[0]).toEqual(expect.objectContaining({ decision: 'accepted', rating: 4, reviewerRole: 'reviewer', reviewer: expect.objectContaining({ name: 'Rita Reviewer' }) }));
  });
});

describe('FR-05 — Portfolio publication consent', () => {
  let workItemId: string, portfolioId: string, slug: string;

  beforeAll(async () => {
    workItemId = await teamFor(await publishedBrief(), 's4');
    const criteria = await readyAndSubmit(workItemId, 's4');
    await h.api().post(`/api/work-items/${workItemId}/reviews`).set(h.as('reviewer')).send({ decision: 'accepted', feedback: 'Meets every agreed criterion; verified with the client.', criteria: criteria.map(c => ({ id: c.id, met: true })), rating: 5 }).expect(201);
  });

  it('only team members can create an artefact, once, from accepted work', async () => {
    const body = { workItemId, title: 'Inventory tracker', summary: 'Built a phone-first stock tracker that replaced notebook tracking for the client team.', sanitizedUrl: 'https://github.com/demo/inventory' };
    await h.api().post('/api/portfolio').set(h.as('outsider')).send(body).expect(404);
    const res = await h.api().post('/api/portfolio').set(h.as('s4')).send(body).expect(201);
    portfolioId = res.body.id; slug = res.body.slug;
    expect(res.body.publicStatus).toBe('private');
    await h.api().post('/api/portfolio').set(h.as('s4')).send(body).expect(409);
  });

  it('stays private until the owner gives the current consent version', async () => {
    await h.api().get(`/api/portfolio/public/${slug}`).expect(404);
    await h.api().post(`/api/portfolio/${portfolioId}/publish`).set(h.as('s4')).send({ consent: true, consentVersion: 'portfolio-consent-v0' }).expect(400);
    await h.api().post(`/api/portfolio/${portfolioId}/publish`).set(h.as('admin')).send({ consent: true, consentVersion: 'portfolio-consent-v1' }).expect(403);
    const res = await h.api().post(`/api/portfolio/${portfolioId}/publish`).set(h.as('s4')).send({ consent: true, consentVersion: 'portfolio-consent-v1' }).expect(201);
    expect(res.body).toEqual(expect.objectContaining({ id: portfolioId, publicStatus: 'public' }));
    await h.api().post(`/api/portfolio/${portfolioId}/publish`).set(h.as('s4')).send({ consent: true, consentVersion: 'portfolio-consent-v1' }).expect(409);
  });

  it('the public view is sanitised and shows the reviewer verification', async () => {
    const res = await h.api().get(`/api/portfolio/public/${slug}`).expect(200);
    expect(res.body.verification).toEqual(expect.objectContaining({ rating: 5, reviewer: expect.objectContaining({ name: 'Rita Reviewer' }) }));
    expect(res.body.project.deliverableUrl).toBeUndefined();
    expect(res.body.consentVersion).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/@bp\.local|email/);
  });

  it('consent can be withdrawn; confidential client work can never be published', async () => {
    await h.api().post(`/api/portfolio/${portfolioId}/unpublish`).set(h.as('s4')).expect(200);
    await h.api().get(`/api/portfolio/public/${slug}`).expect(404);
    const wid = await teamFor(await publishedBrief({ confidentiality: 'confidential' }), 's1');
    const c = await readyAndSubmit(wid, 's1');
    await h.api().post(`/api/work-items/${wid}/reviews`).set(h.as('reviewer')).send({ decision: 'accepted', feedback: 'Accepted against all agreed criteria.', criteria: c.map(x => ({ id: x.id, met: true })) }).expect(201);
    const p = await h.api().post('/api/portfolio').set(h.as('s1')).send({ workItemId: wid, title: 'Confidential work', summary: 'Delivered an internal tool for a confidential client under NDA terms.' }).expect(201);
    const r = await h.api().post(`/api/portfolio/${p.body.id}/publish`).set(h.as('s1')).send({ consent: true, consentVersion: 'portfolio-consent-v1' }).expect(409);
    expect(r.body.message).toMatch(/confidential/i);
  });

  it('the database itself refuses a public item without consent', async () => {
    await expect(h.connection.collection('portfolio_items').updateOne({ _id: portfolioId as never }, { $set: { publicStatus: 'public', consentVersion: null } })).rejects.toMatchObject({ code: 121 });
  });
});

describe('FR-06 — Verified opportunity directory', () => {
  let oppId: string;
  const opp = { title: 'Data analyst internship', organization: 'Analytics Co', type: 'internship', details: 'Six-month internship building dashboards for operations teams.', officialUrl: 'https://example.org/jobs/analyst' };

  it('partner submissions stay unlisted until someone else verifies the source', async () => {
    await h.api().post('/api/opportunities').set(h.as('partner')).send({ ...opp, officialUrl: 'not-a-url' }).expect(400);
    const res = await h.api().post('/api/opportunities').set(h.as('partner')).send(opp).expect(201);
    oppId = res.body.id;
    expect(res.body.status).toBe('draft');
    const pub = await h.api().get('/api/opportunities').expect(200);
    expect(pub.body.items.map((o: { id: string }) => o.id)).not.toContain(oppId);
    await h.api().post(`/api/opportunities/${oppId}/verify`).set(h.as('partner')).send({ reviewDue: inDays(30), note: 'Checked the careers page.' }).expect(403);
    await h.api().post(`/api/opportunities/${oppId}/verify`).set(h.as('reviewer')).send({ reviewDue: inDays(-1), note: 'Checked the careers page.' }).expect(400);
    const v = await h.api().post(`/api/opportunities/${oppId}/verify`).set(h.as('reviewer')).send({ reviewDue: inDays(30), note: 'Checked the official careers page.' }).expect(200);
    expect(v.body).toEqual(expect.objectContaining({ status: 'published', stale: false, verifiedBy: expect.objectContaining({ name: 'Rita Reviewer' }) }));
  });

  it('a reviewer cannot verify a listing they authored themselves', async () => {
    const own = await h.api().post('/api/opportunities').set(h.as('reviewer')).send({ ...opp, title: 'Reviewer-authored listing' }).expect(201);
    await h.api().post(`/api/opportunities/${own.body.id}/verify`).set(h.as('reviewer')).send({ reviewDue: inDays(30), note: 'Checked the careers page.' }).expect(403);
  });

  it('listings past their review date are flagged stale (T04)', async () => {
    await h.connection.collection('opportunities').updateOne({ _id: oppId as never }, { $set: { reviewDue: inDays(-2) } });
    const res = await h.api().get('/api/opportunities').expect(200);
    expect(res.body.items.find((o: { id: string }) => o.id === oppId).stale).toBe(true);
  });

  it('tracking "applied" needs consent; small groups are suppressed', async () => {
    await h.api().post(`/api/opportunities/${oppId}/interest`).set(h.as('s1')).send({ status: 'applied', consentToTrack: false }).expect(400);
    await h.api().post(`/api/opportunities/${oppId}/interest`).set(h.as('s1')).send({ status: 'applied', consentToTrack: true }).expect(200);
    const m = await h.api().get('/api/opportunities/manage').set(h.as('admin')).expect(200);
    expect(m.body.find((o: { id: string }) => o.id === oppId).engagement.applied).toBe('<5');
  });

  it('editing by the partner sends a published listing back for re-verification', async () => {
    const res = await h.api().patch(`/api/opportunities/${oppId}`).set(h.as('partner')).send({ title: 'Data analyst internship (updated)' }).expect(200);
    expect(res.body.status).toBe('draft');
    await h.api().patch(`/api/opportunities/${oppId}`).set(h.as('partner2')).send({ title: 'Hijack' }).expect(403);
  });
});

describe('Section F — Roles and least privilege (T03)', () => {
  it('public users read only published data', async () => {
    await h.api().get('/api/users').expect(401);
    await h.api().get('/api/admin/stats').expect(401);
    await h.api().get('/api/opportunities/manage').expect(401);
  });

  it('participants cannot approve their own content or reach admin data', async () => {
    await h.api().get('/api/admin/stats').set(h.as('s1')).expect(403);
    await h.api().get('/api/users').set(h.as('reviewer')).expect(403);
    await h.api().get('/api/admin/export/briefs').set(h.as('partner')).expect(403);
  });

  it('nobody can self-grant privileges', async () => {
    await h.api().patch(`/api/users/${h.ids.s1}`).set(h.as('s1')).send({ role: 'admin' }).expect(403);
    const self = (await h.api().get('/api/auth/me').set(h.as('admin'))).body.user.id;
    await h.api().patch(`/api/users/${self}`).set(h.as('admin')).send({ role: 'student' }).expect(403);
    const { token } = await h.signIn('wannabe@bp.local');
    await h.api().post('/api/auth/onboarding').set({ Authorization: `Bearer ${token}` }).send({ name: 'Wanna Be', role: 'admin' }).expect(400);
  });

  it('suspension takes effect immediately for an existing session', async () => {
    const { token, user } = await h.signIn('tosuspend@bp.local');
    await h.api().post('/api/auth/onboarding').set({ Authorization: `Bearer ${token}` }).send({ name: 'To Suspend', role: 'student' }).expect(201);
    await h.api().get('/api/work-items').set({ Authorization: `Bearer ${token}` }).expect(200);
    await h.api().patch(`/api/users/${user.id}`).set(h.as('admin')).send({ status: 'suspended' }).expect(200);
    await h.api().get('/api/work-items').set({ Authorization: `Bearer ${token}` }).expect(401);
  });
});

describe('Sections D/I — Outcome indicators and T07 export reconciliation', () => {
  it('aggregate totals match the database', async () => {
    const stats = (await h.api().get('/api/admin/stats').set(h.as('admin')).expect(200)).body;
    const db = h.connection;
    expect(stats.users.total).toBe(await db.collection('users').countDocuments());
    expect(stats.briefs.total).toBe(await db.collection('client_briefs').countDocuments());
    expect(stats.work.total).toBe(await db.collection('work_items').countDocuments());
    expect(stats.outcomes.deliverablesAccepted).toBe(await db.collection('work_items').countDocuments({ status: 'accepted' }));
    expect(stats.outcomes.reviewsRecorded).toBe(await db.collection('reviews').countDocuments());
    expect(stats.outcomes.reviewedArtefacts).toBe(await db.collection('portfolio_items').countDocuments());
    expect(stats.method).toMatch(/not employment outcomes/);
  });

  it('CSV exports reconcile with the database and exclude unauthorised fields', async () => {
    for (const [dataset, coll] of [['briefs', 'client_briefs'], ['work-items', 'work_items'], ['reviews', 'reviews'], ['opportunities', 'opportunities']] as const) {
      const res = await h.api().get(`/api/admin/export/${dataset}`).set(h.as('admin')).expect(200);
      const lines = res.text.trim().split('\n');
      expect(lines.length - 1).toBe(await h.connection.collection(coll).countDocuments());
      expect(res.text).not.toMatch(/@bp\.local|email|motivation/i);
    }
    await h.api().get('/api/admin/export/users').set(h.as('admin')).expect(404);
  });

  it('spreadsheet formula injection is neutralised in exports', async () => {
    await h.api().post('/api/briefs').set(h.as('partner')).send(briefBody({ title: '=HYPERLINK("http://evil")' })).expect(201);
    const res = await h.api().get('/api/admin/export/briefs').set(h.as('admin')).expect(200);
    expect(res.text).toContain(`"'=HYPERLINK`);
  });
});

describe('Non-functional — security, privacy and logging', () => {
  it('sign-in codes are stored only as hashes', async () => {
    await h.api().post('/api/auth/otp/request').send({ email: 'hash@bp.local' }).expect(200);
    const code = h.codes.get('hash@bp.local')!;
    const doc = await h.connection.collection('otp_codes').findOne({ email: 'hash@bp.local' });
    expect(doc!.codeHash).toHaveLength(64);
    expect(JSON.stringify(doc)).not.toContain(code);
  });

  it('the audit log records privileged changes without secrets or free-text payloads', async () => {
    const logs = await h.connection.collection('audit_logs').find().toArray();
    expect(logs.some(l => l.action === 'user.approved')).toBe(true);
    expect(logs.some(l => l.action === 'brief.published')).toBe(true);
    const text = JSON.stringify(logs);
    for (const code of h.codes.values()) expect(text).not.toContain(code);
    expect(text).not.toContain(motivation);
  });

  it('security headers are set (helmet)', async () => {
    const res = await h.api().get('/api/health').expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.body).toEqual(expect.objectContaining({ status: 'ok', database: 'mongodb' }));
  });

  it('approved deletion process: anonymisation removes personal data but keeps the reviewed record', async () => {
    const before = await h.connection.collection('reviews').countDocuments();
    await h.api().post(`/api/users/${h.ids.s4}/anonymize`).set(h.as('s1')).expect(403);
    const res = await h.api().post(`/api/users/${h.ids.s4}/anonymize`).set(h.as('admin')).expect(200);
    expect(res.body.anonymized).toBe(true);
    const u = await h.connection.collection('users').findOne({ _id: h.ids.s4 as never });
    expect(u).toEqual(expect.objectContaining({ status: 'suspended', organization: null, headline: null }));
    expect(u!.email).not.toContain('s4@');
    expect(u!.name).toMatch(/^Former member /);
    await h.api().get('/api/work-items').set(h.as('s4')).expect(401);
    expect(await h.connection.collection('reviews').countDocuments()).toBe(before);
    expect(await h.connection.collection('portfolio_items').countDocuments({ ownerId: h.ids.s4, publicStatus: 'public' })).toBe(0);
    await h.api().post(`/api/users/${h.ids.s4}/anonymize`).set(h.as('admin')).expect(400);
  });

  it('schema migrations are versioned and recorded', async () => {
    const applied = await h.connection.collection('migrations').find().toArray();
    expect(applied.map(m => m._id)).toEqual(['001-collections-and-validators', '002-indexes']);
  });
});

// Runs last: once the OTP limit is exceeded the client IP stays blocked for the rest of the window.
describe('Section M — rate limiting of public intake', () => {
  it('429 for excessive public requests (OTP rate limit)', async () => {
    process.env.OTP_RATE_LIMIT = '1';
    try {
      let last = 0;
      for (let i = 0; i < 3; i++) last = (await h.api().post('/api/auth/otp/request').send({ email: `flood${i}@bp.local` })).status;
      expect(last).toBe(429);
    } finally {
      process.env.OTP_RATE_LIMIT = '100';
    }
  });
});
