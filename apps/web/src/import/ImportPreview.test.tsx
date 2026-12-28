import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { IMPORT_ROWS_PER_PREVIEW } from '@gobbit/shared/ingest-constants';
import type { ImportCategory, ImportRow } from '@gobbit/shared/import';
import { ImportInput } from './ImportInput';
import { ImportPreview } from './ImportPreview';
import { importableRows, previewRows, type PreviewRow } from './preview-rows';

const CATEGORIES: ImportCategory[] = [{ id: 'c1', name: 'Recipes', slug: 'recipes' }];

const note = (line: number, overrides: Partial<ImportRow> = {}): ImportRow => ({
  line,
  type: 'text',
  title: `Note ${line}`,
  body: '',
  sourceUrl: null,
  categories: [],
  cover: null,
  image: null,
  asOf: null,
  error: null,
  ...overrides,
});

/** A controlled preview: edits flow back in, the last rows are readable through `latest`. */
function renderPreview(
  rows: ImportRow[],
  onImport = vi.fn(),
  ignored: { line: number; text: string }[] = [],
) {
  const latest: { rows: PreviewRow[] } = { rows: previewRows(rows) };
  function Harness() {
    const [current, setCurrent] = useState(latest.rows);
    return (
      <ImportPreview
        rows={current}
        ignored={ignored}
        categories={CATEGORIES}
        busy={false}
        onChange={(next) => {
          latest.rows = next;
          setCurrent(next);
        }}
        onImport={onImport}
        onBack={vi.fn()}
      />
    );
  }
  render(<Harness />);
  return { latest, onImport };
}

