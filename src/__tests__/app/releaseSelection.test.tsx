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

describe('M1: malformed telemetry', () => {
  it('renders HOLD instead of crashing', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const original = syntheticReleaseProvider.getReleaseById;
    vi.spyOn(syntheticReleaseProvider, 'getReleaseById').mockImplementation((id) => {
      const found = structuredClone(original(id));
      if (found?.id === 'v4.12.0-rc.3') {
        found.platforms.ios.sessions = undefined as never;
        found.platforms.ios.perf.jankRatePct = undefined as never;
      }
      return found;
    });
    open();
    expect(banner()).toContain('EV-6');
  });
});
