import type { ReactElement } from 'react';
import type { TablePayload } from './payload-guards';
import { useFrameLanguage } from '../i18n/reader-frame';
import { CARD_COPY } from './card-copy';
import { useTextDetection } from './text-detection';

/** Renders a scrollable table card; inside Browse its body cells mark detected text (D340). */
export function TableCard({ payload }: { payload: TablePayload }): ReactElement {
  const { columns, rows } = payload;
  const frame = useFrameLanguage();
  const copy = CARD_COPY[frame];
  const detection = useTextDetection();
  const cellText = (cell: string) => (detection ? detection.renderText(cell) : cell);

  return (
    <div className="table-card" role="region" aria-label={copy.table} tabIndex={0}>
      <table className="table-card__table">
        <thead>
          <tr>
            {columns.map((column, i) => (
              <th key={`h-${i}-${column}`} scope="col" dir="auto">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={`r-${i}`}>
              {row.map((cell, j) => {
                if (j === 0) {
                  return (
                    <th key={`c-${i}-${j}-${cell}`} scope="row" dir="auto">
                      {cellText(cell)}
                    </th>
                  );
                }
                return (
                  <td key={`c-${i}-${j}-${cell}`} dir="auto">
                    {cellText(cell)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="card-muted">{copy.noRows}</p>}
    </div>
  );
}
