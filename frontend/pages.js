function card(t, body) {
  return `<section class="card stack"><h2>${t}</h2>${body}</section>`;
}
function table(rows, head = []) {
  return (
    '<div class="scroller"><table>' +
    (head.length
      ? "<thead><tr>" +
        head.map((h) => "<th>" + h + "</th>").join("") +
        "</tr></thead>"
      : "") +
    "<tbody>" +
    rows
      .map(
        (r) => "<tr>" + r.map((d) => "<td>" + d + "</td>").join("") + "</tr>",
      )
      .join("") +
    "</tbody></table></div>"
  );
}
function metric(ic, color, t, v, unit, sub) {
  return `<div class="card metric" style="--c:${color}"><div class="row"><span class="ico">${icon(ic)}</span>${t}</div><div class="value">${v}<span class="unit">${unit}</span></div><small>${sub}</small></div>`;
}
function metrics() {
  return (
    '<div class="metrics">' +
    [
      metric(
        "minimize-2",
        "#7652ee",
        "Compression ratio",
        fmt(C.ratio),
        "×",
        "By scalar count",
      ),
      metric(
        "database",
        "#168fe7",
        C.byteReduction < 0 ? "Extra memory" : "Memory saved",
        fmt(Math.abs(C.byteReduction), 1),
        "%",
        "Float32 vs. raw pixels",
      ),
      metric(
        "zap",
        "#09a88f",
        "Retained energy",
        energyText(C.energy),
        "%",
        "Squared singular values",
      ),
      metric(
        "activity",
        "#ed8a28",
        "PSNR",
        fmt(C.psnr),
        "dB",
        "Peak signal-to-noise ratio",
      ),
    ].join("") +
    "</div>"
  );
}
function breakdown() {
  return `<div class="grid">${table([
    ["Raw pixels · uint8", bytes(C.raw)],
    ["SVD factors · float32", bytes(C.factors)],
    ["Scalar reduction", fmt(C.reduction) + "%"],
    ["Byte reduction", fmt(C.byteReduction) + "%"],
    ["Exported PNG", bytes(C.pngSize)],
  ])}${table([
    ["SSIM", fmt(C.ssim, 4)],
    ["Mean squared error", fmt(C.mse)],
    ["Reconstruction & metrics", fmt(C.time * 1000, 1) + " ms"],
    ["JPEG · quality 92", bytes(C.jpegSize)],
  ])}</div><div class="row between wrap"><p>Scalar counts, array memory and encoded file sizes measure different things.</p><button onclick="recommend()" class="link">${icon("sparkles")} Recommend a rank</button></div>`;
}
