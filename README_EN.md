<div align="center">
  <img src="bundle/icon.svg" alt="dsh-opencut — Jianying workspace plugin for DeepSeek Harness" width="120">

# dsh-opencut

[简体中文](README.md) | **English**

  <img alt="license" src="https://img.shields.io/badge/license-MIT-263146?style=flat-square">
  <img alt="core dependencies" src="https://img.shields.io/badge/core%20dependencies-zero-4b6fff?style=flat-square">
  <img alt="build step" src="https://img.shields.io/badge/build%20step-none-7da1de?style=flat-square">
  <img alt="dsh" src="https://img.shields.io/badge/dsh-%3E%3D0.2.2--rc.1-2f6f4f?style=flat-square">
  <img alt="status" src="https://img.shields.io/badge/status-beta-f0a441?style=flat-square">
  <img alt="real machine" src="https://img.shields.io/badge/real%20machine-passing-2ea043?style=flat-square">
  <br>
  <sub>Three rounds of real Jianying Pro verification · 20 automated checks passing</sub>

</div>

<div align="center">

> Install the plugin in DSH and ask in one sentence to clean up spoken video, package a
> talking-head clip, rough-cut to a script, fix subtitles, batch-slice or produce variants.
> Without DSH, the bundled SaaS web app generates drafts and MP4s on its own.
>
> It mounts as a pure plugin: no core changes, no build step, and a zero-dependency core MCP server.
> It writes standard draft files into the local Jianying draft directory and uses local ASR for
> editing evidence, with no closed-source component and no fabricated capability.

</div>

---

## Highlights

- **One-sentence editing that actually cuts** — **spoken_cleanup** runs local Chinese ASR first,
  then detects fillers, adjacent repeats and long silences from the real transcript. Every removal
  is listed for confirmation; dry_run is the default. It never invents cut points from pixels.
- **Full patch operation set** — tracks and clips add/update/remove, move, trim, split,
  effects, transitions, timeline properties and subtitle text, all with dry_run and readback.
- **Smart packaging** — full captions from the transcript plus rule-scored highlighted sentences,
  optional title and music. The scoring inputs (keywords / punctuation / length) are disclosed.
- **Local Chinese ASR, no API key** — SenseVoice / sherpa-onnx with millisecond timestamps,
  faster-whisper fallback, or your own endpoint via **OPENCUT_ASR_URL**.
- **Real MP4 output** — rendered with the ffmpeg bundled in Jianying; captions become GDI PNGs
  and are overlaid, so neither drawtext nor libx264 is required.
- **SaaS web app** — **node saas/server.mjs** opens a local console for drafts, renders, project
  listing, spoken cleanup and smart packaging.
- **Loopback by default** — both MCP HTTP and the web app bind to 127.0.0.1; the SaaS supports
  an optional Bearer token.

## What you will see

**DSH tools (prefixed mcp__opencut__*)**

| Group | Tools |
| --- | --- |
| Task entry | task, spoken_cleanup, smart_package, guide |
| Draft I/O | create_project, list_projects, inspect_project, build_draft, patch_project, batch |
| Media / ASR | probe_media, transcribe, srt_from_transcript, slice_plan |
| Output | render, render_project, open_project |
| Resources / storyboard | resources, storyboard, canvas |
| Speech / music | tts, translate, bgm |
| Environment | status |

**SaaS web app (port 8790)**

| Button | Action |
| --- | --- |
| Generate draft | POST /api/build |
| One-sentence task | POST /api/task |
| Spoken cleanup | POST /api/cleanup |
| Smart packaging | POST /api/package |
| Render MP4 | POST /api/render |
| List drafts | GET /api/projects |

## Standalone SaaS service

No DSH, Cordis profile or host credentials required. From the repository root:

~~~powershell
node saas/server.mjs
# open http://127.0.0.1:8790
~~~

Custom port and authentication:

~~~powershell
$env:OPENCUT_SAAS_PORT = '8791'
$env:OPENCUT_SAAS_TOKEN = 'a-random-token'
node saas/server.mjs
~~~

