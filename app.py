"""VectorCompress | Streamlit entry point."""
import base64
from pathlib import Path
import streamlit as st
import streamlit.components.v1 as components
from threadpoolctl import threadpool_limits
from modules.svd_compression import decompose
from modules.studio import Studio
from modules.live import LiveService

ROOT = Path(__file__).resolve().parent
st.set_page_config(page_title="VectorCompress", page_icon=str(ROOT / "assets" / "app-icon.png"), layout="wide",
                   initial_sidebar_state="collapsed")
st.markdown("""<style>
header, footer, [data-testid="stToolbar"], [data-testid="stStatusWidget"],
[data-testid="stElementToolbar"], [data-testid="stAppDeployButton"] {display:none!important}
.stMainBlockContainer,.block-container{max-width:none!important;padding:0!important}
[data-testid="stVerticalBlock"]{gap:0!important}
iframe[title*="vectorcompress"]{height:100dvh!important;width:100%!important;display:block}
[data-stale="true"]{opacity:1!important}
html,body,.stApp,[data-testid="stMain"]{overflow:hidden;background:#f6f7fc}
</style>""", unsafe_allow_html=True)
view = components.declare_component("vectorcompress", path=str(ROOT/"frontend"))


@st.cache_resource(show_spinner=False)
def classroom():
    return LiveService()


@st.cache_resource(max_entries=3, show_spinner=False)
def cached_svd(shape, pixels):
    import numpy as np
    return decompose(np.frombuffer(pixels, dtype=np.uint8).reshape(shape))


def create(data=None, name="Alpine Lake.png"):
    if data is None:
        data = (ROOT/"assets"/"sample_image.png").read_bytes()
    # Key the cache by every byte, including differences between similar photos.
    return Studio(data, name, lambda a: cached_svd(a.shape, a.tobytes()))


state = st.session_state
with threadpool_limits(limits=2, user_api="blas"):
    if "model" not in state:
        with st.spinner("Preparing the sample image…"):
            state.model = create()
        state.last_id, state.reply = "", {}
    event = state.get("studio_surface")
    if event and event["id"] != state.last_id:
        state.last_id = event["id"]
        action = event["action"]
        state.reply = {}
        try:
            if action == "league":
                from modules.league import handle
                state.reply = handle(state, event)
            elif action == "sample":
                state.model = create()
            elif action == "upload":
                state.model = create(base64.b64decode(event["data"], validate=True), event["name"])
            else:
                state.reply = state.model.dispatch(event)
        except Exception as exc:
            msg = str(exc) if isinstance(exc, ValueError) else "Unable to process this input."
            if action == "upload" and not isinstance(exc, ValueError):
                msg = "Cannot read that file. Select a valid PNG, JPG or VectorCompress NPZ."
            state.reply = dict(error=msg[:200])
    view(live_url=classroom().url, info=state.model.info, current=state.model.current, reply=state.reply,
         ack=state.last_id, key="studio_surface", default=None)
