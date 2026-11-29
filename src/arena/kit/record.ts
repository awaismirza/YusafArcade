// Times and stroke counts both reward the lowest positive result.
export function courseRecord(key: string, result?: number): number | null {
  try {
    const id = `yusaf-course-${key}`;
    const stored = Number(localStorage.getItem(id));
    const previous = Number.isFinite(stored) && stored > 0 ? stored : null;
    if (result !== undefined && Number.isFinite(result) && result > 0 && (previous === null || result < previous)) {
      localStorage.setItem(id, String(result));
      return result;
    }
    return previous;
  } catch {
    return null;
  }
}
