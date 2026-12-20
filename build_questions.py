"""Measure candidate crops and prepare the second SVD rank for each scene."""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from threadpoolctl import threadpool_limits
from modules.image_processing import encode
from modules.svd_compression import decompose, reconstruct, truncate

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
PICTURES = ROOT / "frontend" / "league"


def measure(rgb):
    rgb = rgb.astype(np.float32)
    y = rgb @ np.array([.299, .587, .114], dtype=np.float32)
    return {
        "light": float(y.mean()),
        "contrast": float(y.std()),
        "shadows": float((y < 64).mean()),
        "color": float(np.ptp(rgb, axis=2).mean()),
        "red": float((rgb[:, :, 0] - rgb[:, :, 2]).mean()),
        "edges": float(np.abs(np.diff(y, axis=0)).mean()),
        "sharp": float(np.abs(np.diff(y, axis=0)).mean() + np.abs(np.diff(y, axis=1)).mean()),
    }


def crops(picture):
    h,w = (n//2 for n in picture.shape[:2])
    return {(x,y):measure(picture[y*h//100:y*h//100+h, x*w//100:x*w//100+w])
            for y in range(0,101,25) for x in range(0,101,25)}


def build():
    data={}
    with threadpool_limits(limits=2,user_api="blas"):
        for photo in json.loads((ASSETS/"league.json").read_text(encoding="utf8")):
            key=photo["key"]
            images=[]
            for side in range(2):
                with Image.open(PICTURES/f"{key}-{side}.png") as im:
                    images.append(np.asarray(im.convert("RGB")))
                    if side==photo["original"]:
                        a=np.asarray(im)
                        a=a[None] if a.ndim==2 else a.transpose(2,0,1)
            lower=max(1,round(photo["k"]*.78))
            low=reconstruct(truncate(decompose(a),lower))
            (PICTURES/f"{key}-2.png").write_bytes(encode(low))
            left,right=map(crops,images)
            stats={"lower":lower}
            for kind in next(iter(left.values())):
                # Sharpening comparisons use identical framing. Other questions
                # contrast two different regions selected for a clear margin.
                margin,x,y=max((abs(left[i][kind]-right[j][kind]),i,j)
                               for i in left for j in right if (i==j)==(kind=="sharp"))
                stats[kind]={"margin":round(margin,6),"focus":[x,y],
                             "winner":int(right[y][kind]>left[x][kind])}
            data[key]=stats
    (ASSETS/"questions.json").write_text(json.dumps(data,sort_keys=True,indent=1)+"\n",encoding="utf8")


if __name__=="__main__":
    build()
