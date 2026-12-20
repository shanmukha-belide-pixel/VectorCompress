# Validation record

## Automated tests

Twenty-seven tests passed under CPython 3.14.3 on Windows. The complete test output is in Unit-tests.txt. The local verification used NumPy 2.5.5, Streamlit 1.68.0, Pillow 13.0.0, Plotly 7.2.0, scikit-image 0.26.0, Matplotlib 3.10.8 and Pandas 3.1.2.

## Browser checks

Chrome desktop automation checked the studio at 1,440 × 960 and the mobile layout at 390 × 844. The tests changed the rank from 58 to 13, dragged the comparison divider, opened the difference image, selected linked 2× zoom and visited all seven sections. Interactive charts rendered in the visualizer. The lab loaded the 3D plane example and accepted the rank-two 3 × 3 calculation.

For Alpine Lake, automatic 99% energy selected k = 48. The default constraints selected k = 45. Results in Sample-performance.csv came from the browser session with k = 45 included in the rank grid. The dashboard returned PNG, JPEG, NPZ, CSV, JSON and HTML downloads. After correcting a member-order check, a fresh session loaded the saved NPZ. Both decoded previews were equal to every pixel of the earlier PNG. A 100 × 120 grayscale PNG loaded and a deliberately damaged PNG returned a validation message.

The comparison uses the resized working image as reference, before any JPEG export loss. These are single-machine checks on one synthetic landscape and small matrices. They do not establish universal performance, a hardware minimum, or compatibility with all browsers.

## Interactive reconstruction

Chrome checks on the 3 × 3 example confirmed 95.85% retained energy and a bottom-right residual of 30 at step two. Applying that step updated the lab rank to two. The last step gave zero Frobenius error. The blue-channel extract generated three 7 × 8 grids, and selecting a cell revealed its arithmetic. The mobile layout at 390 × 844 stayed within the viewport width. A zero matrix displayed the documented 100% energy convention.

## Scrolling and interaction regression checks

Before the fix, a wheel gesture left the scroll offset at zero even though the Studio had 567 pixels of inaccessible content in a 1,366 × 680 viewport. At 390 × 700, the hidden content measured 1,180 pixels. After the change the same wheel gesture reached both bottom offsets.

All six tests in tests/browser_checks.py passed in Chrome. Wheel input reached the top and bottom of all seven pages at 1,280, 1,024, 768, 390 and 320 pixels wide, with no page-level horizontal overflow. Wider tables and code samples scroll horizontally inside their cards. Home, End, Page Up and Page Down worked in the focused workspace. Consecutive arrow-key changes preserved rank-slider focus. The expanded comparison and studio shared the same divider position. Theme and navigation changes retained unsubmitted matrix edits. A rejected recommendation retained the entered constraints.

In a separate 390 × 750 Chrome touch emulation, vertical swipes over the images and divider scrolled the page. A horizontal drag moved the divider. The chart interaction toggle worked and the Math Learning Lab scrolled to the last section. No physical phone or other browser engine was used for this check.

## Theme, pixel inspection and presentation checks

At a viewport of 1,028 × 674 CSS pixels and a device scale of 1.25, the Analyzer sidebar fit without a second scrollbar. Both appearance choices were checked. After selecting Dark and reloading the site, Dark remained selected. The browser stored only the theme preference.

For the sample image, a 6 × 6 block at the upper-left corner of the blue channel was compared element by element with the working PNG. Moving the marker one pixel to the right and checking again returned an exact match. The selected block reached the math lab unchanged. The downloaded blue basis was 576 × 576 and its visible values matched the on-screen three-decimal excerpt within 0.00051.

Rank demo advanced through the sample ranks 1, 6, 58, 192 and 576. Closing the last step left the Studio at 576. Reset restored the balanced preset. The demo uses the same reconstructed image and measurements as the studio for each step.


## Home, pixel comparison and challenge

A browser test completed ten distinct pairs and checked that the hidden answer and difference controls were absent. Two independent Chrome sessions on the same local server played against the same set. Both scores appeared on the same leaderboard after refresh. One round was allowed to time out. The host counted it as 15 seconds. The unit suite also checks concurrent writes, equal scores, best attempts, duplicate submissions, separate class codes and all 15 pairs against their SVD reconstructions. Network play on separate physical devices has not been tested.

At the working resolution of 1,024 × 576, k = 153 changed 588,711 of 589,824 sample pixels. The mean absolute change per channel was 4.15 out of 255. At k = 305, 579,761 pixels changed with a mean change of 1.56. At k = 576, the image matched exactly. A pixel counts as changed if one or more channels differ.

At 768 × 796, Auto energy (95%), Maximum compression, Balanced and High quality returned ranks 4, 1, 58 and 192 on Alpine Lake. Dragging the slider to 240 displayed the pending rank, then applied it in Manual mode on release.


## Live room and responsive layout

Chrome ran two separate phone-sized browser sessions and a host through all ten rounds, including refresh and reconnection, another lobby and room shutdown. A QR decoder recovered the same player URL as the host panel. A separate test issued 32 concurrent local HTTP player requests per round and confirmed matching final standings for all 32 clients. These tests used a local network address on one PC. They did not use physical phones or measure school Wi-Fi capacity.

The home page had no horizontal overflow at 320, 390, 768, 980, 985, 1100 and 1360 CSS pixels. The host presenter fitted 1060 × 660, 1280 × 720, 1024 × 768 and 1450 × 950. The six Chrome regression tests and the 27 Python tests passed.


## Mobile data mode

Two Chrome sessions at phone viewport sizes joined the same temporary HTTPS address decoded from a QR. Both sessions reloaded, submitted votes on ten different rounds and reached the final leaderboard. The test waited for both photos to be available before each choice. It checked the host-only controls and private files were unavailable through the public player endpoint, then ended the room. Testing used the public Cloudflare endpoint from one computer. No physical handset or cellular carrier was tested. The 32-client simulation above covered local play only.


## Host button regression

A Chrome check held the saved scores request open and selected Host live game immediately. A separate attempt let the request time out, then selected Same Wi-Fi only. Both host panels opened. The solo challenge also passed. In an online check, a test player joined through the decoded public QR URL, enabled Start together, then left before the game began.
