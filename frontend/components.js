// Reuse the thin SVD already computed by NumPy for this lab matrix.
function reconstructionStep(L, k) {
  const term = (i, j, t) => L.U[i][t] * L.S[t] * L.Vt[t][j];
  const build = (fn) => L.matrix.map((row, i) => row.map((_, j) => fn(i, j)));
  const before = build((i, j) => {
    let sum = 0;
    for (let t = 0; t < k - 1; t++) sum += term(i, j, t);
    return sum;
  });
  const added = build((i, j) => term(i, j, k - 1));
  const after = build((i, j) => before[i][j] + added[i][j]);
  const total = L.S.reduce((sum, s) => sum + s * s, 0);
  const remaining = L.S.slice(k).reduce((sum, s) => sum + s * s, 0);
  return {
    before,
    added,
    after,
    energy: total ? 100 * (1 - remaining / total) : 100,
    error: Math.sqrt(remaining),
  };
}

function componentSteps(L, k, row, col) {
  const { before, added, after, energy, error } = reconstructionStep(L, k);
  const level = Math.max(...[before, added, after].flat(2).map(Math.abs)) || 1;
  const m = L.matrix.length,
    n = L.matrix[0].length;
  const label = (x) =>
    Math.abs(x) < 1e-10
      ? "0"
      : Math.abs(x) < 0.001 || Math.abs(x) >= 1000
        ? x.toExponential(2)
        : String(+x.toFixed(3));
  const grid = (title, arr) => `<div class="stepMatrix">
    <h3>${title}</h3>
    <div class="matrixCells" style="--cols:${n}">
    ${arr
      .map((line, i) =>
        line
          .map((x, j) => {
            const amount = 100 * Math.sqrt(Math.abs(x) / level);
            const value = label(x);
            const hint = `${title}, row ${i + 1}, column ${j + 1}, value ${value}`;
            return `<button style="--shade:${amount.toFixed(2)}%;--tone:${x < 0 ? "#007882" : "#6741db"};color:${amount > 62 ? "white" : "#181331"}" onclick="inspectCell(${k},${i},${j})" title="${hint}" aria-label="${hint}" aria-pressed="${i === row && j === col}">${n <= 4 && value.length <= 5 ? value : ""}</button>`;
          })
          .join(""),
      )
      .join("")}
    </div>
  </div>`;
  const distance = L.matrix[row][col] - after[row][col];
  return `<div class="row between wrap"><div><h2>Reconstruction step by step</h2><p>Browse the terms of the last calculated matrix.</p></div>
    <div class="row">
      <button aria-label="Previous component" class="square" ${k == 1 ? "disabled" : ""} onclick="inspectCell(${k - 1},${row},${col})">${icon("chevron-left")}</button>
      <b>Step ${k} of ${L.S.length}</b>
      <button aria-label="Next component" class="square" ${k === L.S.length ? "disabled" : ""} onclick="inspectCell(${k + 1},${row},${col})">${icon("chevron-right")}</button>
    </div></div>
    <div class="stepGrid">${grid("Previous sum", before)}<span>+</span>${grid("Component " + k, added)}<span>=</span>${grid("New sum", after)}</div>
    <div class="row between wrap"><small>Select a cell to see its calculation. Each grid uses the same color scale.</small>
    <div class="row"><small class="swatch neg">Negative</small><small class="swatch">Zero</small><small class="swatch pos">Positive</small></div></div>
    <div class="note" id="cellEquation" aria-live="polite">
    <b>Row ${row + 1}, column ${col + 1}</b>
    <div>σ<sub>${k}</sub> × u<sub>${row + 1},${k}</sub> × Vᵀ<sub>${k},${col + 1}</sub> ≈ ${label(L.S[k - 1])} × (${label(L.U[row][k - 1])}) × (${label(L.Vt[k - 1][col])}) ≈ <b>${label(added[row][col])}</b></div>
    <div>${label(before[row][col])} + (${label(added[row][col])}) ≈ <b>${label(after[row][col])}</b> &nbsp; · &nbsp; Original ${label(L.matrix[row][col])} &nbsp; · &nbsp; Residual ${label(distance)}</div>
    </div>
    <div class="row between wrap"><div><b id="stepStats">${energy>=99.995 && k<L.rank ? "&gt;99.99" : fmt(energy)}% energy retained · ${label(error)} Frobenius error</b>
    <p>${k} × (${m} + ${n} + 1) = ${k * (m + n + 1)} factor values for ${m * n} original entries.</p></div>
    <button onclick="applyStep(${k})" ${k === L.k ? "disabled" : ""}>${k === L.k ? "Current lab rank" : "Use k = " + k + " in lab"}</button></div>`;
}
function inspectCell(k, row, col) {
  const box = $("#steps");
  const active = document.activeElement,
    label = active?.getAttribute("aria-label");
  const index = Array.from(box.querySelectorAll(".matrixCells button")).indexOf(
    active,
  );
  box.innerHTML = componentSteps(lab, k, row, col);
  if (index >= 0)
    box
      .querySelectorAll(".matrixCells button")
      [index].focus({ preventScroll: true });
  else if (label)
    box
      .querySelector('button[aria-label="' + label + '"]')
      ?.focus({ preventScroll: true });
}
function applyStep(k) {
  // The walkthrough always refers to the last submitted matrix.
  const rows = $("#matrix")
    .value.trim()
    .split(/\n|;/)
    .map((line) =>
      line
        .trim()
        .split(/[,\s]+/)
        .map(Number),
    );
  const weights = $("#coef")
    .value.trim()
    .split(/[,\s]+/)
    .map(Number);
  if (
    JSON.stringify(rows) !== JSON.stringify(lab.matrix) ||
    JSON.stringify(weights) !== JSON.stringify(lab.coefficients)
  ) {
    toast("Calculate your edited matrix first to update the walkthrough.");
    return;
  }
  $("#lk").value = k;
  calculate();
}
