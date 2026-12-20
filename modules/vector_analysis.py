"""Rank, column space and classroom-sized matrix experiments."""
import numpy as np


def numerical_rank(s, m, n):
    tol = s[0]*max(m, n)*np.finfo(float).eps
    return int(np.count_nonzero(s > tol))


def matrix_lab(rows, coefficients, k):
    a = np.asarray(rows, dtype=float)
    weights = np.asarray(coefficients, dtype=float)
    if (a.ndim != 2 or not 1 <= min(a.shape) <= max(a.shape) <= 8
            or weights.shape != (a.shape[1],) or not np.isfinite(a).all()
            or not np.isfinite(weights).all() or np.max(np.abs(a)) > 10000
            or np.max(np.abs(weights)) > 10000):
        raise ValueError("Use a rectangular 1–8 by 1–8 matrix and one coefficient per column. Maximum magnitude is 10,000.")
    u, s, vt = np.linalg.svd(a, full_matrices=False)
    r = numerical_rank(s, *a.shape)
    k = min(max(1, int(k)), len(s))
    approx = u[:, :k] @ np.diag(s[:k]) @ vt[:k, :]
    return dict(matrix=a.tolist(), coefficients=weights.tolist(), rank=r,
                independent=r == a.shape[1], basis=u[:, :r].tolist(),
                combo=(a @ weights).tolist(), U=u.tolist(), S=s.tolist(), Vt=vt.tolist(),
                approx=approx.tolist(), error=float(np.linalg.norm(a-approx)), k=k)
