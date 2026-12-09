/** Check values before a Float32 upload. Call behind import.meta.env.DEV in frame code. */
export function assertGpu(label: string, values: ArrayLike<number>, min = -Infinity, max = Infinity): void {
  for (let i = 0; i < values.length; i++) {
    const value = values[i]!;
    if (!Number.isFinite(Math.fround(value)) || value < min || value > max) {
      throw new Error(`${label}[${i}] = ${value}, expected a finite GPU value in [${min}, ${max}]`);
    }
  }
}
