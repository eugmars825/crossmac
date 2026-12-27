# Third-Party Notices

CrossMac's own application shell, UI, bottle engine, and build tooling are licensed under the MIT License (see [LICENSE](LICENSE)).

The optional native macOS runtime engine source under [native/wsm-engine](native/wsm-engine) is synced from upstream WSM (Apache License 2.0) and retains all upstream copyrights, notices, and third-party component licenses.

## Included Upstream Source

| Component | Source | Pinned Revision | License | Notices |
| --- | --- | --- | --- | --- |
| WSM native engine (`wsm-proto`, `wsm-core`, `wsm-compositor`, `wsm-services`, `wsm-runtime`, `wsm-guest`, `wsm-guest-agent`, `tests`) | [mxhm11cr/WSM](https://github.com/mxhm11cr/WSM) | `869e370b91bfc2ffb1f3ead8d0b87a8e47b6b0c8` (2026-12-26) | Apache-2.0 | [native/wsm-engine/LICENSE](native/wsm-engine/LICENSE), [native/wsm-engine/NOTICE](native/wsm-engine/NOTICE), [native/wsm-engine/UPSTREAM_SYNC.md](native/wsm-engine/UPSTREAM_SYNC.md) |

## Third-Party Runtime Components Referenced by Upstream WSM

The complete upstream third-party notice table, full GPL-2.0 / GPL-3.0 / LGPL-3.0 / MIT license texts, and QEMU/reims-vgpu/metal2vulkan patches are preserved verbatim under:

- [native/wsm-engine/THIRD_PARTY_NOTICES.md](native/wsm-engine/THIRD_PARTY_NOTICES.md)
- [native/wsm-engine/LICENSES/third-party/](native/wsm-engine/LICENSES/third-party)
- [native/wsm-engine/packaging/patches/](native/wsm-engine/packaging/patches)

When built locally with `npm run build:native`, these license texts and patch files are also copied into `resources/tools/macos-engine/licenses/`.

macOS itself is never redistributed by CrossMac and is downloaded separately by the user directly from Apple when they opt in to Mode 2.
