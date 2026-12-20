"""Decode locally, preserving gray levels and compositing transparency on white."""
from io import BytesIO
import numpy as np
from PIL import Image, ImageOps
from .svd_compression import unpack, reconstruct


def read_image(data, name):
    if not data or len(data) > 26_000_000:
        raise ValueError("Choose a nonempty file within the size limit.")
    if name.lower().endswith(".npz"):
        factors = unpack(data)
        a = reconstruct(factors)
        return a, (a.shape[2], a.shape[1]), factors[1].shape[1]
    if len(data) > 12 * 1024**2:
        raise ValueError("Image exceeds 12 MiB.")
    with Image.open(BytesIO(data), formats=["JPEG", "PNG"]) as im:
        if im.width * im.height > 20_000_000:
            raise ValueError("Use a photo of at most 20 megapixels.")
        im = ImageOps.exif_transpose(im)
        original = im.size
        if im.mode in ("RGBA", "LA", "PA") or "transparency" in im.info:
            overlay = im.convert("RGBA")
            im = Image.new("RGB", im.size, "white")
            im.paste(overlay, mask=overlay.getchannel("A"))
        elif im.mode.startswith("I;16"):
            im = Image.fromarray((np.array(im) / 257).round().astype("uint8"))
        else:
            im = im.convert("L" if im.mode in ("L", "1", "I", "F") else "RGB")
        im.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
        a = np.asarray(im)
        return (a[None] if a.ndim == 2 else a.transpose(2, 0, 1)).copy(), original, None


def encode(a, fmt="PNG", size=None):
    image = Image.fromarray(a[0] if len(a) == 1 else a.transpose(1, 2, 0))
    if size:
        image.thumbnail((size, size))
    out = BytesIO()
    image.save(out, format=fmt, quality=92, compress_level=2)
    return out.getvalue()
