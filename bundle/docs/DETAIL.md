# OpenCut for Jianying

OpenCut is a local DSH plugin that gives the agent deterministic control over Jianying Pro drafts. It does not use or bypass Jianying's private agent engine; it writes standard draft files that Jianying reads, then renders an MP4 preview with the ffmpeg bundled in your Jianying installation.

## What it can do

- Spoken-video cleanup: keep only confirmed ranges, preserve original audio and order.
- Packaging: multi-track captions, flower-text styling, borders, music and audio volume.
- Script-based rough cut, batch slicing and multiple draft versions.
- Subtitle correction by reading and patching existing text tracks.
- Draft inspection and readback after every write.
- MP4 preview rendering with burned-in captions.

## Scope and limits

- No cloud AIGC: Seedance / image-to-video / Hub generation is not included.
- Encrypted drafts can be inspected only when plaintext JSON is available; the plugin refuses to patch an encrypted draft rather than corrupting it.
- Jianying resource-backed effects need a real resource_id; the plugin will not invent one.
- Always inspect the generated draft in Jianying before claiming a finished film.

## Install

In DSH open **Plugins → Add plugin** and select this bundle directory. The MCP client starts a local Node.js server over stdio; tools appear as `mcp__opencut__*`.

## Round 2 additions

- One-shot `opencut_task` for natural-language requests.
- Full patch operation set (tracks, clips, split/trim/move, effects, transitions, timeline properties).
- Local Chinese ASR with millisecond timestamps, faster-whisper fallback.
- SaaS web one-shot task endpoint.

## Round 3 additions

- `spoken_cleanup`: ASR-driven filler/repeat/silence removal with a confirmable cut list.
- `smart_package`: transcript-based full captions plus rule-scored highlighted sentences.
- Matching SaaS buttons/endpoints.
