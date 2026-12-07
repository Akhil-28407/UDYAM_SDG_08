/* Unit tests for pure domain rules (no database). */
import { cleanList, isPast, paginate, slugify, today, addDays } from './util';
import { personRef, serializeBrief, workItemSummary } from './serializers';
import { suppress } from '../opportunities/opportunities.service';
import { csv } from '../admin/admin.service';
import { plain, like, exact } from '../database/db.service';
import type { ClientBrief, User, WorkItem } from '../database/models';

const user = (over: Partial<User> = {}): User => ({ id: 'u1', email: 'a@b.c', name: 'Asha', role: 'student', status: 'active', organization: 'KLU', headline: null, skills: null, locale: 'en', lastLoginAt: null, createdAt: new Date(), updatedAt: new Date(), ...over });
const brief = (over: Partial<ClientBrief> = {}): ClientBrief => ({
  id: 'b1', title: 'T', clientCode: 'CL-1', organization: 'Real Org', problem: 'p', scope: 's', deliverable: 'd', skills: [], acceptanceCriteria: ['a'], milestoneTemplate: [],
  commitment: 'paid', effortHours: 10, teamSize: 2, dueDate: addDays(10), applyBy: addDays(5), confidentiality: 'public', status: 'published', moderationNote: 'internal note',
  version: 1, ownerId: 'u1', reviewerId: null, publishedAt: new Date(), createdAt: new Date(), updatedAt: new Date(), ...over,
});

describe('util', () => {
  it('dates: today/addDays/isPast', () => {
    expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(isPast(addDays(-1))).toBe(true);
    expect(isPast(today())).toBe(false);
    expect(isPast(null)).toBe(false);
  });
  it('cleanList trims, drops blanks and de-duplicates case-insensitively', () => {
    expect(cleanList([' React ', 'react', '', 'SQL'])).toEqual(['React', 'SQL']);
  });
  it('slugify is URL-safe and unique-suffixed', () => {
    expect(slugify('Hello, World! ✨')).toMatch(/^hello-world-[0-9a-f]{6}$/);
    expect(slugify('***')).toMatch(/^work-/);
  });
  it('paginate reports pages', () => {
    expect(paginate([1, 2], 25, 2, 10)).toEqual({ items: [1, 2], total: 25, page: 2, limit: 10, pages: 3 });
  });
});

describe('privacy rules', () => {
  it('personRef never exposes email', () => {
    expect(personRef(user())).toEqual({ id: 'u1', name: 'Asha', organization: 'KLU', role: 'student' });
    expect(personRef(null)).toBeNull();
  });
  it('small groups are suppressed (<5)', () => {
    expect([0, 1, 4, 5, 9].map(suppress)).toEqual([0, '<5', '<5', 5, 9]);
  });
  it('confidential briefs hide the organisation and moderation notes from the public', () => {
    const pub = serializeBrief(brief({ confidentiality: 'confidential' }));
    expect(pub.organization).toBe('Client CL-1');
    expect(pub.moderationNote).toBeUndefined();
    expect(serializeBrief(brief({ confidentiality: 'confidential' }), { privileged: true }).organization).toBe('Real Org');
  });
  it('stale and open flags follow the dates (T04)', () => {
    expect(serializeBrief(brief({ applyBy: addDays(-1) })).applicationsOpen).toBe(false);
    expect(serializeBrief(brief({ dueDate: addDays(-1), applyBy: addDays(-5) })).stale).toBe(true);
  });
});

describe('exports', () => {
  it('neutralises spreadsheet formulas and quotes cells', () => {
    const out = csv([{ a: '=SUM(1)', b: 'say "hi"', c: null, d: new Date('2026-01-01T00:00:00Z') }]);
    expect(out.split('\n')[1]).toBe(`"'=SUM(1)","say ""hi""","","2026-01-01T00:00:00.000Z"`);
    expect(csv([])).toBe('');
  });
});

describe('work item summary', () => {
  it('progress counts completed milestones and met criteria', () => {
    const w = {
      id: 'w1', briefId: 'b1', teamCode: 'CL-1-T1', status: 'in_progress', scopeVersion: 1, deliverableUrl: null, handoverNote: null, memberIds: ['u1'], submittedAt: null, acceptedAt: null,
      createdAt: new Date(), updatedAt: new Date(), criteria: [{ id: 'c1', label: 'a', met: true }, { id: 'c2', label: 'b', met: false }],
      milestones: [{ id: 'm1', workItemId: 'w1', position: 0, title: 'x', dueDate: addDays(1), state: 'completed', evidenceUrl: 'https://e.x', completedAt: new Date(), updatedAt: new Date() },
        { id: 'm2', workItemId: 'w1', position: 1, title: 'y', dueDate: addDays(2), state: 'pending', evidenceUrl: null, completedAt: null, updatedAt: new Date() }],
      brief: brief(), members: [user()],
    } as WorkItem & { brief: ClientBrief; members: User[] };
    const s = workItemSummary(w);
    expect(s.progress).toBe(50);
    expect(s.milestones.next?.id).toBe('m2');
    expect(s.members[0]).not.toHaveProperty('email');
  });
});

describe('MongoDB helpers', () => {
  it('plain() maps _id to id, including embedded milestones in position order', () => {
    const out = plain<WorkItem>({ _id: 'w1', milestones: [{ _id: 'm2', position: 1 }, { _id: 'm1', position: 0 }] });
    expect(out.id).toBe('w1');
    expect(out.milestones.map(m => [m.id, m.workItemId])).toEqual([['m1', 'w1'], ['m2', 'w1']]);
  });
  it('search input is escaped (no regex injection)', () => {
    expect(like('a.b*').test('xa.b*y')).toBe(true);
    expect(like('a.b*').test('axbbb')).toBe(false);
    expect(exact('Title').test('title')).toBe(true);
    expect(exact('Title').test('Title 2')).toBe(false);
  });
});

describe('mail safety', () => {
  it('never emails reserved demo domains', async () => {
    const { isUndeliverable } = await import('../mail/mail.service');
    for (const a of ['student@udyam.test', 'x@a.invalid', 'y@host.local', 'z@example.com', 'w@sub.example']) expect(isUndeliverable(a)).toBe(true);
    for (const a of ['ibas@gmail.com', 'staff@kluniversity.in', 'test@testing.com', 'me@local-shop.in']) expect(isUndeliverable(a)).toBe(false);
  });
});
