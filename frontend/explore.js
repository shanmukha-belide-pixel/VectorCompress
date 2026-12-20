function chart(t, id) {
  return card(t, `<div class="plot" id="${id}"></div>`);
}
function visualizer() {
  const m = I.h,
    n = I.w,
    l = I.limit;
  return (
    channels() +
    card(
      "Follow a pixel through the calculation",
      `<div class="row between wrap"><p class="grow">Use the upper-left ${I.pixels[channel].length} × ${I.pixels[channel][0].length} block of the ${I.channels===1?'grayscale':['red','green','blue'][channel]} channel as a small, independent matrix. Inspect one component at a time in the lab.</p><button onclick="studyBlock()">${icon("grid-3x3")} Explore pixel block</button></div>`,
    ) +
    card(
      "Thin singular value decomposition",
      `<div class="formula">A = U Σ Vᵀ</div><p>Each of the ${I.channels} channel matrices is decomposed independently. The first r = ${I.ranks[channel]} columns of U and V form orthonormal bases of the column and row spaces. A larger singular value gives its pattern more weight.</p>` +
        table(
          [
            ["A", m + " × " + n, "Pixel intensities"],
            ["U", m + " × " + l, "Left singular vectors"],
            ["Σ", l + " × " + l, "Singular values on the diagonal"],
            ["Vᵀ", l + " × " + n, "Right singular vectors as rows"],
          ],
          ["Matrix", "Shape", "Role"],
        ),
    ) +
    controls() +
    `<div class="grid">${chart("Singular values · selected channel", "singular") + chart("Cumulative energy · all channels (%)", "energy")}</div>` +
    card(
      "Building the approximation",
      `<p>Keep the first ${C.k} weighted outer products in each channel. In exact arithmetic this minimizes squared error among matrices of rank at most ${C.k}. Rounding and clipping may alter pixel rank.</p><pre>A_k = U[:, :k] @ np.diag(S[:k]) @ Vt[:k, :]
image = np.rint(np.clip(A_k, 0, 255)).astype(np.uint8)</pre><h3>Leading entries of U</h3>${mat(I.basis[channel])}<h3>First singular values</h3>${mat([I.singular[channel].slice(0, 8)], 2)}<h3>Leading entries of Vᵀ</h3>${mat(I.right[channel])}`,
    )
  );
}
function analytics() {
  const stats =
    metrics() +
    card(
      "Storage and image quality",
      breakdown() +
        `<div class="note">${esc(I.name)} · ${I.original.join(" × ")} input pixels (${bytes(I.fileSize)}) · ${I.w} × ${I.h} working pixels · channel ranks ${I.ranks.join(", ")} · k = ${C.k} · SVD lookup or computation ${fmt(I.svdTime * 1000, 1)} ms. Timings exclude image encoding. Previously calculated quality values are reused.</div>`,
    );
  if (!comparison)
    return (
      stats +
      card(
        "Rank comparison",
        `<p>Compare quality and memory at several ranks.</p><div id="retryComparison" hidden><button onclick="send('compare',{},'Measuring ranks…')">Retry comparison</button></div>`,
      )
    );
  const r = comparison.rows;
  return (
    stats +
    `<div class="grid">${chart("Scalar compression ratio vs. rank", "ratio") + chart("Storage in bytes", "storage") + chart("PSNR vs. rank (dB)", "psnr") + chart("SSIM vs. rank", "ssim") + chart("Reconstruction MSE vs. rank", "mse") + chart("Cumulative energy (%)", "energy")}</div>` +
    card(
      "Rank comparison",
      table(
        r.map((x) => [
          x.k,
          fmt(x.energy) + "%",
          fmt(x.ratio) + "×",
          bytes(x.factors),
          fmt(x.mse),
          fmt(x.psnr),
          fmt(x.ssim, 4),
        ]),
        ["k", "Energy", "Ratio", "Factors", "MSE", "PSNR (dB)", "SSIM"],
      ) +
        `<p>Perfect reconstructions have infinite PSNR and appear only in the table. SSIM uses a local window up to 7 × 7. For dimensions below 3 it uses a single global window per channel.</p><button onclick="exportCsv()">${icon("download")} Download CSV</button>`,
    ) +
    card(
      "Reconstruction gallery",
      `<p>Select any preview to inspect it in the studio.</p><div class="gallery">${comparison.gallery.map((x) => `<button onclick="page=1;topOfPage();changeRank(${x.k})"><img alt="Rank ${x.k}" src="${png(x.img)}">k = ${x.k} · SSIM ${fmt(r.find((y) => y.k === x.k).ssim, 3)}</button>`).join("")}</div>`,
    )
  );
}
let plotLoader;
function plot(id, data, layout = {}) {
  if (!plotLoader)
    plotLoader = new Promise((resolve, reject) => {
      let s = document.createElement("script");
      s.src = "plotly.min.js";
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  const el = $("#" + id);
  if (!el) return;
  // Plotly consumes touch drags, including vertical swipes intended for the page.
  // Touch users can explicitly enable its pan/rotate and zoom gestures per chart.
  const control = document.createElement("button");
  control.className = "chartTouch";
  control.setAttribute("aria-controls", id);
  const setGestureMode = (active) => {
    control.setAttribute("aria-pressed", String(active));
    el.classList.toggle("interactive", active);
    control.innerHTML = active
      ? icon("check")+" Resume page scrolling"
      : icon("move")+" Interact with chart";
  };
  setGestureMode(false);
  control.onclick = () => setGestureMode(!el.classList.contains("interactive"));
  el.before(control);
  plotLoader
    .then(() => {
      if (!el.isConnected) return;
      let css = getComputedStyle(document.body),
        axis = { gridcolor: css.getPropertyValue("--line"), zeroline: false };
      const get = key => css.getPropertyValue(key).trim();
      const isDark = document.body.classList.contains('dark');
      const tuned = structuredClone(layout);
      if (id==="span"){
        tuned.plot_bgcolor=get("--hover");
        for (const axes of [tuned, tuned.scene]) {
          if (!axes) continue;
          for (const axis of ["xaxis","yaxis","zaxis"]) if(axes[axis]) Object.assign(axes[axis],{
            gridcolor:get("--line"),zerolinecolor:get("--sub"),color:get("--muted"),
            backgroundcolor:get("--paper")
          });
        }
      }
      if(isDark) data = data.map(t=>{
        const c = t.line?.color;
        if(typeof c!=="string" || !c.startsWith("#"))return t;
        const color = ["#6849ee","#7356ed","#7153ed","#7553ed","#8451ff"].includes(c)?"#a790ff":c;
        return {...t,line:{...t.line,color}};
      });
      return Plotly.newPlot(
        el,
        data,
        {
          margin: { l: 58, r: 15, t: 10, b: 54 },
          font: {
            family: "Inter",
            color: css.getPropertyValue("--sub"),
            size: 11,
          },
          paper_bgcolor: "transparent",
          plot_bgcolor: "transparent",
          xaxis: { ...axis, title: { text: "Rank k" } },
          yaxis: axis,
          legend: { orientation: "h" },
          hoverlabel:{bgcolor:get("--paper"),bordercolor:get("--line"),font:{color:get("--ink"),family:"Inter"}},
          ...tuned,
        },
        {
          responsive: true,
          displaylogo: false,
          displayModeBar: "hover",
          scrollZoom: false,
        },
      );
    })
    .catch(() => {
      control.remove();
      el.textContent = "Chart failed to load.";
    });
}
function curve(id, ys, color, xs) {
  if (!ys.some((x) => x !== null)) {
    $("#" + id).textContent = "Every reconstruction is exact. PSNR = ∞.";
    return;
  }
  plot(
    id,
    [
      {
        x: xs || ys.map((_, i) => i + 1),
        y: ys,
        type: "scatter",
        mode: xs || ys.length===1 ? "lines+markers" : "lines",
        line: { color, width: 2.5 },
        fill: "tozeroy",
        fillcolor: color + "13",
        hovertemplate: "k = %{x}<br>%{y:.4f}<extra></extra>",
      },
    ],
    {
      shapes: [
        {
          type: "line",
          x0: C.k,
          x1: C.k,
          y0: 0,
          y1: 1,
          yref: "paper",
          line: { color: "#9485ab", dash: "dot", width: 1.5 },
        },
      ],
    },
  );
}
function initPage() {
  if (page === 3) {
    curve("singular", I.singular[channel], "#7356ed");
    curve("energy", I.energy, "#15adac");
  }
  if (page === 4) {
    if (!comparison) {
      send("compare", {}, "Measuring rank comparisons…");
      return;
    }
    let rows = comparison.rows;
    ["ratio", "psnr", "ssim", "mse"].forEach((id, i) =>
      curve(
        id,
        rows.map((x) => x[id]),
        ["#7553ed", "#347fea", "#14aca3", "#ec8b32"][i],
        rows.map((x) => x.k),
      ),
    );
    curve("energy", I.energy, "#7153ed");
    plot(
      "storage",
      [
        {
          type: "bar",
          x: ["Raw", "Factors", "PNG", "JPEG"],
          y: [C.raw, C.factors, C.pngSize, C.jpegSize],
          marker: { color: ["#8192be", "#7553ed", "#22b6bd", "#5183ef"] },
        },
      ],
      { xaxis: {} },
    );
  }
  if (page === 5) {
    if (!lab) example(0);
    else if (span) plot("span", span[0], span[1]);
  }
}
const examples = [
  [
    [2, 1],
    [1, 3],
  ],
  [
    [1, 0, 1],
    [0, 1, 1],
    [1, 1, 2],
  ],
  [
    [100, 20, 0],
    [20, 100, 0],
    [0, 0, 30],
  ],
];
function example(i) {
  let matrix = examples[i];
  send("lab", {
    matrix,
    coeff: matrix[0].map((_, j) => (j === 1 ? -0.5 : 1)),
    k: 1,
  });
}
function studyBlock(selected) {
  page = 5;
  topOfPage();
  const matrix = selected || I.pixels[channel];
  send("lab", {matrix, coeff:matrix[0].map((_,j)=>j===0?1:0), k:1});
}
function calculate() {
  try {
    const parse = (t) =>
      t
        .trim()
        .split(/[,\s]+/)
        .map((v) => {
          if (!v || !Number.isFinite(+v)) throw Error();
          return +v;
        });
    const matrix = $("#matrix").value.trim().split(/\n|;/).map(parse),
      coeff = parse($("#coef").value),
      k = +$("#lk").value;
    if (
      !matrix.length ||
      matrix.some((v) => v.length !== coeff.length) ||
      !Number.isInteger(k) ||
      k < 1 ||
      k > Math.min(matrix.length, coeff.length)
    )
      throw Error();
    send("lab", { matrix, coeff, k });
  } catch (e) {
    toast(
      "Enter equal-length numeric rows, one coefficient per column and a valid rank.",
    );
  }
}
function learning() {
  if (!lab) return "<p>Preparing vector examples…</p>";
  const L = lab,
    m = L.matrix.length,
    n = L.matrix[0].length,
    r = L.rank;
  const kind =
    r === 0
      ? "the origin"
      : r === m
        ? "the whole ambient space"
        : r === 1
          ? "a line through zero"
          : r === 2
            ? "a plane through zero"
            : "a " + r + "-dimensional subspace";
  return `<div class="row wrap">${["2D vectors", "3D plane", "3 × 3 image"].map((t, i) => `<button onclick="example(${i})">${t}</button>`).join("")}<button onclick="studyBlock()">${icon('grid-3x3')} Image pixels</button><button class="link" onclick="exportMath()">${icon("download")} Results JSON</button></div><div class="grid">
 ${card("Enter column vectors", `<p>Each column is a vector. Enter one row per line, up to 8 × 8.</p><label><span>Matrix A</span><textarea id="matrix">${L.matrix.map((row) => row.join("  ")).join("\n")}</textarea></label><label><span>Coefficients, one per column</span><input id="coef" value="${L.coefficients.join(", ")}"></label><label><span>Approximation rank k</span><input type="number" id="lk" min="1" max="8" value="${L.k}"></label><button class="primary" onclick="calculate()">${icon("calculator")} Calculate</button>`)}
 ${card("Span and linear combination", (span ? '<div id="span" class="plot"></div>' : `<p>Use two or three rows for a spatial plot. For this matrix, each column belongs to ℝ<sup>${m}</sup>. The first ${r} left singular vectors form a basis for the column space.</p><h3>Singular values</h3>${mat([L.S],3)}<h3>Weighted sum Ax</h3>${mat(L.combo.map(x=>[x]),3)}`) + `<div class="note">Rank <b>${r}</b> · ${L.independent ? "Independent" : "Dependent"} columns · Span dimension <b>${r}</b></div><p>The span is ${kind} in ℝ<sup>${m}</sup>. ${span?'The weighted sum Ax is [' + L.combo.map((x) => +fmt(x, 4)).join(", ") + ']ᵀ.':''}</p>`)}
 </div><section class="card stack" id="steps">${componentSteps(L,L.k,0,0)}</section>${card("From vectors to a smaller basis", `<h3>1. Find an orthonormal basis of the span</h3>${r ? mat(L.basis) : "<p>Empty basis</p>"}<h3>2. Factor A into U, diagonal values and Vᵀ</h3><div class="grid">${mat(L.U)}${mat(L.Vt)}</div><p>Diagonal of Σ</p>${mat([L.S])}<h3>3. Add the first ${L.k} weighted outer products</h3>${mat(L.approx)}<p>Frobenius error ‖A − Aₖ‖ = ${fmt(L.error, 5)}. Original values = ${m * n}. Factor values = ${L.k} × (${m} + ${n} + 1) = ${L.k * (m + n + 1)}. The math lab keeps real entries without clipping.</p>`)}${concepts()}`;
}
function concepts() {
  const lessons = [
    [
      "What is a vector space?",
      "Real m × n matrices form a vector space under entrywise addition and real scalar multiplication. Addition is closed, commutative and associative, with a zero matrix and additive inverses. Scalar multiplication is closed, associative with scalar products, distributes over both additions and has identity 1. These properties hold entry by entry because real numbers satisfy them.",
    ],
    [
      "Are valid pixels a vector space?",
      "No. Doubling an entry of 180 gives 360. Its additive inverse is −180. Neither is a valid 8-bit intensity. Perform the algebra over real numbers and clip only for display.",
    ],
    [
      "What makes a subspace?",
      "A subset must contain zero and be closed under linear combinations. For example, the span of image columns is a subspace because sums and multiples of column combinations are still combinations.",
    ],
    [
      "How do span and independence differ?",
      "The span contains all weighted sums. Independence means that only all-zero weights produce zero. If v₃ = v₁ + v₂, the weights (1, 1, −1) show dependence. Removing v₃ leaves the span unchanged.",
    ],
    [
      "How do basis, dimension and rank connect?",
      "A basis is independent and spans the space. Its size is the dimension. Column-space dimension is matrix rank, equal to row-space dimension. A complete real image space has dimension mn, while each column lives in dimension m.",
    ],
    [
      "What does basis reduction discard?",
      "Removing redundant columns can preserve a span exactly. Retaining only k significant singular directions when k is below rank deliberately changes the span. The squared Frobenius error before display conversion is the sum of the discarded squared singular values.",
    ],
  ];
  return card(
    "Vector spaces, basis and dimension",
    lessons
      .map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`)
      .join(""),
  );
}
function about() {
  return (
    card(
      "Efficient Image Compression Using Vector Spaces, Basis Reduction and Singular Value Decomposition with Python",
      `<p>VectorCompress · Compressing Images Through the Power of Linear Algebra</p><p>Explore a photograph as matrices, choose a low-dimensional representation, and measure how much information remains. All calculations run in a local Python session.</p><div class="formula">A ≈ Uₖ Σₖ Vₖᵀ</div><p>Streamlit connects the interface to NumPy and Pillow. Scikit-image measures structural similarity. Plotly draws interactive graphs, Pandas builds comparison data, and Matplotlib creates the downloadable error profile.</p><p>Image channels use separate decompositions with a shared k. Presets are fixed proportions. Recommendations test explicit numerical constraints. A reconstruction saved as JPEG introduces another lossy encoding step.</p><button class="primary" onclick="go(5)">Explore the learning lab</button>`,
      ) + card("Project materials",`<div class="row wrap"><a class="btn" href="study/Project-report.html" target="_blank" rel="noopener">${icon("file-text")} Academic project report</a><a class="btn" href="study/Presentation-and-viva.html" target="_blank" rel="noopener">${icon("graduation-cap")} Presentation and viva</a></div>`) + concepts()
  );
}
function report(profile) {
  const html = `<!doctype html><meta charset="utf-8"><title>VectorCompress analysis</title><style>body{font:16px/1.6 system-ui;max-width:900px;margin:4% auto;padding:16px;color:#191c37}img{width:48%;vertical-align:middle}h1,h2{color:#5936c5}table{width:100%;border-collapse:collapse}td{border-bottom:1px solid #ddd;padding:7px}td+td{text-align:right}button{display:none}</style><h1>VectorCompress · Analysis report</h1><h2>${esc(I.name)}</h2><p>Input ${I.original.join(" × ")} px, ${I.fileSize} bytes. Working resolution ${I.w} × ${I.h} px, ${I.channels} channel(s). Matrix ranks ${I.ranks.join(", ")}. SVD or cache retrieval ${fmt(I.svdTime * 1000)} ms.</p><img alt="Original" src="${png(I.source)}"> <img alt="Reconstructed" src="${png(C.preview)}"><p>Reference (left) and reconstruction (right). Mode ${C.mode}, k = ${C.k}. ${esc(C.explanation)}</p>${table(
    [
      ["Energy retained", fmt(C.energy, 4) + "%"],
      ["Original scalar count", C.raw],
      ["Factor count", C.count],
      ["Scalar ratio", fmt(C.ratio) + "×"],
      ["Scalar reduction", fmt(C.reduction) + "%"],
      ["Factor bytes", C.factors],
      ["PNG bytes", C.pngSize],
      ["JPEG bytes", C.jpegSize],
    ],
  )}${breakdown()}<h2>Absolute error by column</h2><img style="width:100%" src="data:image/png;base64,${profile}"><p>Energy sums squared singular values across channels. Quality uses clipped and rounded pixels before JPEG encoding. Times exclude encoding and may use cached metrics.</p>`;
  download("VectorCompress-report.html", html);
}
