import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/api-error';
import { makeItem } from '../test/fixtures';
import { renderWithClient, testQueryClient } from '../test/render';
import { queryKeys } from '../api/query-keys';

vi.mock('../api/client', () => ({ api: { GET: vi.fn(), POST: vi.fn() }, unwrap: vi.fn() }));
const { api, unwrap } = await import('../api/client');
const { SurveyCard } = await import('./SurveyCard');
const { surveyResponseErrorMessage } = await import('./use-survey-response');
const { OFFLINE_REASON } = await import('../cards/CardActionBar');

const base = {
  answers: ['Red', 'Blue'],
  multi: false,
  allowOther: true,
  deadline: null,
  anonymous: false,
};
const withState = (survey: Record<string, unknown>) =>
  makeItem({ id: 's1', type: 'survey', payload: base, survey } as never);
const open = { open: true, resultsVisible: false };

function show(survey: Record<string, unknown>, payload = base, preview = false, list = false) {
  renderWithClient(
    <SurveyCard
      item={withState(survey)}
      payload={payload}
      deckSlug="family"
      preview={preview}
      list={list}
    />,
  );
}

afterEach(() => vi.restoreAllMocks());

describe('SurveyCard answer states (056 FR-014, FR-015)', () => {
  it('uses radios for a single-answer survey and checkboxes for multi', () => {
    show(open);
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('in a list card shows a Take survey link instead of the form', () => {
    show(open, base, false, true);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send answer' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Take survey' })).toHaveAttribute('href', '/i/s1');
  });

  it('uses checkboxes when multi', () => {
    show(open, { ...base, multi: true });
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
  });

  it('reveals the Other input only once Other is picked', () => {
    show(open);
    expect(screen.queryByLabelText('Other answer')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Other' }));
    expect(screen.getByLabelText('Other answer')).toBeInTheDocument();
  });

  it('shows "You answered" and no form when mine is set', () => {
    show({ ...open, mine: { choices: [1], other: 'Green' } });
    expect(screen.getByText(/You answered:/)).toHaveTextContent('You answered: Blue, Green');
    expect(screen.queryByRole('button', { name: 'Send answer' })).not.toBeInTheDocument();
  });

  it('shows no form when closed', () => {
    show({ open: false, resultsVisible: false });
    expect(screen.getByText('Closed')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('disables Send offline with the reason and keeps the picks', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    show(open);
    fireEvent.click(screen.getByRole('radio', { name: 'Red' }));
    const send = screen.getByRole('button', { name: 'Send answer' });
    expect(send).toHaveAttribute('aria-disabled', 'true');
    expect(send.getAttribute('data-tip')).toContain(OFFLINE_REASON);
    expect(screen.getByRole('radio', { name: 'Red' })).toBeChecked();
  });

  it('is inert in the preview', () => {
    show(open, base, true);
    expect(screen.getByRole('radio', { name: 'Red' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Send answer' })).toBeDisabled();
  });

  it('maps problem types to copy', () => {
    const err = (type: string) => new ApiError(409, { type });
    expect(surveyResponseErrorMessage(err('/problems/survey-closed'), 'en')).toBe(
      'This survey has closed.',
    );
    expect(surveyResponseErrorMessage(err('/problems/survey-already-answered'), 'en')).toBe(
      'You already answered this survey.',
    );
    expect(surveyResponseErrorMessage(new Error('x'), 'en')).toContain('Check your connection');
  });
});

describe('SurveyCard results (056 US3)', () => {
  const anon = { ...base, anonymous: true };
  const shown = (extra: Record<string, unknown> = {}) => ({
    open: false,
    resultsVisible: true,
    total: 4,
    results: { counts: [3, 1], other: 1 },
    ...extra,
  });

  it('shows each row with count, percentage and an aria-hidden bar', () => {
    show(shown(), anon);
    const rows = screen.getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Red');
    expect(rows[0]).toHaveTextContent('3');
    expect(rows[0]).toHaveTextContent('75%');
    expect(rows[1]).toHaveTextContent('25%');
    expect(rows[0].querySelector('.survey-bar__track')).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows the Other count', () => {
    show(shown(), anon);
    expect(screen.getByText('Other: 1')).toBeInTheDocument();
  });

  it('shows how many people answered', () => {
    show(shown(), anon);
    expect(screen.getByText('4 people answered')).toBeInTheDocument();
  });

  it('says results show when the survey closes while hidden', () => {
    show({ open: true, resultsVisible: false, total: 3 });
    expect(screen.getByText('Results show when the survey closes')).toBeInTheDocument();
    expect(screen.getByText('3 people answered')).toBeInTheDocument();
  });

  it('loads the Other detail on "See Other answers"', async () => {
    vi.mocked(unwrap).mockResolvedValue({ otherTexts: ['Green'] });
    show(shown(), anon);
    fireEvent.click(screen.getByRole('button', { name: 'See Other answers' }));
    await waitFor(() => expect(screen.getByText('Green')).toBeInTheDocument());
    expect(api.GET).toHaveBeenCalledWith('/items/{id}/survey-results', expect.anything());
  });
});

describe('SurveyCard named states (056 FR-020a, FR-020b)', () => {
  const named = { ...base, anonymous: false };
  const showNamed = (survey: Record<string, unknown>, username: string | null = 'ann') => {
    const queryClient = testQueryClient();
    queryClient.setQueryData(queryKeys.me, { profile: { username } });
    renderWithClient(<SurveyCard item={withState(survey)} payload={named} deckSlug="family" />, {
      queryClient,
    });
  };
  const notice = 'Not anonymous: your username shows with your answer';

  it('shows the bold notice before answering', () => {
    showNamed(open);
    expect(screen.getByText(notice)).toBeInTheDocument();
  });

  it('shows the notice after answering', () => {
    showNamed({ ...open, mine: { choices: [0] } });
    expect(screen.getByText(notice)).toBeInTheDocument();
  });

  it('disables the form without a username and links to the profile', () => {
    showNamed(open, null);
    expect(screen.getByText(/You need a username/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Set a username' })).toHaveAttribute(
      'href',
      '/settings/profile',
    );
    expect(screen.getByRole('radio', { name: 'Red' })).toBeDisabled();
  });

  it('lists who answered, showing null as Member', async () => {
    vi.mocked(unwrap).mockResolvedValue({
      otherTexts: [],
      profile: { username: 'ann' },
      named: { byAnswer: [['ann', null], []], other: [] },
    });
    showNamed({
      open: false,
      resultsVisible: true,
      total: 2,
      results: { counts: [2, 0], other: 0 },
    });
    fireEvent.click(screen.getByRole('button', { name: 'See who answered' }));
    await waitFor(() => expect(screen.getByText('Red: ann, Member')).toBeInTheDocument());
  });
});
