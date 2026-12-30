import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyAnswers, linesOf, ONBOARDING } from '@fms/shared/onboarding';
import { RepositoryError, repositories } from '@/data/repositories';
import { Confirmer } from '@/components/ui/feedback';
import { OnboardingForm } from './OnboardingForm';

const CODE = 'c'.repeat(32);
const repo = repositories.onboarding;
const show = () => render(<><OnboardingForm /><Confirmer /></>);
const stored = () => JSON.parse(localStorage.getItem('fms-onboarding')!);
beforeEach(() => { vi.restoreAllMocks(); localStorage.clear(); window.scrollTo = vi.fn(); window.history.replaceState(null, '', '/client-onboarding'); });

describe('OnboardingForm', () => {
  it('saves on the server once the business has a name, and into the same form after that', async () => {
    const save = vi.spyOn(repo, 'save').mockResolvedValue({ code: CODE, sent: false });
    show();
    fireEvent.change(await screen.findByLabelText('City'), { target: { value: 'Pune' } });
    await act(() => new Promise((r) => setTimeout(r, 1700)));
    expect(save).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Business name, as customers know it'), { target: { value: 'Asha Homes' } });
    expect(await screen.findByText('Saved', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(save.mock.calls[0]![0]).toMatchObject({ code: undefined, answers: { v: { 'biz.city': 'Pune', 'biz.name': 'Asha Homes' } } });
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Thane' } });
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2), { timeout: 3000 });
    expect(save.mock.calls[1]![0].code).toBe(CODE);
  });

  it('checks an answer after leaving it, and "I don’t have this yet" can be taken back', async () => {
    show();
    const mobile = await screen.findByLabelText('Owner’s mobile');
    fireEvent.change(mobile, { target: { value: '12' } });
    expect(screen.queryByText('Enter a 10-digit mobile number.')).toBeNull();
    fireEvent.blur(mobile);
    expect(mobile).toHaveAccessibleDescription('Enter a 10-digit mobile number.');
    fireEvent.click(screen.getByRole('button', { name: 'I don’t have this yet: Registered company name' }));
    expect(stored().answers.later).toEqual({ 'biz.legal': true });
    fireEvent.click(screen.getByRole('button', { name: 'Fill in now: Registered company name' }));
    expect(stored().answers.later).toEqual({});
  });

  it('adds a project with the questions of its kind, and undoes a removal', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: /^3\. Your projects/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add a project' }));
    const name = screen.getByLabelText('Name, exactly as you advertise it');
    fireEvent.change(name, { target: { value: 'Sample Heights' } });
    expect(screen.getByRole('button', { name: 'Add a flat type' })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Resale property'));
    expect(screen.queryByRole('button', { name: 'Add a flat type' })).toBeNull();
    expect(screen.getByLabelText('Price')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Sample Heights' }));
    expect(stored().answers.v).toEqual({});
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByLabelText('Name, exactly as you advertise it')).toHaveValue('Sample Heights');
  });

  it('is not sent while needed answers are empty, and says where they are', async () => {
    const save = vi.spyOn(repo, 'save');
    show();
    fireEvent.click(await screen.findByRole('button', { name: /^9\. Approval/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Send my details' }));
    const box = await screen.findByRole('dialog');
    fireEvent.click(within(box).getByRole('button', { name: /^2\. Your team: 1 left/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your team' })).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it('opens the form behind a personal link, takes the code out of the address, and sends it', async () => {
    const answers = emptyAnswers();
    answers.v['biz.name'] = 'Asha Homes';
    for (const s of ONBOARDING) for (const l of linesOf(answers, s)) if (l.state === 'missing') { if (l.field.noLater) answers.v[l.key] = l.field.type === 'date' ? '2027-01-04' : 'Asha'; else answers.later[l.key] = true; }
    vi.spyOn(repo, 'open').mockResolvedValue({ result: 'ok', sent: false, answers });
    const save = vi.spyOn(repo, 'save').mockResolvedValue({ code: CODE, sent: true });
    window.history.replaceState(null, '', `/client-onboarding#${CODE}`);
    show();
    expect(await screen.findByLabelText('Business name, as customers know it')).toHaveValue('Asha Homes');
    expect(window.location.hash).toBe('');
    fireEvent.click(screen.getByRole('button', { name: /^9\. Approval/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Send my details' }));
    expect(await screen.findByText('Thank you, your details are sent.')).toBeInTheDocument();
    expect(save).toHaveBeenCalledWith({ code: CODE, answers, send: true });
  });

  it('keeps the answers when the server is away, closes once approved, and starts a new form when the old one is gone', async () => {
    const answers = { ...emptyAnswers(), v: { 'biz.name': 'Asha Homes', 'src.old': [{ f: 'x', n: 'old.csv' }] } };
    const keep = (dirty: boolean) => localStorage.setItem('fms-onboarding', JSON.stringify({ code: CODE, answers, dirty }));
    const open = vi.spyOn(repo, 'open').mockRejectedValue(new RepositoryError('Can’t reach the server.'));
    keep(false);
    let page = show();
    expect(await screen.findByLabelText('Business name, as customers know it')).toHaveValue('Asha Homes');
    expect(screen.getByRole('alert')).toHaveTextContent('They are kept on this device.');
    page.unmount();

    open.mockResolvedValue({ result: 'closed' });
    page = show();
    expect(await screen.findByRole('heading', { name: 'Your details are approved' })).toBeInTheDocument();
    page.unmount();

    keep(true); open.mockResolvedValue({ result: 'unknown' });
    show();
    await screen.findByLabelText('City');
    expect(stored()).toMatchObject({ answers: { v: { 'biz.name': 'Asha Homes' } } });
    expect(stored().code).toBeUndefined();
    expect(stored().answers.v['src.old']).toBeUndefined();
  });
});