With a token set, every /api/* request needs **Authorization: Bearer <token>**. See
[saas/README.md](saas/README.md). The MCP server can also expose HTTP JSON-RPC via
**OPENCUT_HTTP_PORT**; stdio remains recommended locally because drafts and media live on this machine.

## Installation

> You can also install from the Plugins **Discover** tab; see [docs/plugin-market.md](docs/plugin-market.md).

> **DSH plugin**: without a plugin_manager tool, the only supported route is the in-app plugin manager.
> On this machine the **dsh** CLI exists but the **desktop** profile is managed exclusively by
> Electron, so CLI install is refused. The local CDP target **dsh://host** has no DOM. Do not
> hand-edit the profile patch file.

1. In DSH open **Plugins → Add plugin**.
2. Select the local directory **D:\ai-tool\opencut\bundle**.
3. Restart once, then confirm **mcp__opencut__status** and friends appear in a new session.
4. If you move the directory, run **node scripts/prepare.mjs** first to regenerate the absolute
   paths in bundle/cordis.patch.yml.

Do not copy the bundle patch into the profile patch layer: that would register the same loader
entry id (opencut-mcp) twice and break loading.

## Usage

Examples already exercised in this workspace:

~~~
Clean the fillers and pauses from D:/media/intro.mp4, add subtitles, make a final video
→ spoken_cleanup → confirm cut list → publish + render

Package D:/media/talk.mp4 with flower text and a title "Today's share"
→ smart_package (transcript + scoring + emphasis + title)

Slice D:/media/long.mp4 every 10 seconds into three versions
→ slice_plan + batch
~~~

**Honest note on one-sentence editing**: **task** alone, without keep ranges, deliberately builds
the full source timeline and reports "no cuts applied" rather than guessing. The actual cutting is
done by **spoken_cleanup**, which bases every removal on ASR evidence. An agent can chain both in
one conversation, but the evidence chain must exist.

## Implementation structure

~~~
bundle/
  package.json              DSH bundle declaration (dsh.bundle.patch)
  cordis.patch.yml          mounts @deepseek-ai/dsh-mcp-client over stdio
  icon.svg / locale/        display metadata
  docs/                     plugin detail pages
  server/
    server.mjs              MCP stdio / HTTP JSON-RPC entry, 26 tools
    lib/util.mjs            paths, time units, UUIDs, atomic writes
    lib/draft.mjs           draft build, inspect, cover, root index registration
    lib/patch.mjs           full patch operation engine
    lib/task.mjs            one-sentence task planner
    lib/automation.mjs      ASR-driven cleanup and packaging
    lib/render.mjs          ffmpeg rendering + GDI caption overlays
    templates/              draft JSON templates
asr/ (not published)                 local Chinese ASR, see docs/local-asr-setup.md
saas/server.mjs             standalone web service and REST API
scripts/prepare.mjs         regenerate install config for this machine
scripts/test.mjs            end-to-end self check
evidence/                   real-machine screenshots and verification log
~~~

Architecture decisions:

- **Draft files are the integration boundary.** Drafts are written directly and read back after
  every write; no closed-source component is required.
- **dry_run by default.** Mutating tools report what would change before touching disk.
- **Evidence-driven cuts.** Only transcript evidence (fillers / repeats / silences) can remove time.
- **Full root_meta_info.json.** Without it, batch drafts triggered a "draft list anomaly" dialog in
  the real Jianying app.

## Verification

~~~powershell
node scripts/test.mjs      # 20 end-to-end checks
node scripts/prepare.mjs   # regenerate local install config
~~~

| Item | Status |
| --- | --- |
| MCP initialize / tools/list (26 tools) | pass |
| Draft build, inspect, patch, patch readback | pass |
| Extended ops (split_clip + add_track + set_timeline_property) | pass |
| Local Chinese ASR with millisecond timestamps | pass (4 segments) |
| ASR cleanup and smart packaging | pass (2.3 s removed from 11.7 s) |
| MP4 rendering with burned captions | pass |
| Jianying real-machine discovery and covers | pass (three rounds, no dialog) |
| SaaS home / build / task / cleanup / package / render / projects | pass |

See [verification record](docs/verification/2026-11-28-real-machine.md), [capability gap audit](docs/capability-gap-audit.md) and [local integrations](docs/local-integrations.md), [AIGC backends](docs/aigc-backends.md).

## Known boundaries

- **No cloud AIGC**: Seedance 2.5, image-to-video, Jianying Hub generation and platform effect
  resources are not integrated; they require private interfaces and are never faked.
- **Encrypted drafts**: after Jianying saves, draft_content.json is often not plaintext; the plugin
  refuses to patch instead of risking corruption.
- **Effects / filters / stickers** need a real resource_id; none is invented.
- **Highlight scoring** is rule-based, not semantic understanding; keywords can be supplied.
- **Local ASR** is about 1.6 GB and CPU-only; SenseVoice is fast with VAD utterances,
  faster-whisper is slower but more accurate.
- **No frame-by-frame UI review** was possible because desktop click injection is unavailable;
  verification covers discovery, covers, file structure and playable MP4.
- **DSH installation must be done by the user** — see Installation.

## Development

~~~
node --check bundle/server/server.mjs
node scripts/test.mjs
node scripts/prepare.mjs
node saas/server.mjs
node bundle/server/server.mjs
OPENCUT_HTTP_PORT=8787 node bundle/server/server.mjs
~~~

| Environment variable | Purpose |
| --- | --- |
| JIANYING_DRAFT_ROOT | Override Jianying draft root |
| OPENCUT_WORK_ROOT | staging / render output root |
| OPENCUT_ASR_URL / OPENCUT_ASR_KEY | Remote ASR endpoint and key |
| OPENCUT_ASR_DIR / OPENCUT_ASR_BIN | Local ASR directory / script |
| OPENCUT_HTTP_PORT | MCP HTTP JSON-RPC port |
| OPENCUT_SAAS_PORT / OPENCUT_SAAS_TOKEN | SaaS port and Bearer token |

## Network and privacy boundaries

See [docs/privacy-and-network.md](docs/privacy-and-network.md)，[安全审计](docs/security-audit.md). Drafts, media and transcripts stay
local by default; ASR is local unless OPENCUT_ASR_URL is set.

## Disclaimer

This is an independent open-source tool with no affiliation to or endorsement by any commercial product.
Review automated edits before publishing. Local ASR is not perfect; verify text and timings in the
draft. Media copyright, likeness and voice rights are the user's responsibility.

## Security and privacy

Both the SaaS and MCP HTTP server bind to loopback by default. Setting OPENCUT_SAAS_TOKEN requires
a Bearer token for every API. The plugin does not read DSH credentials or upload media to a
maintainer-controlled server.

## License

MIT; see [LICENSE](LICENSE). ASR models and third-party dependencies keep their own licenses.

## Acknowledgements

Public draft-format documentation and open-source community implementations were technical
references. pyJianYingDraft, jianying-ai-mcp and capcut-mate informed draft fields and automation;
DSH's bundled sherpa-onnx Node binding enabled local ASR without extra installs.
