/**
 * Thin a long series for drawing. Each bucket keeps its lowest and highest point (in time
 * order), so spikes and crashes survive while a 30-year chart draws ~600 points, not 8,000.
 * Short series are returned unchanged; the last point is always kept.
 */
export function downsample<T>(points: T[], value: (point: T) => number, max = 600): T[] {
  if (points.length <= max) return points;
  const buckets = Math.floor(max / 2);
  const size = points.length / buckets;
  const out: T[] = [];
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor(b * size);
    const end = Math.min(points.length, Math.floor((b + 1) * size));
    let lo = start;
    let hi = start;
    for (let i = start + 1; i < end; i++) {
      if (value(points[i]) < value(points[lo])) lo = i;
      if (value(points[i]) > value(points[hi])) hi = i;
    }
    out.push(points[Math.min(lo, hi)]);
    if (lo !== hi) out.push(points[Math.max(lo, hi)]);
  }
  const last = points[points.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

/**
 * Keep every nth row so a multi-series dataset stays under `max` rows (last row always kept)
 */
export function stride<T>(rows: T[], max = 600): T[] {
  if (rows.length <= max) return rows;
  const step = Math.ceil(rows.length / max);
  const out = rows.filter((_, index) => index % step === 0);
  if (out[out.length - 1] !== rows[rows.length - 1]) out.push(rows[rows.length - 1]);
  return out;
}
