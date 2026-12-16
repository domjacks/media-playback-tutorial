#!/usr/bin/env bash
# Regenerates the Box Inspector's sample files in src/tools/box-inspector/samples.
# Needs ffmpeg and node. Run from anywhere.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/src/tools/box-inspector/samples"
mkdir -p "$out"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# Clear source: 4 s of small test video plus a sine tone. B-frames are kept on
# purpose so the files carry composition offsets (ctts / trun sample_composition_time_offset),
# and a keyframe every second gives the fragmented file four fragments.
ffmpeg -y -v error -f lavfi -i "testsrc2=size=320x180:rate=25:duration=4" \
  -f lavfi -i "sine=frequency=440:duration=4" \
  -c:v libx264 -profile:v high -level 3.0 -pix_fmt yuv420p -b:v 80k \
  -bf 2 -g 25 -keyint_min 25 -sc_threshold 0 \
  -c:a aac -b:a 32k -ar 44100 -ac 2 "$work/source.mp4"

# Progressive, fast start: ftyp, moov (with full sample tables), then one mdat.
ffmpeg -y -v error -i "$work/source.mp4" -c copy -movflags +faststart \
  -metadata title="Box Inspector sample" "$out/progressive.mp4"

# Fragmented: an empty-sample-table moov with mvex, then a sidx and one
# moof + mdat pair per second.
ffmpeg -y -v error -i "$work/source.mp4" -c copy \
  -movflags +frag_keyframe+empty_moov+default_base_moof+global_sidx \
  "$out/fragmented.mp4"

# Encrypted: video only, CENC (AES-CTR) with a published TEST key, then a W3C
# common-system pssh so the file carries every protection box (pssh, sinf/frma/schm/tenc, senc/saiz/saio).
# TEST ONLY: same public key as the DRM lesson. Never use it for real content.
KID=00112233445566778899aabbccddeeff
KEY=0f1e2d3c4b5a69788796a5b4c3d2e1f0
# skip_trailer leaves out the mfra index: adding the pssh to moov afterwards would
# shift every moof and leave mfra's offsets pointing at the wrong bytes.
ffmpeg -y -v error -i "$work/source.mp4" -map 0:v -c copy \
  -movflags +empty_moov+default_base_moof+skip_trailer -frag_duration 60000000 \
  -encryption_scheme cenc-aes-ctr -encryption_key "$KEY" -encryption_kid "$KID" \
  "$out/encrypted.mp4"
node "$root/checkpoints/drm-practical/add-pssh.js" "$out/encrypted.mp4" "$KID"

ls -l "$out"
