"""Prepare lossless SVD pairs. Run with python build_challenge.py."""
from pathlib import Path
import json
import numpy as np
from PIL import Image
from skimage import data
from threadpoolctl import threadpool_limits
from modules.svd_compression import decompose, truncate, reconstruct
from modules.quality_metrics import quality
from modules.image_processing import encode

ROOT=Path(__file__).resolve().parent
DEST=ROOT/"frontend"/"league"


def scenes():
    titles=["Kingfisher","Balloons","Tiger","Harbor","Sunflower","Coast",
            "Northern lights","Clownfish","Strawberries"]
    # Leave a small margin inside each tile. Both candidates use the same region.
    with Image.open(ROOT/"assets"/"class-atlas.png") as sheet:
        rgb=np.asarray(sheet.convert("RGB"))
    for i,title in enumerate(titles):
        y,x=divmod(i,3)
        top,left=y*341+5,x*512+8
        yield title,rgb[top:top+330,left:left+496]
    yield "Chelsea",data.chelsea()
    yield "Espresso",data.coffee()
    yield "Launch pad",data.rocket()
    yield "Deep space",data.hubble_deep_field()[152:579,124:764]
    yield "Photographer",data.camera()[:342,:]
    yield "Ancient coins",data.coins()[21:277,:]


def choose(a, target):
    factors=decompose(a)
    lo,hi=1,min(a.shape[1:])
    while lo<hi:
        k=(lo+hi)//2
        b=reconstruct(truncate(factors,k))
        q=quality(a,b)
        if q["ssim"] >= target and (q["psnr"] or 100) >= 35:
            hi=k
        else:
            lo=k+1
    b=reconstruct(truncate(factors,lo))
    return lo,b,quality(a,b)


def build():
    DEST.mkdir(exist_ok=True)
    deck=[]
    with threadpool_limits(limits=2,user_api="blas"):
        for i,(name,raw) in enumerate(scenes()):
            a=np.ascontiguousarray(raw[None] if raw.ndim==2 else raw.transpose(2,0,1))
            k,b,q=choose(a,.955)
            assert .95<=q["ssim"]<1 and q["mse"]>0
            # Use neutral file names for the two candidates.
            key=f"scene{i:02}"
            first=int(i in (0,3,4,6,8,10,13,14))
            for pos,im in enumerate((a,b)):
                (DEST/f"{key}-{pos^first}.png").write_bytes(encode(im))
            if i<3:
                (DEST/f"{key}.jpg").write_bytes(encode(a,"JPEG",size=300))
            deck.append(dict(title=name,key=key,original=first,k=k,
                             ssim=round(q["ssim"],6),psnr=round(q["psnr"],4)))
            print(name,k,"SSIM",round(q["ssim"],4),"PSNR",round(q["psnr"],1))
    (ROOT/"assets"/"league.json").write_text(json.dumps(deck,indent=2)+"\n",encoding="utf8")


if __name__=="__main__":
    build()
    from build_questions import build as build_questions
    build_questions()
