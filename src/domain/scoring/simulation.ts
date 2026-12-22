import type { Platform, ReleaseSnapshot, SimulationState } from '../../types/release';

export const EMPTY_SIMULATION: SimulationState = {
  bugStatusOverrides: {},
  complianceOverrides: {},
  crashFreeOverrides: {},
};

export function hasActiveSimulation(sim: SimulationState): boolean {
  return (
    Object.keys(sim.bugStatusOverrides).length > 0 ||
    Object.keys(sim.complianceOverrides).length > 0 ||
    Object.keys(sim.crashFreeOverrides).length > 0
  );
}

export function countSimulationChanges(sim: SimulationState): number {
  return (
    Object.keys(sim.bugStatusOverrides).length +
    Object.keys(sim.complianceOverrides).length +
    Object.keys(sim.crashFreeOverrides).length
  );
}

/**
 * Pure immutable overlay: returns a shallow-cloned ReleaseSnapshot with simulation overrides
 * applied. Never mutates the original release fixture or its nested objects.
 */
export function applySimulation(
  release: ReleaseSnapshot,
  sim: SimulationState,
): ReleaseSnapshot {
  if (!hasActiveSimulation(sim)) return release;

  const platforms = (['android', 'ios'] as Platform[]).reduce(
    (acc, platform) => {
      const original = release.platforms[platform];
      const cfOverride = sim.crashFreeOverrides[platform];
      acc[platform] =
        cfOverride !== undefined
          ? { ...original, crashFreeSessionsPct: cfOverride }
          : original;
      return acc;
    },
    {} as ReleaseSnapshot['platforms'],
  );

  const bugs = release.bugs.map((bug) => {
    const override = sim.bugStatusOverrides[bug.id];
    return override ? { ...bug, status: override } : bug;
  });

  const complianceChecks = release.complianceChecks.map((check) => {
    const override = sim.complianceOverrides[check.id];
    return override ? { ...check, status: override } : check;
  });

  return {
    ...release,
    platforms,
    bugs,
    complianceChecks,
  };
}
