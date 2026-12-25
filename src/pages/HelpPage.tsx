import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { IconBack, IconChevronDown } from '../components/icons';
import { toast } from '../components/ui';
import { beep, unlockAudio } from '../lib/device';
import { BottleTips } from '../components/HomeParts';
import { home } from '../lib/home';
import { atHome } from '../lib/schedule';
import { program as p } from '../lib/program';
import { countSavedPhotos, isInstalled, isOfflineReady, homePhotoUrls, planPhotoUrls, savePlanPhotos } from '../lib/pwa';
import { goBack, href } from '../lib/route';
import type { AppSettings } from '../lib/settings';

function Topic({ title, open, children }: { title: string; open?: boolean; children: ComponentChildren }) {
  return (
    <details class="card help-topic" open={open}>
      <summary>
        <span>{title}</span>
        <IconChevronDown />
      </summary>
      <div class="help-body">{children}</div>
    </details>
  );
}

export function HelpPage({ settings, param, hasData }: { settings: AppSettings; param: string; hasData: boolean }) {
  const installed = isInstalled();
  return (
    <div class="screen">
      <div class="topbar">
        <button type="button" class="back-link" onClick={() => goBack('settings')}>
          <IconBack size={20} />
          Back
        </button>
      </div>
      <h1 class="title">Help</h1>

      <Topic title={installed ? 'Installed on your Home Screen' : 'Put Rep Coach on your Home Screen'} open={param === 'install' || (!installed && param === '')}>
        {installed ? (
          <p>Done: you opened Rep Coach from its own icon.</p>
        ) : (
          <>
            {hasData && (
              <div class="cue-card">
                <b>First save a backup.</b> The Home Screen app starts empty, because iPhone keeps its data apart from Safari. Go to{' '}
                <a href={href('settings')}>Settings</a>, tap Export backup and choose Save to Files. After installing, open Settings in the new app and
                tap Import backup.
              </div>
            )}
            <ol>
              <li>Open this page in Safari on your iPhone.</li>
              <li>Tap the Share button (a square with an arrow pointing up). If you don't see it, tap the three dots first.</li>
              <li>Scroll down and tap Add to Home Screen. It may be under More.</li>
              <li>If you see "Open as Web App", keep it on. Then tap Add.</li>
              <li>From now on, open Rep Coach from its icon, not from Safari.</li>
            </ol>
            <p>As an app it uses the full screen and iPhone is less likely to clear your data.</p>
          </>
        )}
      </Topic>

      <Topic title="Timers, sound and a locked phone" open={param === 'timers'}>
        <p>
          <b>The app can't make a sound while your iPhone is locked</b> or while you are in another app. iPhone doesn't allow it for apps like this one.
        </p>
        <ul>
          <li>Keep Rep Coach open while you rest or run. It keeps the screen on for you.</li>
          <li>If the phone does lock, the timer still counts correctly. Open the app and you see the right time straight away.</li>
          <li>The beep is silent when your iPhone is on silent mode. Turn silent mode off and the volume up.</li>
          <li>iPhone doesn't let web apps vibrate, so watch for the colour change too.</li>
          <li>
            If the screen still turns off, update to iOS 18.4 or newer, or go to iPhone Settings, Display & Brightness, Auto-Lock and pick a longer time
            while you train.
          </li>
        </ul>
        <button
          type="button"
          class="btn-outline"
          onClick={() => {
            unlockAudio();
            beep();
            toast('You should hear three beeps now.');
          }}
        >
          Test the beep
        </button>
      </Topic>

      <Topic title="Using it without internet" open={param === 'offline'}>
        <OfflineStatus settings={settings} />
      </Topic>

      <Topic title="How a workout goes">
        <ol>
          <li>On a gym day, tap Start workout on Today.</li>
          <li>
            Warm up: {p.warmup.bikeMin} minutes on the bike, then {p.warmup.sets.length} light sets.
          </li>
          <li>For each set, check the weight and reps. Change them if you did something else.</li>
          <li>Tap how many more reps you could have done, then tap Done. The rest timer starts by itself.</li>
          <li>When rest is over, the screen says it is time for the next set.</li>
        </ol>
        <p>
          <b>Which weight next time?</b> Reach the top of the rep range and the app adds weight. Until then, keep the weight and add reps.
        </p>
        <p>
          <b>First time with an exercise:</b> start light. The app helps you find the right weight in week 1.
        </p>
        <p>
          <b>Machine busy?</b> Tap "All exercises, skip or change order" to do another one first, or swap the exercise.
        </p>
      </Topic>

      <Topic title="Training at home" open={param === 'home'}>
        <p>
          On Today, tap Home. Choose <b>At home from today</b>, or <b>Only today</b> for one day. The days and muscles stay the same, and your gym program waits. Runs, food and
          weigh-ins carry on.
        </p>
        <ul>
          <li>
            <b>Versions instead of kilos.</b> Most exercises have easier and harder versions. When your first set reaches the top of the rep range and the others come close, in{' '}
            {home.sessionsToStepUp} workouts in a row, the app gives you the next version. With a backpack or bottle it adds weight first, and more of it when a set was easy.
          </li>
          <li>
            <b>Your first {home.learn.workouts} workouts</b> have {home.learn.sets} sets, and you stop with about {home.learn.rir} reps left. If a set is very easy or too hard, the next one changes
            straight away. After {home.volume.afterWorkouts} workouts, about 8 weeks, exercises with 3 sets get a fourth.
          </li>
          <li>
            <b>Short on time?</b> Choose Short on Today. It keeps the first {home.shortExercises} exercises, which train the most muscle.
          </li>
          <li>
            <b>Back and biceps</b> are the hardest to train at home. A band with a door anchor or a pull-up bar helps most. Tick it in Settings when you have one.
          </li>
          <li>
            <b>Back at the gym:</b> tap Gym on Today. Home workouts do not change your gym weights.
          </li>
        </ul>
        <p>
          <b>Weights from bottles:</b>
        </p>
        <BottleTips />
        <p>
          <b>Leave these out:</b> rows under a table, hanging on a towel over a door, and dips on a chair. They can slip or tip, or strain your arms and shoulders.
        </p>
      </Topic>

      <Topic title="How the app picks your weight">
        <p>After each set you say how many more reps you could have done. That number (reps in reserve) decides the next weight.</p>
        <ul>
          <li>
            <b>Your first set decides.</b> If it was too heavy, the app goes lighter: about {p.rules.loadChange.percentPerRep}% for every rep you were short. Fewer reps on later
            sets is normal tiredness, so the weight stays.
          </li>
          <li>
            <b>Going up:</b> on bars and machines, the first set reaches the top of the range and the others are at most one rep short. With dumbbells, and where the next step
            is big for you, every set has to reach the top.
          </li>
          <li>
            <b>Stuck for {p.rules.stall.sessions} sessions:</b> one session about {p.rules.stall.dropPercent}% lighter, then back to the same weight.
          </li>
          <li>
            <b>{p.rules.break.days / 7} weeks or more without the gym:</b> the first time back is about {p.rules.break.dropPercent}% lighter with half the sets. After that you
            are back at your old weights.
          </li>
        </ul>
      </Topic>

      <Topic title="Tired week, or practice sets">
        <p>
          Before the first workout of a new week, Today asks how last week was. If {p.rules.weeklyCheck.yesForLighter} or more things were off, it offers a lighter week.
        </p>
        <p>
          About once a month you can do a practice set on a leg or calf machine: you say when you think 2 reps are left, then you go on until you can't do another
          one. It shows how well you judge your effort.
        </p>
      </Topic>

      <Topic title="Missed a workout, or made a mistake">
        <p>On your next free day, Today offers the workout you missed. You can also tap the missed day in the week strip.</p>
        <p>
          To correct a set later, open <a href={href('history')}>Past workouts</a>, pick the workout and tap Correct.
        </p>
      </Topic>

      <Topic title="Right arm first">
        <p>
          On one-arm exercises your right arm goes first. The left arm then does the same weight and never more reps, so the right arm can catch up.
        </p>
      </Topic>

      <Topic title="Pain">
        <p>
          Tired muscles are normal. Sharp pain, or pain where your arm was broken, is not: stop that exercise and see a doctor or physiotherapist.
        </p>
        <p>When you finish a workout you can mark which exercises hurt. Only those get lighter next time: a bit less weight and half the sets.</p>
      </Topic>

      <Topic title="Water">
        <p>
          The reminders to sip are a handy nudge, not a rule: no study says you must drink after a certain set. What matters is to start training having
          drunk enough and not to lose more than 2% of your body weight. The monthly sweat check shows how much you lose.
        </p>
      </Topic>

      <Topic title="Meals from Pantry Planner">
        <p>
          Pantry Planner can plan meals that reach your calories and protein. You copy your targets there once, and paste the week's meals here once a week.
        </p>
        <p>
          <a href={href('meals')}>See how it works</a>
        </p>
      </Topic>

      <Topic title="Backup and a new phone" open={param === 'backup'}>
        <p>Everything you log is only on this phone. Once a week, go to Settings, tap Export backup and choose Save to Files.</p>
        <p>On a new phone: install the app, open Settings and tap Import backup. This replaces whatever is in the app there.</p>
        <p>
          <a href={href('settings')}>Go to Settings</a>
        </p>
      </Topic>

      <Topic title="Updates">
        <p>
          New versions download by themselves. When one is ready, Today shows a card with an Update button. Your data stays as it is. The version number is
          at the bottom of Settings.
        </p>
      </Topic>
    </div>
  );
}

