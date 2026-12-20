"""Use exact storage and energy bounds before measuring quality on a rank grid."""
import numpy as np
from .svd_compression import energy_rank


def recommend(shape, curve, energy, ratio, budget, psnr, ssim, measure):
    c, m, n = shape
    lo = energy_rank(curve, energy)
    hi = min(m, n, int(m*n/(ratio*(m+n+1))), int(budget*1024/(4*c*(m+n+1))))
    if hi < lo:
        raise ValueError(f"Energy needs k ≥ {lo}, but your storage and ratio limits allow k ≤ {hi}.")
    # SSIM need not be monotone. Test actual reconstructions in ascending order.
    ranks = np.unique(np.geomspace(lo, hi, min(14, hi-lo+1)).round().astype(int))
    for k in ranks:
        stats = measure(int(k))
        if (stats["psnr"] is None or stats["psnr"] >= psnr) and stats["ssim"] >= ssim:
            return int(k), len(ranks)
    raise ValueError("No sampled rank met both quality limits. Relax a limit or try a manual rank.")
