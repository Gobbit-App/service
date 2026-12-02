import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { makeDeck } from '../../test/fixtures';
import { newSurveyPayload, sampleSurvey, type SurveyDraftPayload } from '../survey-draft';
import { SurveyFields } from './SurveyFields';

function setup(payload: SurveyDraftPayload = sampleSurvey(), surveysPublic = false) {
  const onChange = vi.fn();
  render(
    <SurveyFields
      payload={payload as never}
      onChange={onChange}
      errors={{}}
      deck={{ ...makeDeck(), surveysPublic }}
      disabled={false}
    />,
  );
  return onChange;
}

describe('SurveyFields', () => {
  it('adds an answer', () => {
    const onChange = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Add answer' }));
    expect(onChange.mock.calls[0]![0].answers).toEqual(['Yes', 'No', '']);
  });

  it('removes an answer, disabled at the minimum', () => {
    const onChange = setup({ ...sampleSurvey(), answers: ['a', 'b', 'c'] });
    fireEvent.click(screen.getByRole('button', { name: 'Remove answer 2' }));
    expect(onChange.mock.calls[0]![0].answers).toEqual(['a', 'c']);
  });

  it('disables remove at the min and add at the max', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Remove answer 1' })).toBeDisabled();
  });

  it('disables add at the max', async () => {
    const { SURVEY_ANSWERS_MAX } = await import('@gobbit/shared/survey-constants');
    setup({
      ...sampleSurvey(),
      answers: Array.from({ length: SURVEY_ANSWERS_MAX }, (_, i) => String(i)),
    });
    expect(screen.getByRole('button', { name: 'Add answer' })).toBeDisabled();
  });

  it('edits an answer in place', () => {
    const onChange = setup();
    fireEvent.change(screen.getByLabelText('Answer 1'), { target: { value: 'Maybe' } });
    expect(onChange.mock.calls[0]![0].answers).toEqual(['Maybe', 'No']);
  });

  it('noDeadline disables the deadline and hides the Results radios', () => {
    setup({ ...newSurveyPayload(), answers: ['a', 'b'], noDeadline: true });
    expect(screen.getByLabelText('Deadline')).toBeDisabled();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('shows the Results radios with a deadline', () => {
    setup();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
  });

  it('is anonymous by default', () => {
    setup(newSurveyPayload());
    expect(screen.getByLabelText('Anonymous answers')).toBeChecked();
  });

  it('shows Show to visitors only when the deck allows it', () => {
    setup(sampleSurvey(), false);
    expect(screen.queryByLabelText('Show to visitors')).toBeNull();
  });

  it('shows Show to visitors on a surveysPublic deck', () => {
    setup(sampleSurvey(), true);
    expect(screen.getByLabelText('Show to visitors')).toBeInTheDocument();
  });
});
