"""Arrays are channel-first inside the numerical pipeline."""
from io import BytesIO
from zipfile import ZipFile
import numpy as np


def decompose(a):
    """A thin SVD for each channel, with descending singular values."""
    factors = []
    for A in a.astype(np.float64):
        U, S, Vt = np.linalg.svd(A, full_matrices=False)
        factors.append((U, S, Vt))
    return tuple(np.stack(x) for x in zip(*factors))


def truncate(factors, k):
    u, s, vt = factors
    if not isinstance(k, (int, np.integer)) or not 1 <= k <= s.shape[-1]:
        raise ValueError("Rank must be an integer within the slider limits.")
    # Copy compact slices so the exported data and preview use identical precision.
    return tuple(np.ascontiguousarray(x, dtype=np.float32)
                 for x in (u[:, :, :k], s[:, :k], vt[:, :k]))


def reconstruct(compact):
    u, s, vt = compact
    # Scaling columns of U is equivalent to U @ diag(S), without the zeros.
    x = (u.astype(float) * s[:, None, :]) @ vt.astype(float)
    return np.rint(np.clip(x, 0, 255)).astype(np.uint8)


def energies(s):
    power = np.cumsum(np.sum(s.astype(float)**2, axis=0))
    # The zero signal has no residual at any rank.
    return power / power[-1] if power[-1] else np.ones_like(power)


def energy_rank(curve, percent):
    if not 0 < percent <= 100:
        raise ValueError("Energy must be above 0 and at most 100%.")
    return min(len(curve), int(np.searchsorted(curve, percent/100)) + 1)


def presets(limit):
    return {"Maximum compression": 1, "Balanced": max(1, round(limit/10)),
            "High quality": max(1, round(limit/3))}


def pack(compact):
    out = BytesIO()
    np.savez_compressed(out, U=compact[0], S=compact[1], Vt=compact[2])
    return out.getvalue()


def unpack(data):
    """Check archive structure, headers and bounds before allocating any arrays."""
    names = ["U.npy", "S.npy", "Vt.npy"]
    arrays = []
    with ZipFile(BytesIO(data)) as archive:
        if sorted(archive.namelist()) != sorted(names) or sum(x.file_size for x in archive.infolist()) > 26_000_000:
            raise ValueError("Expected a VectorCompress NPZ containing U, S and Vt.")
        for name in names:
            buf = BytesIO(archive.read(name))
            fmt = np.lib.format
            if fmt.read_magic(buf) != (1, 0):
                raise ValueError("Unsupported factor archive version.")
            shape, order, dtype = fmt.read_array_header_1_0(buf)
            if dtype != np.dtype('float32') or len(shape) not in (2, 3) or order or any(
                    x < 1 or x > 1024 for x in shape) or shape[0] not in (1, 3):
                raise ValueError("Invalid factor type or dimensions.")
            arr = np.frombuffer(buf.read(), dtype=dtype).reshape(shape)
            if not np.isfinite(arr).all() or np.max(np.abs(arr)) > 300_000:
                raise ValueError("Invalid factor values.")
            arrays.append(arr)
    u, s, v = arrays
    c, m, k = u.shape
    if s.shape != (c, k) or v.shape[:2] != (c, k) or v.ndim != 3 or k > min(m, v.shape[2]):
        raise ValueError("Incompatible factor shapes.")
    return arrays
