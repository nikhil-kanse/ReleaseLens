import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../../App';
import { syntheticReleaseProvider } from '../../data/syntheticReleases';

// App-level regression tests for docs/CLAUDE_REVIEW.md findings M1 and M2.

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function open(query = '') {
  window.history.replaceState({}, '', `/${query}`);
  render(<App />);
}
const param = (key: string) => new URLSearchParams(window.location.search).get(key);
const banner = () => screen.getByLabelText('Release readiness recommendation').textContent;

describe('M2: baseline selection', () => {
  it('restores the default baseline after visiting the baseline release', () => {
    open();
    const before = banner();
    const select = screen.getByLabelText('Select release candidate');
    fireEvent.change(select, { target: { value: 'v4.11.2' } });
    fireEvent.change(select, { target: { value: 'v4.12.0-rc.3' } });
    expect(param('baseline')).toBe('v4.11.2');
    expect(banner()).toBe(before);
  });

  it.each([
    ['?release=v4.11.2', 'none'],
    ['?release=v4.11.2&baseline=v4.11.2', 'none'],
    ['?release=v4.12.0-rc.3&baseline=v4.12.0-rc.3', 'v4.11.2'],
  ])('never compares a release with itself: %s', (query, expected) => {
    open(query);
    expect(param('baseline')).toBe(expected);
  });

  it('control: keeps a valid baseline from the URL', () => {
    open('?release=v4.12.0-rc.3&baseline=v4.11.0');
    expect(param('baseline')).toBe('v4.11.0');
  });

  it('shows HOLD when the baseline of a candidate is cleared', () => {
    open();
    fireEvent.change(screen.getByLabelText('Select comparison baseline'), { target: { value: '' } });
    expect(banner()).toContain('EV-8');
  });
});

/** Serves one release with malformed data; the rest of the synthetic data is untouched. */
function corrupt(releaseId: string, edit: (data: any) => void) {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const original = syntheticReleaseProvider.getReleaseById;
  vi.spyOn(syntheticReleaseProvider, 'getReleaseById').mockImplementation((id) => {
    const found = structuredClone(original(id));
    if (found?.id === releaseId) edit(found);
    return found;
  });
}

describe('M1: malformed telemetry', () => {
  // The iOS view reads the raw iOS values, so it crashes if App stops normalizing the release.
  it.each(['ios', 'all'])('renders HOLD instead of crashing in the %s view', (platform) => {
    corrupt('v4.12.0-rc.3', (r) => {
      r.platforms.ios.sessions = undefined;
      r.platforms.ios.perf.jankRatePct = undefined;
    });
    open(`?platform=${platform}`);
    expect(banner()).toMatch(/^HOLD/);
    expect(banner()).toContain('EV-6');
  });

  it('renders HOLD when the baseline has no platform data', () => {
    corrupt('v4.11.2', (r) => delete r.platforms);
    open();
    expect(banner()).toMatch(/^HOLD/);
    expect(banner()).toContain('EV-8');
  });
});

