import type { ReleaseSnapshot } from '../types/release';

/**
 * Abstraction boundary so v1 synthetic fixtures can later be swapped for a REST/GraphQL
 * API adapter without modifying scoring rules or UI components.
 */
export interface ReleaseDataProvider {
  listReleases(): ReleaseSnapshot[];
  getReleaseById(id: string): ReleaseSnapshot | undefined;
  getDefaultReleaseId(): string;
  getDefaultBaselineId(): string;
}
