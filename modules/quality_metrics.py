import math
import numpy as np
from skimage.metrics import structural_similarity


def quality(a, b):
    mse = float(np.mean((a.astype(float) - b)**2))
    side = min(a.shape[1:])
    win = min(7, side if side % 2 else side-1)
    if win >= 3:
        score = float(structural_similarity(a, b, channel_axis=0, data_range=255, win_size=win))
    else:
        # No 3x3 window fits. Use one population-moment window per channel.
        x, y = a.astype(float).reshape(len(a), -1), b.astype(float).reshape(len(a), -1)
        p, q = x.mean(1), y.mean(1)
        cov = (x*y).mean(1)-p*q
        c, d = 2.55**2, 7.65**2
        score = float(np.mean((2*p*q+c)*(2*cov+d)/((p*p+q*q+c)*(x.var(1)+y.var(1)+d))))
    return dict(mse=mse, psnr=10*math.log10(255**2/mse) if mse else None, ssim=score)


def storage(a, k):
    c, m, n = a.shape
    count = c*k*(m+n+1)
    size = count*np.dtype("float32").itemsize
    return dict(raw=a.nbytes, count=count, factors=size, ratio=a.size/count,
                reduction=100*(1-count/a.size), byteReduction=100*(1-size/a.nbytes))
