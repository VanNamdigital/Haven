# Plugins and licensing

Haven CE is distributed under **AGPL-3.0-only**. This guide grants no blanket
linking or proprietary-plugin exception and cannot waive rights held by xeokit
or other third-party authors.

The standalone manifest/schema/interface files in `plugin-sdk/` are Apache-2.0
(see that directory's LICENSE/NOTICE). This permits reuse of those interface
files under their own terms; it does not by itself determine the licensing of
an integrated plugin or a combined application.

A plugin included in, derived from, or linked with AGPL-covered application code
must be assessed under the applicable copyleft conditions. Separate programs
communicating through a standard API may have separate licensing; an API label
alone does not decide that boundary. Retain dependency notices and review the
actual integration before distributing or offering modified software over a network.

The bundled PDF watermark plugin is MIT; its Noto font is OFL-1.1. Independent
permissive components keep those licenses when included in the AGPL application.
A commercial agreement with Haven cannot replace permissions required from
third-party copyright holders. See [third-party notices](../THIRD_PARTY_NOTICES.md).
