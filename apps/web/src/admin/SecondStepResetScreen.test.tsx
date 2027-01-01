import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithClient } from '../test/render';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { ApiError } = await import('../api/api-error');
const { respond, requests } = await import('../test/api-mock');
const { SecondStepResetScreen } = await import('./SecondStepResetScreen');

const POST = 'POST /admin/second-step-reset';
const sent = () => requests.mock.calls.filter(([r]) => r === POST);
const field = () => screen.getByLabelText('Email address');

/** Types the address, submits, and returns the confirm sheet. */
async function ask() {
  fireEvent.change(field(), { target: { value: ' sam@example.com ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Reset second step' }));
  return within(await screen.findByRole('dialog', { hidden: true }));
}
const confirm = (sheet: Awaited<ReturnType<typeof ask>>) =>
  fireEvent.click(sheet.getByRole('button', { name: 'Reset', hidden: true }));

const refusal = (status: number, problem: object) => new ApiError(status, { status, ...problem });

describe('SecondStepResetScreen (072)', () => {
  beforeEach(() => {
    respond.mockReset();
    requests.mockClear();
    respond.mockResolvedValue(undefined);
  });

  it('names the address and the reminder in the sheet, and Keep sends nothing', async () => {
    renderWithClient(<SecondStepResetScreen />);
    const sheet = await ask();
    expect(sheet.getByText('sam@example.com')).toBeInTheDocument();
    expect(sheet.getByText(/Check who is asking/)).toBeInTheDocument();
    fireEvent.click(sheet.getByRole('button', { name: 'Keep', hidden: true }));
    expect(screen.queryByRole('dialog', { hidden: true })).not.toBeInTheDocument();
    expect(sent()).toHaveLength(0);
  });

  it('resets after the sheet confirms, says so and clears the field', async () => {
    renderWithClient(<SecondStepResetScreen />);
    confirm(await ask());
    expect(await screen.findByRole('status')).toHaveTextContent(
      'The second step of sam@example.com was reset.',
    );
    expect(sent()[0]?.[1]).toEqual({ body: { email: 'sam@example.com' } });
    expect(field()).toHaveValue('');
  });

  it('says there is nothing to reset and keeps the address', async () => {
    respond.mockRejectedValue(refusal(404, { type: '/problems/nothing-to-reset' }));
    renderWithClient(<SecondStepResetScreen />);
    confirm(await ask());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No second step to reset for that address.',
    );
    // An email input strips the spaces itself.
    expect(field()).toHaveValue('sam@example.com');
  });

  it('words a failed request as a failed reset and keeps the address', async () => {
    respond.mockRejectedValue(new TypeError('Failed to fetch'));
    renderWithClient(<SecondStepResetScreen />);
    confirm(await ask());
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reset the second step.");
    expect(field()).toHaveValue('sam@example.com');
  });

  it('leads to the setup when the administrator has no second step', async () => {
    respond.mockRejectedValue(
      refusal(403, { type: '/problems/second-step-required', reason: 'not_set_up' }),
    );
    renderWithClient(<SecondStepResetScreen />);
    confirm(await ask());
    expect(await screen.findByRole('link', { name: 'Set up' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Email address')).not.toBeInTheDocument();
  });
});
