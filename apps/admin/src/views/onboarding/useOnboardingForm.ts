import { useCallback, useEffect, useRef, useState } from 'react';
import { emptyAnswers, type OnboardingAnswers } from '@fms/shared/onboarding';
import { RepositoryError, repositories } from '@/data/repositories';

const repo = repositories.onboarding;
const KEY = 'fms-onboarding';
const SAVE_AFTER = 1500, RETRY_AFTER = 15_000;
interface Copy { code?: string; answers: OnboardingAnswers; dirty: boolean }

const readCopy = (): Copy | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Copy | null; } catch { return null; } };
/** Files belong to one form; answers that move to a new form can't take them along. */
const withoutFiles = (a: OnboardingAnswers): OnboardingAnswers => ({ ...a, v: Object.fromEntries(Object.entries(a.v).filter(([, v]) => !(Array.isArray(v) && typeof v[0] === 'object'))) });

/**
 * The client's answers: kept in this browser on every change, and on the server shortly after once the business has a name.
 * shortcut: two people filling the same form at once overwrite each other, merge per answer when clients start doing that.
 */
export function useOnboardingForm() {
  const [phase, setPhase] = useState<'loading' | 'ready' | 'closed' | 'failed'>('loading');
  const [answers, setAnswers] = useState(emptyAnswers);
  const [sent, setSent] = useState(false);
  const [saving, setSaving] = useState<'local' | 'saving' | 'saved' | 'error'>('local');
  const [problem, setProblem] = useState('');
  const copy = useRef<Copy>({ answers: emptyAnswers(), dirty: false });
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const keep = useCallback((next: Partial<Copy>) => {
    copy.current = { ...copy.current, ...next };
    if (next.answers) setAnswers(next.answers);
    try { localStorage.setItem(KEY, JSON.stringify(copy.current)); } catch { /* private window: the server copy still works */ }
  }, []);

  /** One save at a time, so a slow one can't start a second form or put older answers back. */
  const save = useCallback((send = false): Promise<void> => {
    clearTimeout(timer.current);
    const run = async (again: boolean): Promise<void> => {
      const { code, answers: a, dirty } = copy.current;
      if (!String(a.v['biz.name'] ?? '').trim() || (code && !dirty && !send)) return;
      keep({ dirty: false }); setSaving('saving');
      try {
        const r = await repo.save({ code, answers: a, send });
        keep({ code: r.code }); setSent(r.sent); setSaving(copy.current.dirty ? 'saving' : 'saved'); setProblem('');
      } catch (e) {
        keep({ dirty: true });
        const reason = e instanceof RepositoryError ? e.code : undefined;
        if (reason === 'CLOSED') { setPhase('closed'); return; }
        if (reason === 'NOT_FOUND' && again) { keep({ code: undefined, answers: withoutFiles(copy.current.answers) }); return run(false); }
        setSaving('error'); setProblem((e as Error).message);
        if (reason !== 'INVALID') timer.current = setTimeout(() => void save().catch(() => {}), RETRY_AFTER);
        throw e;
      }
    };
    const done = chain.current.then(() => run(true));
    chain.current = done.catch(() => {});
    return done;
  }, [keep]);

  const change = useCallback((fn: (a: OnboardingAnswers) => OnboardingAnswers) => {
    keep({ answers: fn(copy.current.answers), dirty: true });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save().catch(() => {}), SAVE_AFTER);
  }, [keep, save]);

  const open = useCallback(async () => {
    setPhase('loading');
    const local = readCopy(), linked = /^#([0-9a-f]{32})$/.exec(window.location.hash)?.[1];
    // The code lets anyone in, so it does not stay in the address bar.
    if (linked) window.history.replaceState(null, '', window.location.pathname);
    const mine = local && (!linked || linked === local.code) ? local : null;
    const code = linked ?? local?.code;
    if (mine) keep(mine);
    if (!code) { setPhase('ready'); return; }
    if (!mine) copy.current = { code, answers: emptyAnswers(), dirty: false };
    try {
      const r = await repo.open(code);
      if (r.result === 'closed') { keep({}); setPhase('closed'); return; }
      if (r.result === 'unknown') { keep({ code: undefined, answers: withoutFiles(copy.current.answers), dirty: true }); }
      else {
        setSent(r.sent);
        if (copy.current.dirty) void save().catch(() => {}); else { keep({ code, answers: r.answers }); setSaving('saved'); }
      }
      setPhase('ready');
    } catch (e) {
      // Without the server, somebody who already typed here can go on; the next change saves again.
      setProblem((e as Error).message);
      if (mine) setSaving('error'); else keep({ code });
      setPhase(mine ? 'ready' : 'failed');
    }
  }, [keep, save]);

  const opened = useRef(false);
  useEffect(() => { if (!opened.current) { opened.current = true; void open(); } }, [open]);

  const startNew = () => {
    clearTimeout(timer.current);
    copy.current = { answers: emptyAnswers(), dirty: false };
    keep(copy.current); setSent(false); setSaving('local'); setProblem(''); setPhase('ready');
  };
  const upload = async (file: File) => {
    if (!copy.current.code) await save();
    if (!copy.current.code) throw new Error('Type your business name in step 1 first, then add files.');
    return repo.upload(copy.current.code, file);
  };
  return { phase, answers, sent, saving, problem, change, save, upload, startNew, retry: open, started: !!copy.current.code };
}
