/** Demo feature switches, client requests and client branding, kept in memory. The clients and their wishes are fictional. */
import {
  brandSchema, FEATURE_KEYS, featureRuleSchema, FEATURES, linkName, REQUEST_PAY_DAYS, REQUEST_WORK_DAYS, requestReplySchema, requestSchema, ROLLOUT, stageOf,
  type AmuwaRequest, type BrandInput, type FeatureRule, type RequestStage,
} from '@fms/shared/control';
import type { Alert } from '@fms/shared/alerts';
import type { TeamAccess } from '@fms/shared/billing';
import type { TaskStatus, WorkTask } from '@fms/shared/work';
import type { AuditEvent, BusinessDetail, ID } from '../types';
import type { BillingRepository, BrandRepository, FeatureRepository, RequestRepository } from '../repositories';
import { formatINR, todayIST } from '@/lib/format';

interface Tools {
  businesses: BusinessDetail[];
  delay: <T>(value: T) => Promise<T>;
  fail: (message: string, field?: string) => Promise<never>;
  log: (action: string, target: string, severity?: AuditEvent['severity']) => void;
}
const invalid = (fail: Tools['fail'], e: { issues: { message: string; path: PropertyKey[] }[] }) => fail(e.issues[0].message, String(e.issues[0].path[0] ?? ''));

export function createMockFeatures({ businesses, delay, fail, log }: Tools): FeatureRepository {
  const rules: FeatureRule[] = FEATURE_KEYS.map((feature) => ({ feature, rollout: 'everyone', clientIds: [] }));
  const inWords = (r: FeatureRule) => (r.rollout === 'chosen' ? businesses.filter((b) => r.clientIds.includes(b.id)).map((b) => b.name).join(', ') : ROLLOUT[r.rollout].label);
  return {
    list: () => delay(rules),
    set: (feature, raw) => {
      const parsed = featureRuleSchema.safeParse(raw), rule = rules.find((r) => r.feature === feature);
      if (!parsed.success) return invalid(fail, parsed.error);
      if (!rule) return fail('Feature not found');
      const before = inWords(rule);
      Object.assign(rule, { rollout: parsed.data.rollout, clientIds: parsed.data.rollout === 'chosen' ? parsed.data.clientIds.filter((id) => businesses.some((b) => b.id === id)) : [] });
      log(`Switched ${FEATURES[feature].label} from “${before}” to “${inWords(rule)}”`, FEATURES[feature].label, 'warning');
      return delay(undefined);
    },
  };
}

