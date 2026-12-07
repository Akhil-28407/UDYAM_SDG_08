/* Synthetic demo data — never real people or clients. Run: npm run seed */
import '../env';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { mongoUri } from '../env';
import { addDays } from '../common/util';
import { CONSENT_VERSION } from '../common/enums';
import { runMigrations } from './migrations';
import { MODELS } from './models';
import type { ClientBrief, User, WorkItem } from './models';
import type { MilestoneState } from '../common/enums';

async function seed() {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to seed a production database.');
  const uri = mongoUri();
  const connection = await mongoose.createConnection(uri, { autoIndex: false, autoCreate: false }).asPromise();
  const dbName = connection.db!.databaseName;
  // The cluster may be shared with other projects: only ever reset a database that is clearly UDYAM's.
  if (!/udyam/i.test(dbName) && process.env.SEED_ALLOW_ANY_DB !== 'true') {
    await connection.close();
    throw new Error(`Refusing to reset database "${dbName}": the name must contain "udyam" (point MONGODB_URI at …/udyam).`);
  }
  await connection.dropDatabase();
  await runMigrations(connection, msg => console.log(msg));
  const model = Object.fromEntries(MODELS.map(m => [m.name, connection.model(m.name, m.schema)])) as Record<(typeof MODELS)[number]['name'], mongoose.Model<any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const insert = async <T,>(name: keyof typeof model, data: Record<string, unknown>): Promise<T> => {
    const doc = (await model[name].create(data)).toObject();
    const { _id, ...rest } = doc as Record<string, unknown>;
    return { id: _id, ...rest } as T;
  };
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000);

  const mk = (email: string, name: string, role: User['role'], organization: string, headline: string, skills: string[] = [], status: User['status'] = 'active') =>
    insert<User>('User', { email, name, role, organization, headline, skills, status });

  const admin = await mk((process.env.ADMIN_EMAIL || 'admin@udyam.test').toLowerCase(), process.env.ADMIN_NAME || 'Platform Admin', 'admin', 'UDYAM', 'Service owner, KL University pilot');
  const client = await mk('client@udyam.test', 'Priya Sharma', 'partner', 'KLU Placement Cell', 'Coordinator, campus placement cell');
  const client2 = await mk('client2@udyam.test', 'Ravi Teja', 'partner', 'Mangalagiri Handloom Cooperative', 'Operations lead');
  const reviewer = await mk('reviewer@udyam.test', 'Dr. Anitha Rao', 'reviewer', 'Dept. of CSE, KL University', 'Associate Professor · Software Engineering');
  const reviewer2 = await mk('reviewer2@udyam.test', 'Kiran Kumar', 'reviewer', 'Industry mentor', 'Senior Product Designer');
  const aarav = await mk('student@udyam.test', 'Aarav Reddy', 'student', 'KL University · B.Tech CSE', 'Full-stack learner who likes shipping useful tools', ['React', 'Node.js', 'SQL']);
  const meghana = await mk('student2@udyam.test', 'Meghana Iyer', 'student', 'KL University · B.Tech ECE', 'Data + design', ['Figma', 'Python', 'Data analysis']);
  const sai = await mk('student3@udyam.test', 'Sai Charan', 'student', 'KL University · BCA', 'Accessibility nerd', ['HTML/CSS', 'Accessibility', 'React']);
  const divya = await mk('student4@udyam.test', 'Divya Lakshmi', 'student', 'KL University · B.Sc Data Science', 'Turning messy data into decisions', ['Python', 'Pandas', 'Power BI']);
  await mk('pending@udyam.test', 'Suresh Babu', 'reviewer', 'Local IT firm', 'Engineering manager — volunteer reviewer', [], 'pending');

  const brief = (b: Partial<ClientBrief>) => insert<ClientBrief>('ClientBrief', { teamSize: 3, confidentiality: 'public', version: 1, moderationNote: null, publishedAt: null, ...b });

  const handloom = await brief({
    title: 'Inventory & order tracker for a handloom cooperative', clientCode: 'MHC-01', organization: client2.organization!, ownerId: client2.id, reviewerId: reviewer.id,
    problem: 'Orders from 40+ weavers are tracked in notebooks and WhatsApp messages. The cooperative loses track of yarn stock and delivery dates during the festival season.',
    scope: 'A mobile-friendly web tool for stock in/out and order status. Out of scope: payments, accounting, customer-facing storefront.',
    deliverable: 'Deployed web app + 2-page handover guide in English and Telugu for the operations lead.',
    skills: ['React', 'Node.js', 'SQL', 'UX research'], commitment: 'stipend', effortHours: 60, dueDate: addDays(35), applyBy: addDays(10), status: 'published', publishedAt: ago(12),
    acceptanceCriteria: ['Operations lead can record stock in/out in under 30 seconds on a phone', 'Orders show status and due date, sortable by due date', 'Data can be exported to CSV', 'Handover guide is reviewed by the client'],
    milestoneTemplate: [{ title: 'Discovery interview & workflow map', dueDate: addDays(-4) }, { title: 'Clickable prototype tested with 3 weavers', dueDate: addDays(8) }, { title: 'MVP deployed to pilot', dueDate: addDays(25) }, { title: 'Handover & training', dueDate: addDays(33) }],
  });
  const nss = await brief({
    title: 'Accessible registration site for NSS blood donation camp', clientCode: 'KLU-NSS-02', organization: 'KLU NSS Unit', ownerId: client.id, reviewerId: reviewer2.id,
    problem: 'Volunteers register donors on paper forms. Donors with low vision struggled with the previous Google Form and slots were double-booked.',
    scope: 'Slot booking with eligibility self-check and reminder SMS copy. Out of scope: medical records.',
    deliverable: 'Accessible static site + slot sheet export, WCAG 2.2 AA checklist.', skills: ['HTML/CSS', 'Accessibility', 'React'], commitment: 'volunteer', effortHours: 25,
    dueDate: addDays(20), applyBy: addDays(-15), status: 'published', publishedAt: ago(40),
    acceptanceCriteria: ['Keyboard-only booking works end to end', 'Contrast and labels pass an axe scan with no critical issues', 'No double booking of a slot'],
    milestoneTemplate: [{ title: 'Wireframes & accessibility plan', dueDate: addDays(-30) }, { title: 'Booking flow built', dueDate: addDays(-20) }, { title: 'Accessibility audit & fixes', dueDate: addDays(-12) }],
  });
  const placement = await brief({
    title: 'Placement drive analytics dashboard for the placement cell', clientCode: 'KLU-PC-03', organization: client.organization!, ownerId: client.id, reviewerId: reviewer.id,
    problem: 'Placement data lives in 12 spreadsheets per year. The cell cannot quickly answer which departments need extra preparation support before a drive.',
    scope: 'Clean the last two years of anonymised data and build a dashboard with department-wise conversion. Out of scope: student-level ranking or prediction.',
    deliverable: 'Dashboard (Power BI or web) + data dictionary + cleaning notebook.', skills: ['Python', 'Pandas', 'Power BI', 'Data analysis'], commitment: 'paid', effortHours: 45,
    dueDate: addDays(40), applyBy: addDays(14), status: 'published', publishedAt: ago(5), teamSize: 2,
    acceptanceCriteria: ['All source sheets merged with a documented data dictionary', 'Department-wise conversion and trend charts', 'No personally identifying fields in the dashboard'],
    milestoneTemplate: [{ title: 'Data audit', dueDate: addDays(12) }, { title: 'Cleaning notebook', dueDate: addDays(22) }, { title: 'Dashboard v1 review', dueDate: addDays(34) }],
  });
  const alumni = await brief({
    title: 'Alumni directory clean-up and de-duplication', clientCode: 'KLU-AL-04', organization: 'KLU Alumni Office', ownerId: client.id, reviewerId: reviewer.id,
    problem: 'The alumni directory has thousands of duplicate and outdated rows, so event invitations bounce and some alumni get three copies.',
    scope: 'Write a repeatable de-duplication script and a short report. Out of scope: contacting alumni.', deliverable: 'Script repository + before/after quality report.',
    skills: ['Python', 'Data analysis'], commitment: 'stipend', effortHours: 30, dueDate: addDays(9), applyBy: addDays(-20), status: 'published', publishedAt: ago(35), confidentiality: 'internal', teamSize: 1,
    acceptanceCriteria: ['Duplicate rate reduced and measured', 'Script is documented and re-runnable', 'Report explains limitations'],
    milestoneTemplate: [{ title: 'Profiling report', dueDate: addDays(-18) }, { title: 'De-dup script', dueDate: addDays(-6) }],
  });
  await brief({
    title: 'Telugu–English FAQ assistant for the central library', clientCode: 'KLU-LIB-05', organization: 'KLU Central Library', ownerId: client.id, reviewerId: reviewer2.id,
    problem: 'Library staff answer the same 30 questions about timings, renewals and e-resources every day, often in Telugu, at the help desk.',
    scope: 'A searchable bilingual FAQ page with staff-editable answers. Out of scope: AI-generated answers without staff review.', deliverable: 'FAQ web page + editing guide.',
    skills: ['React', 'Content design', 'Telugu'], commitment: 'volunteer', effortHours: 20, dueDate: addDays(45), applyBy: addDays(20), status: 'submitted',
    acceptanceCriteria: ['Every answer approved by library staff', 'Works on a phone and supports Telugu script search'], milestoneTemplate: [{ title: 'Collect FAQs with staff', dueDate: addDays(25) }, { title: 'Launch FAQ page', dueDate: addDays(42) }],
  });
  await brief({
    title: 'Social media starter kit for the campus café', clientCode: 'CC-06', organization: client2.organization!, ownerId: client2.id, reviewerId: null,
    problem: 'The café wants a consistent look on Instagram but has no designer and limited time each week to post updates.',
    scope: 'Templates and a posting calendar.', deliverable: '12 editable templates + one-month calendar.', skills: ['Figma', 'Branding'], commitment: 'paid', effortHours: 15,
    dueDate: addDays(30), applyBy: addDays(12), status: 'draft', acceptanceCriteria: ['Templates editable in Canva or Figma'], milestoneTemplate: [{ title: 'Moodboard', dueDate: addDays(15) }],
  });

  const app = (b: ClientBrief, s: User, status: string, motivation: string, extra: Record<string, unknown> = {}) =>
    insert('Application', { briefId: b.id, studentId: s.id, status, motivation, consentToShare: true, ...extra });

  const team = (b: ClientBrief, code: string, members: User[], status: WorkItem['status'], milestoneStates: MilestoneState[], criteriaMet: boolean[], extra: Record<string, unknown> = {}) =>
    insert<WorkItem>('WorkItem', {
      briefId: b.id, teamCode: code, status, memberIds: members.map(m => m.id), scopeVersion: 1,
      criteria: b.acceptanceCriteria.map((label, i) => ({ id: `c${i + 1}`, label, met: criteriaMet[i] ?? false })),
      milestones: b.milestoneTemplate.map((t, i) => {
        const state = milestoneStates[i] ?? 'pending';
        return { _id: randomUUID(), position: i, title: t.title, dueDate: t.dueDate, state, evidenceUrl: state === 'completed' ? `https://github.com/udyam-demo/${code.toLowerCase()}/milestone-${i + 1}` : null, completedAt: state === 'completed' ? ago(10 - i) : null };
      }),
      ...extra,
    });

  const w1 = await team(handloom, 'MHC-01-T1', [aarav, meghana], 'in_progress', ['completed', 'in_progress'], [false, false, false, false], { createdAt: ago(9) });
  await app(handloom, aarav, 'accepted', 'I built a stock tracker for my family shop and want to adapt it for a cooperative with offline-friendly forms.', { workItemId: w1.id, decidedAt: ago(9), decidedById: reviewer.id });
  await app(handloom, meghana, 'accepted', 'I can run the weaver interviews in Telugu and turn them into a clickable prototype in Figma.', { workItemId: w1.id, decidedAt: ago(9), decidedById: reviewer.id });
  for (const c of [
    { author: meghana, kind: 'update', body: 'Finished interviews with 4 weavers. Main pain: yarn shortages discovered too late. Workflow map uploaded.', createdAt: ago(6) },
    { author: aarav, kind: 'question', body: 'Should stock be tracked per colour or per yarn type? Asking Ravi on Friday.', createdAt: ago(3) },
    { author: reviewer, kind: 'update', body: 'Good discovery work. Keep the prototype to the 3 most common tasks first.', createdAt: ago(2) },
  ]) await insert('CheckIn', { workItemId: w1.id, authorId: c.author.id, kind: c.kind, body: c.body, createdAt: c.createdAt });

  const w2 = await team(nss, 'KLU-NSS-02-T1', [sai], 'accepted', ['completed', 'completed', 'completed'], [true, true, true], { deliverableUrl: 'https://github.com/udyam-demo/nss-blood-camp', submittedAt: ago(14), acceptedAt: ago(11), createdAt: ago(38) });
  await app(nss, sai, 'accepted', 'Accessibility is what I care about most; I audit sites with NVDA and axe regularly and would love a real use case.', { workItemId: w2.id, decidedAt: ago(38), decidedById: reviewer2.id });
  await insert('Review', { workItemId: w2.id, reviewerId: reviewer2.id, reviewerRole: 'reviewer', decision: 'accepted', rating: 5, reviewedAt: ago(11), feedback: 'Excellent keyboard flow and clear error messages. The slot lock prevents double booking as agreed. Volunteers used it for the camp with no paper backup needed.', criteriaAssessment: nss.acceptanceCriteria.map((label, i) => ({ id: `c${i + 1}`, label, met: true })) });
  await insert('PortfolioItem', { workItemId: w2.id, ownerId: sai.id, title: 'Accessible blood-donation slot booking', slug: 'accessible-blood-donation-booking-a1b2c3', summary: 'Rebuilt the NSS donor registration as an accessible booking flow. Keyboard-only and screen-reader friendly, with slot locking that removed double bookings for the camp.', contribution: 'Sole developer: research with volunteers, build, accessibility audit and handover.', sanitizedUrl: 'https://github.com/udyam-demo/nss-blood-camp', skills: ['Accessibility', 'React', 'HTML/CSS'], publicStatus: 'public', consentVersion: CONSENT_VERSION, consentAt: ago(10), publishedAt: ago(10) });

  const w3 = await team(alumni, 'KLU-AL-04-T1', [divya], 'in_review', ['completed', 'completed'], [true, true, true], { deliverableUrl: 'https://github.com/udyam-demo/alumni-dedupe', submittedAt: ago(1), createdAt: ago(25) });
  await app(alumni, divya, 'accepted', 'I have used fuzzy matching (rapidfuzz) on messy records in my coursework and can document it clearly for staff.', { workItemId: w3.id, decidedAt: ago(25), decidedById: reviewer.id });

  await app(placement, divya, 'pending', 'Power BI is my strongest tool and I already cleaned placement-like data for a class project. I will keep everything anonymised.', { createdAt: ago(2) });
  await app(placement, meghana, 'pending', 'I can help with data cleaning and make the charts readable for non-technical staff in the placement cell.', { createdAt: ago(1) });

  const opp = (o: Record<string, unknown>) => insert<{ id: string }>('Opportunity', { status: 'published', verifiedById: reviewer.id, verifiedAt: ago(5), createdById: client.id, ...o });
  const o1 = await opp({ title: 'Frontend Developer Intern (6 months)', organization: 'Vijayawada fintech startup (synthetic)', type: 'internship', details: 'Hybrid internship building React dashboards. Suits students with a reviewed web portfolio item.', officialUrl: 'https://example.org/careers/frontend-intern', location: 'Vijayawada · Hybrid', skills: ['React', 'TypeScript'], closesOn: addDays(21), reviewDue: addDays(25), verificationNote: 'Checked the official careers page and confirmed with HR by email.' });
  await opp({ title: 'Government skilling programme — data analytics track', organization: 'State skill development scheme (synthetic)', type: 'training', details: 'Free 8-week evening training with certificate. Good next step after a data brief.', officialUrl: 'https://example.org/skilling/data', location: 'Online', skills: ['Python', 'Data analysis'], closesOn: addDays(30), reviewDue: addDays(40), verificationNote: 'Verified on the official scheme portal.' });
  await opp({ title: 'Campus ambassador — design community', organization: 'Design meetup group (synthetic)', type: 'event', details: 'Help run monthly design critiques on campus. Unpaid community role with mentoring.', officialUrl: 'https://example.org/design-meetup', location: 'KL University', skills: ['Figma'], reviewDue: addDays(-3), verifiedAt: ago(60), verificationNote: 'Confirmed with organiser at last meetup.' });
  await insert('Opportunity', { title: 'Junior data analyst — referral via alumni', organization: 'Hyderabad analytics firm (synthetic)', type: 'referral', details: 'An alumna offers referrals for two candidates with a reviewed data portfolio item.', officialUrl: 'https://example.org/referral/analyst', status: 'draft', reviewDue: addDays(0), createdById: client.id, skills: ['SQL', 'Python'] });
  await insert('OpportunityInterest', { opportunityId: o1.id, userId: sai.id, status: 'saved', consentToTrack: true });

  await insert('AuditLog', { actorId: admin.id, actorRole: 'admin', action: 'system.seeded', entity: 'system', entityId: null, meta: { note: 'Synthetic demo dataset' } });
  await connection.close();

  console.log(`\n✅ Seeded synthetic demo data into MongoDB database "${dbName}".\n\nSign in with any of these emails (the OTP is printed in the API console when SMTP is not configured):\n  admin     ${admin.email}\n  client    client@udyam.test   · client2@udyam.test\n  reviewer  reviewer@udyam.test · reviewer2@udyam.test\n  student   student@udyam.test  · student2@ · student3@ · student4@udyam.test\n  pending   pending@udyam.test (reviewer awaiting approval)\n`);
}

seed().catch(error => { console.error(error); process.exit(1); });
