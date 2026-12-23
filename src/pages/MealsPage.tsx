import { useState } from 'preact/hooks';
import { IconBack } from '../components/icons';
import { toast } from '../components/ui';
import { kcalTarget } from '../lib/body';
import { formatLong, todayISO } from '../lib/dates';
import { clearPlanned, PANTRY_APP_URL, saveWeek, targetsText, type PlannedMeal } from '../lib/pantry';
import { program as p } from '../lib/program';
import { goBack, href } from '../lib/route';
import { updateSettings, type AppSettings } from '../lib/settings';

/** The link with Pantry Planner: targets out, the week's meals in. */
export function MealsPage({ settings, planned }: { settings: AppSettings; planned: PlannedMeal[] }) {
  const today = todayISO();
  const kcal = kcalTarget(p, settings);
  const protein = p.nutrition.proteinG.min;
  const targets = targetsText(kcal, protein, Object.fromEntries(p.nutrition.meals.map((m) => [m.id, m.kcal])));
  const [manual, setManual] = useState<'copy' | 'paste' | null>(null);
  const [text, setText] = useState('');
  const [older, setOlder] = useState<string | null>(null);
  const coming = planned.filter((m) => m.date >= today);
  const lastDay = coming.reduce((a, m) => (m.date > a ? m.date : a), '');
  const sent = settings.pantryKcalSent;
  const ended = !lastDay && planned.length > 0 ? planned.reduce((a, m) => (m.date > a ? m.date : a), '') : null;

  const markSent = () => updateSettings((s) => ({ ...s, pantryKcalSent: kcal }));
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(targets);
      markSent();
      setManual(null);
      toast('Copied. Now open Pantry Planner, Settings, Training.');
    } catch {
      setManual('copy');
    }
  };
  const use = (pasted: string, force = false): boolean => {
    const r = saveWeek(pasted, today, force);
    setOlder('problem' in r && r.problem === 'older' ? pasted : null);
    if ('problem' in r) {
      if (r.problem === 'notAWeek') toast('That is not a Pantry Planner week. Copy it there first.');
      if (r.problem === 'over') toast('That week is over. Make a new plan in Pantry Planner first.');
      return false;
    }
    toast(`${r.saved} meals added to your days.`);
    setManual(null);
    setText('');
    return true;
  };
  const paste = async () => {
    let pasted: string;
    try {
      pasted = await navigator.clipboard.readText();
    } catch {
      setManual('paste');
      return;
    }
    use(pasted);
  };

  return (
    <div class="screen">
      <div class="topbar">
        <button type="button" class="back-link" onClick={() => goBack('today')}>
          <IconBack size={20} />
          Back
        </button>
      </div>
      <h1 class="title">Meals from Pantry Planner</h1>
      <div class="sub small">Pantry Planner plans meals that reach your calories and protein, with a shopping list. Then you tick them off here.</div>

      <h2 class="section">Your week</h2>
      <div class="card meals-step">
        {coming.length > 0 ? (
          <div>
            <b>Meals planned until {formatLong(lastDay)}.</b> You see them in the{' '}
            <a href={href('log', today)}>daily log</a>. Swapped a meal in Pantry Planner? Copy the week there again and paste it here.
          </div>
        ) : (
          <div>
            {ended ? (
              <>
                <b>Your last week ended on {formatLong(ended)}.</b> Make a new plan in Pantry Planner, tap Copy this week there, then paste it here.
              </>
            ) : (
              'No meals yet. Follow the three steps below, once a week.'
            )}
          </div>
        )}
        {older !== null && (
          <div class="cue-card offer-card">
            <span>
              <b>This looks like an older week.</b> It ends before the one you already have here.
            </span>
            <span class="tag-row">
              <button type="button" class="btn-outline" onClick={() => setOlder(null)}>
                Keep the newer one
              </button>
              <button type="button" class="btn-plain" onClick={() => use(older, true)}>
                Use the older one
              </button>
            </span>
          </div>
        )}
        <button type="button" class="btn-outline" onClick={() => void paste()}>
          Paste my week
        </button>
        {manual === 'paste' && (
          <>
            <div class="small muted">Press and hold in the box, tap Paste, then tap Use this week.</div>
            <textarea class="sweat-input paste-box" rows={4} aria-label="Week copied in Pantry Planner" value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
            <button type="button" class="btn-outline" disabled={!text.trim()} onClick={() => use(text)}>
              Use this week
            </button>
          </>
        )}
        {planned.length > 0 && (
          <button
            type="button"
            class="link-btn"
            onClick={() => {
              clearPlanned();
              toast('Planned meals removed. What you ticked stays in your log.');
            }}
          >
            Remove the planned meals
          </button>
        )}
      </div>

      <h2 class="section">How it works</h2>
      <div class="card meals-step">
        <div>
          <b>1. Send your targets.</b> {kcal.toLocaleString('en-GB')} kcal and {protein} g protein a day.
          {sent !== null && sent !== kcal && <span class="warning-text"> Your target changed since you last sent it, so send it again.</span>}
        </div>
        <button type="button" class="btn-outline" onClick={() => void copy()}>
          Copy my targets
        </button>
        {manual === 'copy' && (
          <>
            <div class="small muted">The phone did not allow copying. Select all the text and copy it.</div>
            <textarea class="sweat-input paste-box" rows={4} readOnly aria-label="My targets" value={targets} onFocus={(e) => (e.target as HTMLTextAreaElement).select()} />
          </>
        )}
        <div class="small sub">Then open Pantry Planner from your Home Screen, go to Settings, find Training and tap Paste targets from Rep Coach. You only do this once, and when your target changes.</div>
      </div>
      <div class="card meals-step">
        <div>
          <b>2. Make a plan there.</b> On the plan, tap Copy this week, in the card Send this week to Rep Coach.
        </div>
      </div>
      <div class="card meals-step">
        <div>
          <b>3. Come back here</b> and tap Paste my week. If iPhone asks, tap Paste.
        </div>
      </div>
      <div class="small muted">
        Want to keep your breakfast shake or afternoon snack? In Pantry Planner, Settings, Meals, leave Breakfast or Snack off. They stay in your list here, and the plan leaves room for them. No Pantry Planner on
        this phone yet? <a href={PANTRY_APP_URL} target="_blank" rel="noopener">Open it in the browser</a>.
      </div>
    </div>
  );
}