/** `times`: when it was asked, answered by Amuwa, and its price answered by the client. */
type Kept = Omit<AmuwaRequest, 'stage'> & { decided: Exclude<RequestStage, 'working' | 'done'>; times: { asked: string; replied?: string; decided?: string } };
export function createMockRequests({ businesses, delay, fail, log, canTake, addTask, taskStatus, addCharge, assigneeOf }: Tools & {
  assigneeOf: (taskId: ID) => ID | null | undefined;
  canTake: (memberId: ID, businessId: ID) => boolean; addTask: (t: Omit<WorkTask, 'id' | 'notes'>) => ID; taskStatus: (id: ID) => TaskStatus | undefined; addCharge: BillingRepository['addCharge'];
}): { repository: RequestRepository; alerts: (access: TeamAccess | null, member: ID | undefined, own: ID | null | undefined) => Alert[] } {
  const ago = (n: number) => todayIST(new Date(Date.now() - n * 864e5)), hoursAgo = (n: number) => new Date(Date.now() - n * 36e5).toISOString(), now = () => new Date().toISOString();
  const kept: Kept[] = ([
    ['b1', 'feature', 'Show the parking slot on the booking form', 'Buyers ask for it when they book. One field is enough.', 1, 'new', null, ''],
    ['b1', 'addon', 'A second website in Marathi', 'The same two project pages, in Marathi.', 4, 'price', 12_000, 'We can have it ready within a week of your yes.'],
    ['b2', 'problem', 'Two leads show the wrong project', 'Both came from 99acres this morning.', 0, 'new', null, ''],
  ] as const).map(([businessId, kind, title, details, on, decided, price, reply], i) => ({ id: `cr${i + 1}`, businessId, kind, title, details, on: ago(on), decided, price, reply, taskId: null, assigneeId: price ? 'tm2' : null,
    times: { asked: hoursAgo(on * 24 + 2), replied: price ? hoursAgo(on * 24 - 20) : undefined } }));
  let seq = kept.length;
  const nameOf = (id: ID) => businesses.find((b) => b.id === id)?.name ?? '';
  const show = ({ decided, id, businessId, kind, title, details, on, price, reply, ...r }: Kept): AmuwaRequest => ({ id, businessId, kind, title, details, on, price, reply, taskId: r.taskId, assigneeId: r.assigneeId, stage: stageOf(decided, r.taskId ? taskStatus(r.taskId) : undefined) });
  const newest = (list: Kept[]) => list.map(show).reverse().sort((a, b) => b.on.localeCompare(a.on));
  const start = (r: Kept) => {
    const assigneeId = r.assigneeId && canTake(r.assigneeId, r.businessId) ? r.assigneeId : null;
    r.taskId = addTask({ title: r.title, details: r.details, businessId: r.businessId, assigneeId, status: 'todo', priority: r.kind === 'problem' ? 'high' : 'normal', due: r.price ? todayIST(new Date(Date.now() + REQUEST_WORK_DAYS * 864e5)) : null, requestId: r.id });
  };
  const alerts = (access: TeamAccess | null, member: ID | undefined, own: ID | null | undefined): Alert[] => kept.flatMap((r) => {
    const fact = (key: string, at: string | undefined, what: Alert['what'], when: boolean): Alert[] => (when && at ? [{ id: `${r.id}:${key}`, at, what, client: nameOf(r.businessId), title: r.title, price: r.price, pot: null, quantity: null }] : []);
    const full = access === 'full', mine = !!own && r.businessId === own;
    return [...fact('asked', r.times.asked, 'asked', full), ...fact('decided', r.times.decided, r.decided === 'refused' ? 'no' : 'yes', full),
      ...fact('task', r.times.decided, 'task', access === 'projects' && !!member && !!r.taskId && assigneeOf(r.taskId) === member),
      ...fact('replied', r.times.replied, r.price !== null ? (r.decided === 'price' && !r.taskId ? 'price_waiting' : 'price') : r.decided === 'declined' ? 'declined' : 'accepted', mine)];
  });
  return { alerts, repository: {
    all: () => delay(newest(kept)),
    reply: (id, raw) => {
      const parsed = requestReplySchema.safeParse(raw), r = kept.find((x) => x.id === id);
      if (!parsed.success) return invalid(fail, parsed.error);
      if (!r || r.decided !== 'new' || r.taskId) return fail('This request is already answered');
      const i = parsed.data;
      if (i.answer !== 'decline' && i.assigneeId && !canTake(i.assigneeId, r.businessId)) return fail('This person has no access to this client’s tasks. Change it on the Amuwa team page', 'assigneeId');
      Object.assign(r, { reply: i.reply, price: i.answer === 'price' ? i.price : null, assigneeId: i.answer === 'decline' ? null : i.assigneeId });
      r.times.replied = now();
      if (i.answer === 'accept') start(r); else r.decided = i.answer === 'price' ? 'price' : 'declined';
      log(i.answer === 'accept' ? `Accepted a request: ${r.title}` : i.answer === 'price' ? `Asked ${formatINR(i.price!, { compact: false })} for a request: ${r.title}` : `Declined a request: ${r.title}`, nameOf(r.businessId));
      return delay(undefined);
    },
    // The client's side: only its own, without the task or who does it.
    mine: (businessId) => delay(newest(kept.filter((r) => r.businessId === businessId)).map(({ id, kind, title, details, on, stage, price, reply }) => ({ id, businessId, kind, title, details, on, stage, price, reply }))),
    ask: (businessId, raw) => {
      const parsed = requestSchema.safeParse(raw);
      if (!parsed.success) return invalid(fail, parsed.error);
      if (!nameOf(businessId)) return fail('Business not found');
      kept.push({ ...parsed.data, id: `cr${++seq}`, businessId, on: todayIST(), decided: 'new', price: null, reply: '', taskId: null, assigneeId: null, times: { asked: now() } });
      log(`Client sent a request: ${parsed.data.title}`, nameOf(businessId));
      return delay(undefined);
    },
    decide: async (businessId, id, yes) => {
      const r = kept.find((x) => x.id === id && x.businessId === businessId);
      if (r?.decided !== 'price' || r.taskId) return fail('This request has no price to answer');
      if (yes) {
        start(r); // before the bill: a second press finds the task and stops
        await addCharge(businessId, { kind: 'other', amount: r.price!, due: todayIST(new Date(Date.now() + REQUEST_PAY_DAYS * 864e5)), credits: 0, note: r.title });
      } else r.decided = 'refused';
      r.times.decided = now();
      log(yes ? `Client said yes to ${formatINR(r.price!, { compact: false })}: ${r.title}` : `Client said no to the price: ${r.title}`, nameOf(businessId));
      return delay(undefined);
    },
  } };
}

export function createMockBrands({ businesses, delay, fail, log }: Tools): BrandRepository {
  const looks: Record<ID, BrandInput> = { b2: { colour: '#8a3b12', logo: null } };
  // shortcut: the link comes from the name, so two names that differ only in signs share one; the database step needs a unique column.
  const brandOf = (b: BusinessDetail) => ({ name: b.name, ...(looks[b.id] ?? { colour: null, logo: null }), link: linkName(b.name) || b.id });
  return {
    get: (id) => { const b = businesses.find((x) => x.id === id); return delay(b ? brandOf(b) : null); },
    byLink: (link) => delay(businesses.map(brandOf).find((b) => b.link === link) ?? null),
    save: (id, raw) => {
      const parsed = brandSchema.safeParse(raw), b = businesses.find((x) => x.id === id);
      if (!parsed.success) return invalid(fail, parsed.error);
      if (!b) return fail('Business not found');
      looks[id] = parsed.data; log('Changed the client’s look', b.name);
      return delay(undefined);
    },
  };
}
