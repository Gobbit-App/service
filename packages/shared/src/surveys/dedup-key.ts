const norm = (s: string) => s.normalize('NFKC').toLocaleLowerCase().replace(/\s+/gu, ' ').trim();

/** D529: question plus answer set, equal across case, spacing and answer order. */
export function surveyDedupKey(title: string, answers: readonly string[]): string {
  return JSON.stringify([norm(title), answers.map(norm).sort()]);
}
