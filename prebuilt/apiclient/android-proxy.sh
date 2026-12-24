#!/system/bin/sh
# API Client proxy on an Android phone, run from Pocket Terminal (projectss/app/pocket-terminal):
#
#   curl -fsSL https://rahul654.github.io/apps/apiclient/android-proxy.sh | sh -s -- --port 4399
#
# 1. Node.js: our own build of the official Node.js LTS (compiled from the nodejs.org source with
#    the Android NDK, projectss/app/pocket-terminal/node-build/build-node.sh), served next to this
#    script. node-android.txt lists "<version> <arch> <file> <sha256>"; the download is checked
#    against that SHA-256 and installed once, again only when a newer version is listed.
# 2. The latest apiclient-proxy.mjs, then runs it with the arguments given after `--`.
# Everything goes in ~/.apiclient/. Nothing outside the app that runs this is touched.
set -e
BASE="${APICLIENT_URL:-https://rahul654.github.io/apps/apiclient}"
DIR="$HOME/.apiclient"
mkdir -p "$DIR"

case "$(uname -m)" in
  aarch64|arm64) ARCH=arm64 ;;
  x86_64) ARCH=x86_64 ;;
  *) echo "This phone's CPU ($(uname -m)) isn't supported: Node is built for 64-bit ARM (arm64) only." >&2; exit 1 ;;
esac

LINE=$(curl -fsSL "$BASE/node-android.txt" | grep " $ARCH " | head -n 1) || true
if [ -z "$LINE" ]; then
  echo "No Node.js build for $ARCH at $BASE/node-android.txt." >&2
  exit 1
fi
set -- $LINE "$@"
VERSION=$1 FILE=$3 SUM=$4
shift 4

HAVE=$("$DIR/node" -v 2>/dev/null || true)
if [ "$HAVE" != "$VERSION" ]; then
  echo "Getting Node.js $VERSION ($ARCH)…"
  curl -fsSL "$BASE/$FILE" -o "$DIR/node.gz.part"
  GOT=$(sha256sum "$DIR/node.gz.part" | cut -d' ' -f1)
  if [ "$GOT" != "$SUM" ]; then
    rm -f "$DIR/node.gz.part"
    echo "Checksum mismatch for $FILE (expected $SUM, got $GOT); not installed." >&2
    exit 1
  fi
  zcat "$DIR/node.gz.part" > "$DIR/node.part"
  rm -f "$DIR/node.gz.part"
  chmod 755 "$DIR/node.part"
  mv -f "$DIR/node.part" "$DIR/node"
  echo "Node.js $("$DIR/node" -v) installed."
fi
# `node` on the PATH too, unless another one is already there.
if [ -n "$PREFIX" ] && [ -d "$PREFIX/bin" ] && ! command -v node >/dev/null 2>&1; then
  ln -sf "$DIR/node" "$PREFIX/bin/node"
fi

curl -fsSL "$BASE/apiclient-proxy.mjs" -o "$DIR/apiclient-proxy.mjs"
exec "$DIR/node" "$DIR/apiclient-proxy.mjs" "$@"