describe('Phase 2: unreadable data in the UI', () => {
  const cases: Array<[string, string, (r: any) => void]> = [
    ['missing bug list', 'EV-9', (r) => delete r.bugs],
    ['null bug entry', 'EV-9', (r) => r.bugs.push(null)],
    ['null QA suite entry', 'EV-3', (r) => r.platforms.ios.qaSuites.push(null)],
    ['null compliance entry', 'EV-7', (r) => r.complianceChecks.push(null)],
    ['null trend entry', 'EV-6', (r) => r.platforms.ios.trendHistory.push(null)],
    ['impossible release date', 'EV-8', (r) => (r.releaseDate = '2026-02-31')],
    ['release date that is not text', 'EV-8', (r) => (r.releaseDate = new Date())],
  ];
  it.each(cases)('%s shows HOLD (%s) in every view', (_name, ruleId, edit) => {
    corrupt('v4.12.0-rc.3', edit);
    for (const platform of ['all', 'ios']) {
      for (const tab of ['overview', 'comparison', 'policy']) {
        open(`?platform=${platform}&tab=${tab}`);
        expect(banner()).toMatch(/^HOLD/);
        expect(banner()).toContain(ruleId);
        cleanup();
      }
    }
  });

  it('shows a bug with an unknown severity and status instead of crashing', () => {
    corrupt('v4.12.0-rc.3', (r) => Object.assign(r.bugs[0], { severity: 'P9', status: 'reopened' }));
    open();
    expect(banner()).toMatch(/^HOLD/);
    const row = screen.getByText('RL-412').closest('tr')!;
    expect(row).toHaveTextContent('P9');
    expect(row).toHaveTextContent('Unknown (reopened)');
  });

  it('can open a bug whose fields are objects', () => {
    corrupt('v4.12.0-rc.3', (r) => {
      for (const key of ['ageDays', 'affectedVersion', 'introducedIn', 'fixedIn', 'workaroundNote']) r.bugs[0][key] = {};
    });
    open();
    fireEvent.click(screen.getByText('RL-412'));
    expect(screen.getByRole('dialog')).toHaveTextContent('RL-412');
  });

  it('can search bugs whose text fields are missing', () => {
    corrupt('v4.12.0-rc.3', (r) => {
      for (const key of ['id', 'title', 'owner', 'area', 'reproSteps']) delete r.bugs[0][key];
    });
    open();
    fireEvent.change(screen.getByLabelText('Search bugs'), { target: { value: 'zzz' } });
    expect(screen.getByText('No bugs match the current filters.')).toBeInTheDocument();
  });
});

describe('Phase 2: one baseline rule for selector, comparison and engine', () => {
  const selector = () => screen.getByLabelText<HTMLSelectElement>('Select comparison baseline');
  const options = () => [...selector().options].map((o) => o.value);
  const comparedWith = () =>
    screen.queryByText(/compared against baseline/)?.textContent?.split('baseline ')[1] ?? '';

  it.each([
    ['v4.12.0-rc.3', ['', 'v4.11.2', 'v4.11.0']],
    ['v4.11.2', ['', 'v4.11.0']],
    ['v4.11.0', ['']],
  ])('offers only eligible baselines for %s', (release, expected) => {
    open(`?release=${release}`);
    expect(options()).toEqual(expected);
  });

  it('replaces an ineligible baseline from the URL', () => {
    open('?release=v4.12.0-rc.3&baseline=v4.12.0-rc.2');
    expect(param('baseline')).toBe('v4.11.2');
    expect(selector().value).toBe('v4.11.2');
    expect(comparedWith()).toBe('v4.11.2');
    expect(banner()).not.toContain('EV-8');
  });

  it('keeps selector, comparison and URL in step when the release changes', () => {
    open('?release=v4.11.2');
    fireEvent.change(selector(), { target: { value: 'v4.12.0-rc.2' } });
    fireEvent.change(screen.getByLabelText('Select release candidate'), {
      target: { value: 'v4.12.0-rc.3' },
    });
    expect(selector().value).toBe('v4.11.2');
    expect(comparedWith()).toBe('v4.11.2');
    expect(param('baseline')).toBe('v4.11.2');
  });

  it('shows no comparison when the candidate date is invalid', () => {
    corrupt('v4.12.0-rc.3', (r) => (r.releaseDate = '2027-02-31'));
    open();
    expect(selector().value).toBe('');
    expect(comparedWith()).toBe('');
    expect(param('baseline')).toBe('none');
  });
});

describe('Phase 2: Scoring Rules text matches the engine', () => {
  const rule = (id: string) => screen.getByText(id).closest('div')!.parentElement!.textContent;

  it.each([
    ['HB-1', ['including deferred', 'unknown platform']],
    ['EV-3', ['Smoke, Critical Flows, Regression, Upgrade / Migration', 'malformed']],
    ['EV-4', ['0 tests executed']],
    ['EV-5', ['Smoke or Critical Flows', '100%', 'other required suite', '80%']],
    ['EV-6', ['trend']],
    ['EV-7', ['missing', 'pending', 'unreadable', 'unknown platform']],
    ['EV-8', ['different', 'already released', 'valid date', 'not newer', 'Cold Start p95', 'Binary Size']],
    ['EV-9', ['bug list', 'severity', 'status', 'platform', 'release-blocker flag']],
  ])('%s', (id, phrases) => {
    open('?tab=policy');
    for (const phrase of phrases) expect(rule(id)).toContain(phrase);
  });
});
