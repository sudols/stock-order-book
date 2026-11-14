#!/bin/bash
set -e

# Directory where market datasets reside
DATA_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/data/trades-lob"
mkdir -p "$DATA_DIR"

TSLA_FILE="$DATA_DIR/TSLA_2015-01-29.csv"
SAMPLE_FILE="$DATA_DIR/TSLA_sample.csv"
DOWNLOAD_URL="https://huggingface.co/datasets/LeonardoBerti/TRADES-LOB/resolve/main/TSLA_2015-01-29.csv"

echo "📂 Target dataset directory: $DATA_DIR"

if [ -f "$TSLA_FILE" ]; then
    echo "✅ $TSLA_FILE already exists. Skipping download."
else
    echo "⬇️ Downloading TRADES-LOB TSLA dataset from Hugging Face (~16.2 MB)..."
    curl -L -f -o "$TSLA_FILE" "$DOWNLOAD_URL"
    echo "✅ Download complete: $TSLA_FILE"
fi

# Always generate / refresh the 1000-row sample for quick unit tests & offline work
if [ -f "$TSLA_FILE" ]; then
    echo "✂️ Extracting 1,000-row sample into $SAMPLE_FILE..."
    head -n 1001 "$TSLA_FILE" > "$SAMPLE_FILE"
    echo "✅ Sample created successfully ($(wc -l < "$SAMPLE_FILE") lines)."
fi
