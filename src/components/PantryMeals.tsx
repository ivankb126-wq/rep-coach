import { useState } from 'preact/hooks';
import { dayTotals, kcalTarget, type DayLogs } from '../lib/body';
import type { ISODate } from '../lib/dates';
import { updateDay } from '../lib/log';
import { fitRecipes, searchRecipes, useRecipes, type PantryRecipe } from '../lib/pantry';
import { program as p } from '../lib/program';
import { newId } from '../lib/sessions';
import type { AppSettings } from '../lib/settings';
import { IconSearch } from './icons';
import { Sheet, toast } from './ui';

const PORTIONS = [
  { v: 0.5, label: 'Half' },
  { v: 1, label: '1' },
  { v: 1.5, label: '1.5' },
  { v: 2, label: '2' },
];

/** Pick a Pantry Planner recipe and log it for the day, with its calories and protein. */
export function RecipePicker({ date, days, settings, onClose }: { date: ISODate; days: DayLogs; settings: AppSettings; onClose: () => void }) {
  const { recipes, error, retry } = useRecipes();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<PantryRecipe | null>(null);
  const [portion, setPortion] = useState(1);
  const eaten = dayTotals(p, days[date]);
  const left = { kcal: kcalTarget(p, settings) - eaten.kcal, proteinG: p.nutrition.proteinG.min - eaten.proteinG };
  const searching = query.trim() !== '';
  const list = !recipes ? [] : searching ? searchRecipes(recipes, query) : fitRecipes(recipes, left);

  if (picked) {
    const kcal = Math.round(picked.kcal * portion);
    const proteinG = Math.round(picked.proteinG * portion);
    return (
      <Sheet title="How much did you eat?" onClose={onClose}>
        <b>{picked.title}</b>
        <div class="rir-chips choice" role="radiogroup" aria-label="Servings">
          {PORTIONS.map((o) => (
            <button type="button" role="radio" aria-checked={portion === o.v} class={`rir-chip${portion === o.v ? ' on' : ''}`} onClick={() => setPortion(o.v)}>
              {o.label}
            </button>
          ))}
        </div>
        <div class="small sub">
          {portion === 0.5 ? 'Half a serving' : portion === 1 ? 'One serving' : `${portion} servings`}: {kcal} kcal · {proteinG} g protein
        </div>
        <button
          type="button"
          class="btn-save"
          onClick={() => {
            const name = portion === 1 ? picked.title : `${picked.title} (${portion === 0.5 ? 'half' : `${portion} servings`})`;
            updateDay(date, (d) => ({ ...d, extras: [...(d.extras ?? []), { id: newId(), name, kcal, proteinG }] }));
            toast('Added to your food.');
            onClose();
          }}
        >
          Add
        </button>
        <button type="button" class="btn-plain" onClick={() => setPicked(null)}>
          Pick something else
        </button>
      </Sheet>
    );
  }

  return (
    <Sheet title="Pantry Planner recipes" onClose={onClose}>
      <label class="search-box">
        <IconSearch />
        <input type="search" class="search-input" placeholder="Search recipes" aria-label="Search recipes" value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
      </label>
      {error ? (
        <div class="small sub">
          {error}{' '}
          <button type="button" class="link-btn inline" onClick={retry}>
            Try again
          </button>
        </div>
      ) : !recipes ? (
        <div class="empty">Loading recipes...</div>
      ) : (
        <>
          <div class="small muted">
            {searching
              ? list.length === 0
                ? 'No recipe with that name.'
                : 'Per serving'
              : list.length > 0
                ? `Good fits for what is left: ${left.kcal} kcal${left.proteinG > 0 ? ` and ${left.proteinG} g protein` : ''}. Per serving.`
                : 'You have eaten about enough for today. Search to add something anyway.'}
          </div>
          <div class="recipe-list">
            {list.map((r) => (
              <button type="button" class="recipe-row" key={r.id} onClick={() => setPicked(r)}>
                <span>{r.title}</span>
                <span class="small muted">
                  {r.kcal} kcal · {r.proteinG} g
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </Sheet>
  );
}