function OfflineStatus({ settings }: { settings: AppSettings }) {
  const urls = [...new Set([...(atHome(settings) ? homePhotoUrls() : []), ...planPhotoUrls(p, settings.gym)])];
  const key = urls.join();
  const [saved, setSaved] = useState<number | null>(null);
  const ready = isOfflineReady();
  useEffect(() => {
    let stop = false;
    const list = key.split(',');
    const count = () => void countSavedPhotos(list).then((n) => !stop && setSaved(n));
    count();
    const id = setInterval(count, 1500);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [key]);
  const all = saved === urls.length;

  return (
    <>
      <p>After the first time you open it, Rep Coach works without internet: workouts, timers, runs, logs and the guides.</p>
      <div class="help-status">
        <span>App saved on this phone</span>
        <b class={ready ? 'ok-text' : 'warning-text'}>{ready ? 'Yes' : 'Not yet'}</b>
      </div>
      <div class="help-status">
        <span>Photos of your exercises</span>
        <b class={all ? 'ok-text' : 'warning-text'}>{saved === null ? '...' : `${saved} of ${urls.length}`}</b>
      </div>
      {!ready && <p>Close the app, then open it again while you have internet.</p>}
      {ready && !all && saved !== null && (
        <button
          type="button"
          class="btn-outline"
          onClick={() => {
            void savePlanPhotos(urls);
            toast(navigator.onLine ? 'Saving photos. This takes a moment.' : 'You need internet to save the photos.');
          }}
        >
          Save the photos now
        </button>
      )}
      <p>
        You still need internet for the videos, for photos of exercises you haven't opened before, and the first time you search the exercise library.
      </p>
    </>
  );
}
