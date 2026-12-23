# Local experiment patch

Upstream: https://github.com/sourceofmana/sourceofmana

Pinned revision: `095803fe9bf496cafcfeebf6a62ae591593491bf`.

`local-environment.patch` records the minimal changes in the separate checkout:
local server selection, same-origin WebSocket transport, disabled optional WebRTC
upgrade and disabled bug-report telemetry for this isolated environment.
It also adds the opt-in Nimrod login RPC and per-connection identity, resolves RPC
senders from the real transport (not client arguments), and identifies the local
player by the server actor RID rather than a mutable or non-unique display name.
The integration implementation lives in `../integration/NimrodBridge.gd`; the
prepare script and Docker build copy that source into the experimental checkout.

Generate the patch from the experimental checkout with:

```powershell
git -C experiments/source-of-mana/game diff --output=C:/Foundry/nimrod/experiments/source-of-mana/patches/local-environment.patch
```

Keep the original MIT license and all asset/add-on license notices in `game/`.
Do not distribute modified assets without satisfying their individual licenses.
