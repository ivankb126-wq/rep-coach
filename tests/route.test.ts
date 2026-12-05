import { describe, expect, it } from 'vitest';
import { href, parsePlace } from '../src/lib/route';

describe('routes', () => {
  it('reads plain routes and falls back to Today', () => {
    expect(parsePlace('#/plan')).toEqual({ route: 'plan', param: '' });
    expect(parsePlace('')).toEqual({ route: 'today', param: '' });
    expect(parsePlace('#/nope/x')).toEqual({ route: 'today', param: '' });
  });

  it('round-trips ids, including dataset ids with odd characters', () => {
    for (const id of ['back-squat', 'Barbell_Bench_Press_-_Medium_Grip', 'Band_Assisted_Pull-Up']) {
      expect(parsePlace(href('library', id))).toEqual({ route: 'library', param: id });
    }
    expect(parsePlace('#/exercise/leg-press/')).toEqual({ route: 'exercise', param: 'leg-press' });
  });
});
