"""Score a new sensor value against its FIFO history before adding the value."""

from statistics import mean, median, stdev

ZSCORE_THRESHOLD = 3.0
MODIFIED_ZSCORE_THRESHOLD = 3.5


def zscore(value, history):
    """Return the signed sample Z-score, or None if it is undefined."""
    samples = tuple(history)
    if len(samples) < 2:
        return None
    scale = stdev(samples)  # Sample standard deviation, denominator n - 1.
    if scale == 0:
        return None
    return (value - mean(samples)) / scale


def modified_zscore(value, history):
    """Return the signed modified Z-score using the unscaled median absolute deviation."""
    samples = tuple(history)
    if not samples:
        return None
    center = median(samples)
    mad = median(abs(sample - center) for sample in samples)
    if mad == 0:
        return None
    return 0.6745 * (value - center) / mad
