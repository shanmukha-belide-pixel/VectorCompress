# VectorCompress

**Compressing Images Through the Power of Linear Algebra**

A local, seven-page Streamlit project about vector spaces, rank and truncated SVD. Home opens with an interactive image divider, a rank slider and a link to the Compression Studio. The sample and all interface assets are included. The website makes no requests to paid services.

## Start the local website

Extract the entire ZIP. On Windows with Python 3.11 or 3.12 installed, double-click **Start VectorCompress.cmd**. The launcher sets up a local environment, installs the required packages on the first run and opens [VectorCompress](http://127.0.0.1:8531/). Keep the terminal open during play. Press Ctrl+C to stop the app.

For manual setup, open PowerShell inside `image_compression_project` and run the following commands.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m streamlit run app.py --server.port=8521
```

Open [VectorCompress](http://127.0.0.1:8521/) and keep the terminal open for the demonstration. Press Ctrl+C there to stop the server.

## Pixel Challenge

Each match has ten different questions. Choose the image that fits the prompt before the 15-second timer runs out. Some rounds ask you to compare details in two crops. Others compare full images reconstructed with different amounts of SVD data.

The optional standalone server uses `vercel_server.py` and `Dockerfile.vercel`. It generates QR links on the website's own domain. Its live rooms need one persistent server process. Restarting the process clears rooms, and scores on temporary storage can disappear during deployment. Use the local launcher for a classroom demo if the hosting platform runs multiple independent copies.

## Classroom demonstration

1. Open **Watch demo** on Home. At rank 1, the landscape is almost unrecognizable even though it retains about 90% of its energy. Explain how the first pattern captures broad brightness and color.
2. Open **Studio**, enter 153 in the rank field and press Enter. Select **Inspect detail** to see the edge of the red canoe. Repeat at 305. Ask why the images look so similar even though thousands of pixels changed.
3. Compare the **Extra memory** card with **Compression ratio**. Each float32 factor value takes four bytes. Reducing the number of values can still increase memory use.
4. Choose **Class game → Host live game**. Project the QR code, invite phones on mobile data or any Wi-Fi and select **Start together** once the names appear.

## Project map

| Path | Purpose |
| --- | --- |
| app.py | Streamlit entry point, session events and SVD cache |
| VectorCompress.pyw | Optional Windows shortcut for the local application |
| frontend/ | Local HTML, CSS, JavaScript, icons, font and Plotly bundle |
| modules/live.py | Local host controls, QR invitations and timed matches |
| modules/online.py | Temporary HTTPS player link and connection check |
| modules/league.py | Picture selection, scoring and persistent class records |
| modules/studio.py | Session model, caching of quality results, comparisons and exports |
| modules/image_processing.py | Orientation, alpha compositing, grayscale/RGB handling, resampling and encoding |
| modules/svd_compression.py | Thin SVD, truncation, retained energy and validated NPZ interchange |
| modules/vector_analysis.py | Rank tolerance, span, basis and custom matrix calculations |
| modules/quality_metrics.py | Storage, MSE, PSNR and SSIM |
| modules/recommendation.py | Storage constraints and sampled quality search |
| modules/visualization.py | Plotly spans and Matplotlib report plots |
| tests/ | Numerical tests and optional Chrome integration checks using Playwright |
| docs/ | Architecture, measured validation and sample comparison data |
| frontend/study/ | Academic report, presentation outline and viva materials linked from About the Project |
| assets/ | Synthetic sample and its generation prompt |

## Using the dashboard

**Pixel comparison.** In the studio, choose Inspect detail. Compare the same crop from the original and compressed PNGs. Click the map to move the crop. The multiplier enhances only the absolute difference panel. Counts refer to pixels where any channel differs at the working resolution.

**Class challenge.** Select **Class game → Host live game**. Keep the laptop awake, online and running VectorCompress. When **Mobile data + Wi-Fi** appears, share the displayed QR or **Copy link**. Phones can use mobile data or a different network. Anyone with the temporary link can see the current roster and scores. Use nicknames. Press **End room** to stop sharing. Choose **Same Wi-Fi only** for local play without Cloudflare, or **Start solo game** for one device.

On Windows x64, the first online launch uses an installed cloudflared client or downloads the pinned official version into .local and checks its SHA-256 digest before running it. On other platforms, install cloudflared first. Only the player service is shared through the [Cloudflare Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/). The Studio and host controls stay on the laptop. The demo link changes when a new tunnel starts.

Each match uses 10 distinct pairs from 15 scenes. Highest score wins, with faster total answering time breaking ties. Live standings update automatically. The best score per nickname and class code stays on the host in .local/scores.sqlite3. No player records ship in the ZIP. See [Classroom setup and picture credits](docs/Challenge.md) for network tips, timing and photo sources.

**Appearance.** Use the moon or sun in the header to switch themes. The browser remembers the preference when local storage is available. The theme is stored in the browser. The class leaderboard is saved separately on the host. The custom vector logo is in frontend/mark.svg and the tab icon is in assets/app-icon.png.

**Studio.** Upload a PNG, a JPEG or an exported NPZ. The upload dialog also restores the sample. Adjust the slider, type a rank, or pick a preset. The slider applies on release. Expand the preview to magnify the same point on both images. The difference view multiplies absolute pixel error by four for visibility.

**Analyzer and visualizer.** Change channels to inspect pixel rows and columns, matrix rank, bases, factor shapes and spectra. Basis CSV includes all left singular vectors corresponding to numerically nonzero singular values.

**Pixel inspector.** Click or drag on the working image to choose a block of up to 6 × 6 pixels. The marker shows its location. Arrow keys move one pixel, Shift and an arrow move ten, and Home or End jumps to a corner. The grid uses the actual 8-bit intensities from the selected channel. “Open in lab” sends that block to its own independent SVD. The full-image basis and rank remain properties of the whole channel.

**Analytics.** The plots and gallery measure a sample of ranks including the current one. Selecting a thumbnail takes that rank back to the studio. The recommendation dialog is available below the storage table and in Quick guide.

**Navigation and touch.** Scroll in the workspace with a wheel, trackpad or vertical swipe. When the workspace has keyboard focus, Home, End, Page Up and Page Down move through the page. On touchscreens, “Interact with chart” allows dragging the plot. Choose “Resume page scrolling” to return to vertical swipes. The image divider accepts horizontal drags and the left and right arrow keys.

**Lab.** Columns represent input vectors. Coefficients form a weighted sum. Try the dependent 3D example, or change k on the worked 3 × 3 example. The results JSON includes the latest lab calculation, singular values, image metadata, matrix excerpts and quality measures.

**Reconstruction step by step.** Inspect the previous sum, the next weighted outer product and their sum. Select any cell for its arithmetic and signed residual. The arrows browse components independently of the submitted rank. “Use k in lab” applies the displayed step to the lab and its JSON results. “Explore pixel block” in SVD Visualizer transfers the selected channel’s upper-left block, up to 7 × 8, into this lab. The block receives its own SVD, so its spectrum and ranks describe only those pixels.

## Interpretation and bounds

* Inputs are limited to 12 MiB, 20 megapixels and a 1,024-pixel working edge. Alpha uses a white background. JPEG quality is 92. Encoded byte counts refer to the reconstructed working image.
* SVD uses real float64 values. Preview and NPZ use the same float32 factors. Quality compares rounded, clipped pixels to the working image, before JPEG encoding. Reimporting NPZ restores the approximation and treats that image as a new reference.
* A ratio above one can still require more bytes. The scalar count omits data types. Byte accounting includes the arrays only, excluding archive headers, ZIP compression, intermediate matrices and session overhead.
* For exactly zero energy, the app reports 100% retained by convention. Infinite PSNR is ∞ in the UI, inf in CSV and null in JSON. SSIM uses a global population-moment variant when an edge is shorter than three pixels.
* The recommender checks up to 14 feasible ranks in ascending order. It can miss a passing unsampled rank. Input images and cached calculations remain on the local computer. The Studio works in the current browser session. The competition uses a shared score database.
* The Inter typeface and Lucide icons include licenses in frontend. Plotly.js ships with its license header. The dependency list describes the Python environment. No runtime API key is used.
