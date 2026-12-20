# Pixel Challenge

Every match has ten questions, with a different photograph for each one. Three rounds use full images. Identify the SVD reconstruction, the version with more layers (higher rank), or the version that stores fewer SVD coefficients (lower rank at the same dimensions). The last two comparisons use two actual reconstructions of the same image.

Seven rounds zoom in on the photos. Look for brightness, shadows, contrast, warmth, color intensity, horizontal edges or sharpness. The sharpness round compares the same area. Other rounds compare different parts of a scene. Choose A or B according to the question.

The answer key comes from the image data. Brightness uses mean luma, shadows use the fraction below 64, and contrast uses the standard deviation of luma. Warmth uses mean red minus blue. Color intensity uses the average difference between the largest and smallest RGB channel values per pixel. Horizontal edges use mean absolute changes in luma between rows. Sharpness adds the corresponding changes between columns. Run `python build_questions.py` to rebuild the lower-rank images and `assets/questions.json` from the existing scenes.

## Live classroom

1. Connect the host laptop to the internet and open VectorCompress. Players can use mobile data or any Wi-Fi network. No phone app or account is required.
2. Choose **Class game**. Leave the class code at CLASS or change it to select a different saved leaderboard. Choose **Host live game**. Wait for the **Mobile data + Wi-Fi** badge and QR. The app checks the public page and game connection before showing the link. This can take up to two minutes.
3. Use **Projector view** to open a separate display. Players scan the QR code or open the copied player link. They enter unique nicknames and select **Join class**. Only share the player link. The host panel controls the room.
4. Check the roster, then press **Start together**. Everyone gets a five-second countdown and the same ten questions in order. Each phone gets its own randomized A/B positions. Tap the image that answers the question. Your first choice locks, and the standings appear. Late arrivals can watch and join the next match.
5. The server advances when everyone has voted or 15 seconds have elapsed. A timeout adds 15 seconds and scores zero. The host ranks by correct choices, then by total elapsed time as measured when votes reach the laptop. Network delays can affect a close tie. Exactly equal results share a place.
6. Use **New match** to keep the QR and connected players. Use **End room** and confirm to disconnect phones. Closing the panel alone keeps the room running. Reopen it from the class game menu. Only one room is active per server. To change the class code, end the previous room first.

The projector shows this match. The main lobby stores each nickname’s best completed match, including solo games. Use nicknames only. The game is designed for informal classroom use. Anyone with the temporary HTTPS invitation can see the current players and scores. Only share it with your class. Class codes select scores and do not authenticate players.

### Connection tips

* You can select **Host live game** while saved scores load. The scores panel offers **Retry scores** if its request takes longer than five seconds. The hosting controls stay available. If the classroom panel itself cannot load, select **Retry host** or reload the site after restarting the server.
* **Waiting for the first player** changes to **Start together** once someone enters a nickname and selects **Join class**. Scanning the QR alone opens the form.

* Keep the laptop awake and the host panel running. After 30 minutes without an active host panel the room expires. An unattended lobby entry drops after 40 seconds. During a match, refreshing the same browser tab normally restores a player's seat.
* Scan the latest QR in the host panel. The previous QR expires when the room ends or the app restarts. **Copy link** gives the same HTTPS address. Do not share the projector address. An online room needs the laptop to stay connected. Quick Tunnels are temporary and availability can vary.
* If the internet link fails, press **Retry mobile link**. Choose **Use same Wi-Fi only** to play without the tunnel. This fallback uses the laptop’s private IPv4 address on port 8523 and needs a network that permits connections between devices. The lobby can also enable mobile data later. To switch from a running online match to a local-only match, end the room first.
* In the offline lobby, use **Enable mobile data** to open the public link for the same game. Share the new QR with remote players. Players already connected on the local network may continue on that connection.
* The room accepts up to 80 nicknames. Actual capacity depends on the host and Wi-Fi bandwidth. The phone preloads upcoming pictures.

## Solo or pass the laptop

Choose a nickname and select **Start solo game**. Click a picture or press A or B. The solo timer starts after both images load. Use **Next player** to pass the computer to a classmate. **Play again** keeps the nickname. One class code selects the same ten scenes in shuffled order. Closing an unfinished solo game leaves the scores unchanged.

## Pictures and compression

Nine original scenes were generated for the game. The remaining six are from the [scikit-image data collection](https://scikit-image.org/docs/stable/api/skimage.data.html). The deep field, photographer and ancient coins are landscape regions of their source photos. Each pair has identical framing. Both images are stored as lossless PNGs. JPEGs are only used for decorative previews.

The table shows the higher rank for each scene. Its reconstruction has structural similarity (SSIM) of at least 0.955 and a peak signal-to-noise ratio (PSNR) of at least 35 dB. The lower rank is 78% of the listed rank, rounded to the nearest integer. Higher ranks may require more factor storage than the original 8-bit pixels. The Studio has difference tools and measurements for further study.

| Scene | Rank | SSIM | PSNR (dB) | Credit |
| --- | ---: | ---: | ---: | --- |
| Kingfisher | 134 | 0.9558 | 38.81 | Generated scene |
| Balloons | 133 | 0.9554 | 35.88 | Generated scene |
| Tiger | 151 | 0.9643 | 35.06 | Generated scene |
| Harbor | 154 | 0.9601 | 35.08 | Generated scene |
| Sunflower | 146 | 0.9557 | 35.83 | Generated scene |
| Coast | 176 | 0.9589 | 35.10 | Generated scene |
| Northern lights | 137 | 0.9551 | 38.58 | Generated scene |
| Clownfish | 120 | 0.9552 | 35.55 | Generated scene |
| Strawberries | 158 | 0.9555 | 36.59 | Generated scene |
| Chelsea | 83 | 0.9553 | 37.68 | [Stefan van der Walt](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.chelsea), CC0 |
| Espresso | 211 | 0.9553 | 38.77 | [Rachel Michetti](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.coffee), Pikolo Espresso Bar, CC0 |
| Launch pad | 133 | 0.9555 | 38.98 | [SpaceX](https://www.flickr.com/photos/spacexphotos/16511594820/), Falcon 9 carrying DSCOVR |
| Deep space | 210 | 0.9554 | 39.89 | [Hubble eXtreme Deep Field](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.hubble_deep_field), NASA, ESA and the XDF team |
| Photographer | 100 | 0.9557 | 38.80 | [Lav Varshney](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.camera), CC0 |
| Ancient coins | 134 | 0.9556 | 38.10 | [Brooklyn Museum Collection](https://www.brooklynmuseum.org/opencollection/archives/image/51611), Greek coins from Pompeii |

The picture pairs and measurements are already included. To regenerate them from the project directory run `python build_challenge.py`. Run `python -m unittest discover -s tests` to check image fidelity, scoring and database behavior.
