import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/api-error';
import { renderWithClient } from '../test/render';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests } = await import('../test/api-mock');
const { UsernameStep } = await import('./UsernameStep');

const SAVE = 'PATCH /me/profile';
const taken = new ApiError(422, {
  status: 422,
  errors: [{ path: 'username', message: 'unavailable' }],
});

async function save(name: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Username'), name);
  await user.click(await screen.findByRole('button', { name: 'Save' }));
  return user;
}

beforeEach(() => {
  respond.mockReset();
  respond.mockResolvedValue({ available: true });
  requests.mockClear();
});

describe('UsernameStep (065, D655)', () => {
  it('saves only the username, then moves on', async () => {
    const onDone = vi.fn();
    renderWithClient(<UsernameStep onDone={onDone} />);
    await save('noa');
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(requests).toHaveBeenCalledWith(SAVE, { body: { username: 'noa' } });
  });

  it('can be skipped without saving', async () => {
    const onDone = vi.fn();
    renderWithClient(<UsernameStep onDone={onDone} />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Skip' }));
    expect(onDone).toHaveBeenCalled();
    expect(requests).not.toHaveBeenCalled();
  });

  it('says a taken name is unavailable and stays skippable', async () => {
    respond.mockRejectedValue(taken);
    const onDone = vi.fn();
    renderWithClient(<UsernameStep onDone={onDone} />);
    const user = await save('noa');
    expect(await screen.findByText("That name isn't available")).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(onDone).toHaveBeenCalled();
  });

  it('says so when the save fails for another reason', async () => {
    respond.mockRejectedValue(new TypeError('offline'));
    const onDone = vi.fn();
    renderWithClient(<UsernameStep onDone={onDone} />);
    await save('noa');
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save");
    expect(onDone).not.toHaveBeenCalled();
  });
});
