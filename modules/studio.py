"""Session model. Each image reuses its thin SVD and measured rank results."""
import base64
from time import perf_counter
import numpy as np
from .image_processing import read_image, encode
from .svd_compression import truncate, reconstruct, energies, presets, pack, energy_rank
from .quality_metrics import quality, storage
from .vector_analysis import numerical_rank, matrix_lab
from .recommendation import recommend
from .visualization import span_figure, error_plot


def b64(data):
    return base64.b64encode(data).decode("ascii")


class Studio:
    def __init__(self, data, name, cached_svd):
        self.a, original, restored = read_image(data, name)
        c, m, n = self.a.shape
        start = perf_counter()
        self.f = cached_svd(self.a)
        elapsed = perf_counter()-start
        self.curve = energies(self.f[1])
        self.limit = len(self.curve)
        self.stats = {}
        self.info = dict(name=name[:120], original=original, fileSize=len(data),
                         restored=restored, w=n, h=m, channels=c, limit=self.limit,
                         source=b64(encode(self.a)), svdTime=elapsed,
                         presets=presets(self.limit), energy=(100*self.curve).tolist(),
                         ranks=[numerical_rank(s, m, n) for s in self.f[1]],
                         singular=self.f[1].tolist(),
                         pixels=self.a[:, :7, :8].tolist(),
                         basis=self.f[0][:, :7, :6].tolist(),
                         right=self.f[2][:, :6, :8].tolist())
        self.select("Manual" if restored else "Balanced", self.limit)

    def measure(self, k, image=None):
        if k not in self.stats:
            if image is None:
                image = reconstruct(truncate(self.f, k))
            self.stats[k] = dict(k=k, energy=float(100*self.curve[k-1]),
                                 **quality(self.a, image), **storage(self.a, k))
        return self.stats[k]

    def select(self, mode, k, target=95, explanation=""):
        if mode in self.info["presets"]:
            k = self.info["presets"][mode]
        elif mode == "Auto energy":
            k = energy_rank(self.curve, target)
        start = perf_counter()
        compact = truncate(self.f, k)
        image = reconstruct(compact)
        stats = self.measure(k, image)
        elapsed = perf_counter()-start
        png, jpeg = encode(image), encode(image, "JPEG")
        self.k, self.b, self.jpeg = k, image, jpeg
        self.current = dict(**stats, mode=mode, target=target, explanation=explanation,
                            pngSize=len(png), jpegSize=len(jpeg), preview=b64(png), time=elapsed)

    def compare(self):
        import pandas as pd
        ranks = sorted(set([1, self.limit, self.k] +
                           [max(1, round(self.limit*x)) for x in (.01, .03, .06, .1, .2, .33, .5)]))
        rows = [self.measure(k) for k in ranks]
        table = pd.DataFrame(rows).rename(columns={"ratio":"scalar_ratio", "count":"factor_scalars",
                "factors":"factor_bytes", "raw":"raw_bytes", "reduction":"scalar_reduction_pct",
                "byteReduction":"byte_reduction_pct", "energy":"energy_pct", "psnr":"PSNR_dB"})
        gallery = [dict(k=k, img=b64(encode(reconstruct(truncate(self.f, k)), size=360)))
                   for k in ranks]
        return dict(rows=rows, csv=table.to_csv(index=False, na_rep="inf"), gallery=gallery)

    def dispatch(self, req):
        action = req["action"]
        if action == "rank":
            self.select(req["mode"], req["k"], req["target"])
        elif action == "recommend":
            values = [float(req[key]) for key in ("energy","ratio","budget","psnr","ssim")]
            if not all(np.isfinite(values)) or min(values[:3]) <= 0:
                raise ValueError("Enter positive energy, ratio and storage targets.")
            k, total = recommend(self.a.shape, self.curve, *values, self.measure)
            e, r, b, p, s = values
            self.select("Recommended", k, explanation=(
                f"k = {k} is the first match on a grid of {total} feasible ranks. "
                f"Energy ≥ {e:g}%, scalar ratio ≥ {r:g}×, factors ≤ {b:g} KiB, "
                f"PSNR ≥ {p:g} dB and SSIM ≥ {s:g}."))
        elif action == "compare":
            return self.compare()
        elif action == "lab":
            lab = matrix_lab(req["matrix"], req["coeff"], req["k"])
            return dict(lab=lab, plot=span_figure(lab))
        elif action == "report":
            return dict(profile=error_plot(self.a, self.b))
        elif action == "jpg":
            return dict(file=b64(self.jpeg))
        elif action == "npz":
            return dict(file=b64(pack(truncate(self.f, self.k))))
        elif action == "basis":
            i = int(req["channel"])
            out = __import__("io").StringIO()
            np.savetxt(out, self.f[0][i, :, :self.info["ranks"][i]], delimiter=",")
            return dict(text=out.getvalue())
        return {}
