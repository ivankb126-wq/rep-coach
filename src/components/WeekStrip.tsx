import { weekdayIndex, weekdayShort, type ISODate } from '../lib/dates';
import { stripLabel } from '../lib/labels';
import { sessionsOn, type PlanSettings } from '../lib/schedule';

interface Props {
  dates: ISODate[];
  settings: PlanSettings;
  today: ISODate;
  selected: ISODate;
  /** Dates outside the program are shown faded. */
  inProgram: (d: ISODate) => boolean;
  onSelect: (d: ISODate) => void;
}

export function WeekStrip({ dates, settings, today, selected, inProgram, onSelect }: Props) {
  return (
    <div class="week-strip" role="group" aria-label="This week">
      {dates.map((d) => {
        const cls = ['day-cell'];
        if (d === today) cls.push('today');
        if (d === selected) cls.push('selected');
        if (d < today) cls.push('past');
        if (!inProgram(d)) cls.push('outside');
        const label = inProgram(d) ? stripLabel(sessionsOn(settings, d)) : '';
        return (
          <button
            type="button"
            class={cls.join(' ')}
            aria-pressed={d === selected}
            aria-label={`${weekdayShort(weekdayIndex(d))}${label ? `, ${label}` : ''}${d === today ? ', today' : ''}`}
            onClick={() => onSelect(d)}
          >
            <span class="d">{weekdayShort(weekdayIndex(d))}</span>
            <span class="k">{label || ' '}</span>
          </button>
        );
      })}
    </div>
  );
}
