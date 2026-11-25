import { Button } from '../components/Button.js';
import { occurrenceLabels } from './occurrence-model.js';
import { useOccurrenceList, type OccurrencePage } from './occurrence-page.js';

const noDays = { from: '', to: '' };

function deadlineLabel(deadline: string, timezone: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: timezone,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(deadline));
}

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
    useOccurrenceList(page.path, [...key('debt')]),
    useOccurrenceList(page.path, [...key('missed')]),
    useOccurrenceList(page.path, [...key('pending')]),
  ];
  // Only lists that loaded can say there is nothing open; a failed one is shown by the history.
  const loaded = lists.every((list) => list.data !== undefined);
  const rows = lists
    .flatMap((list) => list.data?.data.items ?? [])
    .sort((left, right) => Date.parse(left.deadline) - Date.parse(right.deadline));
  return { loaded, rows };
}

/**
 * Open occurrences, each with a one-tap «done», in their own section before the history. The
 * history below still lists them too: selecting rows there cancels them or records a time.
 */
export function OpenOccurrences({ page }: { page: OccurrencePage }) {
  const { loaded, rows } = useOpenRows(page);
  if (!loaded) return null;
  const timezone = page.options.metadata.timezone;
  return (
    <section aria-label="Открытые повторения" className="occurrence-open stack">
      <h2>Открытые повторения</h2>
      {rows.length === 0 && (
        <p>
          Открытых повторений нет. Если срок уже наступил, нажмите «Обработать наступившие сроки»
          выше.
        </p>
      )}
      <ul>
        {rows.map((row) => (
          <li key={row.id}>
            <span>
              <time dateTime={row.deadline}>{deadlineLabel(row.deadline, timezone)}</time> ·{' '}
              {occurrenceLabels[row.state]}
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