describe('ImportPreview (D189)', () => {
  it('counts the notes and imports the ticked ones; unticking lowers the count', () => {
    const { latest, onImport } = renderPreview([note(1), note(2), note(3)]);
    expect(screen.getByText('3 notes found.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Import line 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Import 2 cards' }));
    expect(onImport).toHaveBeenCalled();
    expect(importableRows(latest.rows).map((r) => r.line)).toEqual([1, 3]);
  });

  it("shows why an invalid row can't be imported and ticks it once the edit fixes it", () => {
    const { latest } = renderPreview([note(1), note(2, { title: '', error: 'No title' })]);
    expect(
      screen.getByText("2 notes found, 1 can't be imported until edited."),
    ).toBeInTheDocument();
    expect(screen.getByText('No title')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Import line 2' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Import 1 card' })).toBeEnabled();

    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[1]!);
    fireEvent.change(screen.getByLabelText('Title, line 2'), { target: { value: 'Fixed' } });
    expect(screen.queryByText('No title')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Import line 2' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Import 2 cards' })).toBeEnabled();
    expect(latest.rows[1]).toMatchObject({ title: 'Fixed', error: null, included: true });
  });

  it('names the field at fault, not the source line', () => {
    renderPreview([
      note(6, { error: 'Line 7: source: not an http(s) address' }),
      note(9, { cover: 'a.png' }),
      note(12, { type: 'media', image: 'b.png' }),
    ]);
    expect(screen.getByText('source: not an http(s) address')).toBeInTheDocument();
    expect(screen.getByText('cover: import this file from the command line')).toBeInTheDocument();
    expect(screen.getByText('image: import this file from the command line')).toBeInTheDocument();
    expect(screen.queryByText(/line \d/i)).not.toBeInTheDocument();
  });

  it('edits the source and the month of a note', () => {
    const { latest } = renderPreview([note(1)]);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Source, line 1'), {
      target: { value: 'https://a.test' },
    });
    fireEvent.change(screen.getByLabelText('As of, line 1'), { target: { value: '2024-05' } });
    expect(latest.rows[0]).toMatchObject({ sourceUrl: 'https://a.test', asOf: '2024-05' });
  });

  it('marks a category the deck has as existing and any other as new', () => {
    renderPreview([note(1, { categories: ['recipes'] }), note(2, { categories: ['Garden'] })]);
    const [existing, created] = screen.getAllByRole('listitem');
    expect(existing).toHaveTextContent('existing category');
    expect(created).toHaveTextContent('new category');
  });

  it('shows every category of a row as its own chip (049)', () => {
    renderPreview([note(1, { categories: ['Fitness', 'recipes', 'Health'] })]);
    const row = screen.getByRole('listitem');
    expect(row.querySelectorAll('.chip')).toHaveLength(3);
    expect(row).toHaveTextContent('Fitness new category');
    expect(row).toHaveTextContent('recipes existing category');
    expect(row).toHaveTextContent('Health new category');
  });

  it('refuses more than a preview holds and asks to split the file', () => {
    const rows = Array.from({ length: IMPORT_ROWS_PER_PREVIEW + 1 }, (_, i) => note(i + 1));
    renderPreview(rows);
    expect(screen.getByRole('alert')).toHaveTextContent('Split the file');
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.getByRole('button', { name: /^Import \d+ cards$/ })).toBeDisabled();
  });

  it('disables Import when nothing is ticked', () => {
    renderPreview([note(1)]);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Import line 1' }));
    expect(screen.getByRole('button', { name: 'Import 0 cards' })).toBeDisabled();
  });

  it('shows a section row with its title and body excerpt (049)', () => {
    renderPreview([note(3, { title: 'Clinic', body: 'Open 9-5 on weekdays' })]);
    expect(screen.getByText('Clinic')).toBeInTheDocument();
    expect(screen.getByText(/Open 9-5 on weekdays/)).toBeInTheDocument();
  });

  it('lists text outside any section as ignored, with its line (049)', () => {
    renderPreview([note(3)], vi.fn(), [{ line: 1, text: 'stray words' }]);
    const notice = screen.getByText(/ignored/i).closest('*:not(span)')!;
    expect(notice).toHaveTextContent(/line 1/i);
    expect(notice).toHaveTextContent('stray words');
  });

  it('shows no ignored notice when nothing was ignored (049)', () => {
    renderPreview([note(1)]);
    expect(screen.queryByText(/ignored/i)).not.toBeInTheDocument();
  });

  it('the input explains that ## starts a card and # groups (049)', () => {
    render(<ImportInput initial={null} onPreview={vi.fn()} />);
    expect(screen.getByText(/##.*starts a card/)).toHaveTextContent(/#.*groups/);
  });

  it('the input has a strict checkbox, off by default, passed to onPreview (049)', () => {
    const onPreview = vi.fn();
    render(<ImportInput initial={null} onPreview={onPreview} />);
    const box = screen.getByRole('checkbox', { name: /Strict categories/ });
    expect(box).not.toBeChecked();
    fireEvent.change(screen.getByLabelText('Paste your notes'), { target: { value: 'a' } });
    fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(onPreview).toHaveBeenCalledWith(expect.objectContaining({ strict: true }));
  });

  it('shows unmatched names as new, refused when strict, with a hint for several (049)', () => {
    const rows = previewRows([note(1, { categories: ['Recipes', 'Soups', 'Salads'] })]);
    const { rerender } = render(
      <ImportPreview
        rows={rows}
        categories={CATEGORIES}
        busy={false}
        onChange={vi.fn()}
        onImport={vi.fn()}
        onBack={vi.fn()}
      />,
    );
    expect(screen.getAllByText(/^new category$/)).toHaveLength(2);
    expect(screen.getByText('only one new category per card')).toBeInTheDocument();
    rerender(
      <ImportPreview
        rows={rows}
        categories={CATEGORIES}
        strict
        busy={false}
        onChange={vi.fn()}
        onImport={vi.fn()}
        onBack={vi.fn()}
      />,
    );
    expect(screen.getAllByText(/not found, card refused/)).toHaveLength(2);
    expect(screen.queryByText(/only one new category/)).not.toBeInTheDocument();
  });
});

describe('ImportPreview media rows (FR-014)', () => {
  it('shows the command-line message, disables the tick and never counts the row', () => {
    const { latest } = renderPreview([note(1), note(2, { cover: 'a.jpg' })]);
    expect(screen.getByText(/import this file from the command line/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Import line 2' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Import 1 card' })).toBeEnabled();
    expect(importableRows(latest.rows).map((r) => r.line)).toEqual([1]);
  });
});

describe('ImportPreview month (D693)', () => {
  it('shows a good month and only the reason for a bad one', () => {
    renderPreview([
      note(1, { asOf: '2024-05' }),
      note(2, { asOf: '2999-01', error: 'as-of: use a month' }),
    ]);
    expect(screen.getByText('May 2024')).toBeInTheDocument();
    expect(screen.getAllByText(/Last checked/)).toHaveLength(1);
    expect(screen.getByText('as-of: use a month')).toBeInTheDocument();
  });
});
