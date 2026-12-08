// Read-only selectors over an explicitly supplied progress snapshot.
// No storage, account access, network, DOM, mutation or credential authority.
import { hasMeaningfulDocumentation } from './documentation-templates.js';

export const stageKey = (trackId, index) => `${trackId}-${index}`;
export const isStageDone = (progress, id, index) => Boolean(progress.completed[stageKey(id, index)]);
export const isStageOpen = (progress, id, index) => index === 0 || isStageDone(progress, id, index - 1);
export const countTrackDone = (progress, track) => track.stages.filter((_, index) => isStageDone(progress, track.id, index)).length;
export const countStages = tracks => tracks.reduce((sum, track) => sum + track.stages.length, 0);
export const countAvailableChecks = tracks => tracks.reduce((sum, track) => sum + track.stages.reduce((count, stage) => count + stage.check.length, 0), 0);
export const countCompleted = (progress, tracks) => tracks.reduce((sum, track) => sum + countTrackDone(progress, track), 0);
export const countChecks = progress => Object.values(progress.checks).reduce((sum, checks) => sum + checks.length, 0);
export const countDocumented = progress => new Set([...Object.keys(progress.notes), ...Object.keys(progress.results)].filter(key => hasMeaningfulDocumentation(progress.notes[key]) || hasMeaningfulDocumentation(progress.results[key]))).size;

export function listJournalEntries(progress, tracks) {
  const entries = [];
  for (const track of tracks) for (let index = 0; index < track.stages.length; index++) {
    const key = stageKey(track.id, index);
    if (progress.notes[key] || progress.results[key] || isStageDone(progress, track.id, index)) entries.push({ track, index, key, at: progress.stageUpdatedAt[key] || progress.completed[key] || null });
  }
  return entries.sort((a, b) => (new Date(b.at || 0).getTime() || 0) - (new Date(a.at || 0).getTime() || 0));
}
