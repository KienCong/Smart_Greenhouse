import numpy as np


def zscore(value, history, min_scale):

    history = np.asarray(history, dtype=float)

    mean = np.mean(history)

    std = np.std(history)

    scale = max(std, min_scale)

    score = (value - mean) / scale

    return float(score)