import { describe, expect, it } from 'vitest';
import { LOAD_SHARE, downloadProgress, overallProgress } from './jobProgress';

const base = { status: 'running' as const, phase: 'loading' as const, files: [], backend: undefined, prefs: undefined, windowsDone: 0, windowsTotal: 0 };

describe('overallProgress', () => {
  it('is null when not running or nothing is known yet', () => {
    expect(overallProgress({ ...base, status: 'ready' })).toBeNull();
    expect(overallProgress(base)).toBeNull();
  });

  it('fills the loading share with the download, then the rest with the windows', () => {
    const files = [{ file: 'a.onnx', loaded: 5, total: 10, cached: false }];
    expect(downloadProgress({ files, backend: undefined, prefs: undefined })).toEqual({ loaded: 5, total: 10 });
    expect(overallProgress({ ...base, files })).toBeCloseTo(LOAD_SHARE / 2);
    expect(overallProgress({ ...base, phase: 'detecting' })).toBe(LOAD_SHARE);
    expect(overallProgress({ ...base, phase: 'transcribing', windowsDone: 1, windowsTotal: 2 })).toBeCloseTo(LOAD_SHARE + (1 - LOAD_SHARE) / 2);
    expect(overallProgress({ ...base, phase: 'transcribing', windowsDone: 2, windowsTotal: 2 })).toBe(1);
  });
});
