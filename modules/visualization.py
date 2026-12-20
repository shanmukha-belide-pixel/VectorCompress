"""Build interactive figures for custom spans and a printable error profile."""
import base64
from io import BytesIO
import json
import numpy as np


def span_figure(result):
    import plotly.graph_objects as go
    a = np.array(result["matrix"])
    dim, n = a.shape
    if dim not in (2, 3):
        return None
    basis = np.array(result["basis"])
    r = result["rank"]
    scale = max(1., abs(a).max(), max(map(abs, result["combo"]))) * 1.25
    fig = go.Figure()
    colors = ["#6849ee", "#0ba9bd", "#ec8243", "#cf51ba"]
    if r == 1:
        line = basis[:, :1] * [-2*scale, 2*scale]
        cls = go.Scatter if dim == 2 else go.Scatter3d
        fig.add_trace(cls(x=line[0].tolist(), y=line[1].tolist(), name="Span",
                          line=dict(dash="dot", color="#9380fa"), mode="lines",
                          **({"z": line[2].tolist()} if dim == 3 else {})))
    if dim == 3 and r == 2:
        grid = np.array([[-1, -1, 1, 1], [-1, 1, 1, -1]]) * scale
        x, y, z = (basis @ grid).tolist()
        fig.add_mesh3d(x=x, y=y, z=z, i=[0, 0], j=[1, 2], k=[2, 3],
                       opacity=.24, color="#8451ff", name="Span")
    for i, v in enumerate([*a.T.tolist(), result["combo"]]):
        color = colors[i%4] if i < n else "#16b277"
        opts = dict(x=[0, v[0]], y=[0, v[1]], name=f"v{i+1}" if i < n else "Sum",
                    mode="lines+markers", line=dict(width=4, color=color))
        if dim == 3:
            fig.add_scatter3d(z=[0, v[2]], marker=dict(size=3), **opts)
        else:
            fig.add_scatter(marker=dict(symbol="arrow", angleref="previous", size=13), **opts)
    axis = dict(range=[-scale, scale], gridcolor="#d9dced", zerolinecolor="#888ca6")
    fig.update_layout(xaxis=axis, yaxis=dict(**axis, scaleanchor="x"),
                      plot_bgcolor="#e5e1ff" if r == dim else "#f6f7fb",
                      scene=dict(xaxis=axis, yaxis=axis, zaxis=axis, aspectmode="cube"))
    return json.loads(fig.to_json())["data"], {k:v for k,v in json.loads(fig.to_json())["layout"].items() if k != "template"}


def error_plot(a, b):
    from matplotlib.figure import Figure
    fig = Figure(figsize=(8, 2.4), tight_layout=True)
    ax = fig.subplots()
    ax.plot(np.abs(a.astype(float)-b).mean(axis=(0, 1)), color="#6747e6", lw=1.1)
    ax.set(xlabel="Column index", ylabel="Mean absolute error", ylim=(0, None))
    ax.grid(alpha=.18)
    buf = BytesIO()
    fig.savefig(buf, format="png")
    return base64.b64encode(buf.getvalue()).decode()
