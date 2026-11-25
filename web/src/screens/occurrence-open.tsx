import { Button } from '../components/Button.js';
import { occurrenceLabels, occurrenceMoment } from './occurrence-model.js';
import { useOccurrenceList, type OccurrencePage } from './occurrence-page.js';

const noDays = { from: '', to: '' };
/** The engine's open states: a missed occurrence is closed, so it stays in the history only. */
const openStates = ['debt', 'pending'] as const;

/** Open rows of every open state, independent of the history filters and pages below. */
function useOpenRows(page: OccurrencePage) {
  const { metadata, taskId, recurrence } = page.options;
  const key = (state: string) =>
    [
      metadata.database_epoch,
      taskId,
      recurrence.task_revision,
      { state, days: noDays, cursor: undefined },
    ] as const;
  const lists = [
    useOccurrenceList(page.path, [...key(openStates[0])]),
    useOccurrenceList(page.path, [...key(openStates[1])]),
  ];
  const failed = lists.filter((list) => list.error !== null);
  const settled = lists.every((list) => list.data !== undefined || list.error !== null);
  const rows = lists
    .flatMap((list) => list.data?.data.items ?? [])
    .sort((left, right) => Date.parse(left.deadline) - Date.parse(right.deadline));
  const retry = () => failed.forEach((list) => void list.refetch());
  return { settled, failed: failed.length > 0, retry, rows };
}

/**
 * Open occurrences, each with a one-tap «done», in their own section before the history. The
 * history below still lists them too: selecting rows there cancels them or records a time.
 */
export function OpenOccurrences({ page }: { page: OccurrencePage }) {
  const { settled, failed, retry, rows } = useOpenRows(page);
  if (!settled) return null;
  return (
    <section aria-label="Открытые повторения" className="occurrence-open stack">
      <h2>Открытые повторения</h2>
      {failed && (
        <p role="alert">
          Не удалось загрузить все открытые повторения.{' '}
          <Button onClick={retry}>Повторить загрузку</Button>
        </p>
      )}
      {!failed && rows.length === 0 && (
        <p>
          Открытых повторений нет. Если срок уже наступил, нажмите «Обработать наступившие сроки»
          выше.
        </p>
      )}
      <ul>
        {rows.map((row) => (
          <li key={row.id}>
            <span>
              <time dateTime={row.deadline} title={`${row.deadline} (UTC)`}>
                {occurrenceMoment(row.deadline, row.schedule_snapshot.timezone)}
              </time>{' '}
              · {occurrenceLabels[row.state]}
            </span>
            <Button
              variant="primary"
              disabled={page.disabled || page.completeOneBlocked(row.id)}
              onClick={() => void page.completeOne(row)}
            >
              Отметить выполненным
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
