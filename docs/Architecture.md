# VectorCompress architecture

A Streamlit session owns one source image and one current rank. A local browser component sends a single event at a time. Its controls stay in the browser for operations such as zoom, pan and comparison. NumPy runs only on the Python side.

```mermaid
flowchart LR
  A[Local browser] <-->|Streamlit component| B[app.py session]
  B --> C[Pillow decoder or validated NPZ]
  C --> D[Channel matrices]
  D --> E[Cached NumPy SVD]
  E --> F[Truncation and reconstruction]
  E --> G[Vector space analysis]
  F --> H[Quality and storage]
  H --> I[Threshold search]
  H --> J[Plotly and Pandas]
  B --> K[Learning lab]
  K --> L[NumPy and Matplotlib]
  J --> A
  G --> A
  L --> A
  I --> A
  F --> M[PNG JPEG NPZ]
  M --> A
```

## Processing flow

```mermaid
flowchart TD
  A[Sample or file] --> B{Valid input?}
  B -->|No| C[Report issue and keep prior image]
  B -->|Yes| D[Decode and limit dimensions]
  D --> E[Factor each channel once]
  E --> F{Choose k}
  F -->|Preset or manual| G[Take first k components]
  F -->|Energy| H[Search cumulative squared values]
  F -->|Constraints| I[Evaluate feasible ranks]
  I --> G
  H --> G
  G --> J[Multiply factors and clip pixels]
  J --> K[Measure error and storage]
  K --> L[Compare and inspect]
  L -->|Adjust| F
  L -->|Save| M[Export chosen result]
```


## Live classroom

The Streamlit resource cache owns one LiveService per process. The host panel uses a random loopback URL. Online mode forwards a separate loopback player server through a temporary Cloudflare Quick Tunnel. The host checks the public HTML role and requests game state over HTTPS before creating the QR. The HTTP handler restricts the public host and origin, validates the random room path and limits operations to joining, reading state, answering and leaving. The optional local mode uses the private network interface. The game listener serves only game assets and player events, with no upload or Studio endpoints. End room closes that listener. Players poll the local host for round state and standings. The room lock serializes joins and votes. A monotonic server clock controls deadlines and tie breaks. The final records are committed in one SQLite transaction, using the same best-score rule as solo play.
