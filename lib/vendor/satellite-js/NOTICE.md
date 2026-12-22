# Vendored satellite.js 7.2.0 (JavaScript runtime only)

Source: https://github.com/shashwatak/satellite-js  
Package: `satellite.js@7.2.0` (MIT), see `LICENSE.md`.

This copy includes the published `dist/` JavaScript modules used for SGP4/SDP4
(`json2satrec`, `propagate`, `gstime`, coordinate transforms). The package WASM
runtime is omitted because it imports Node builtins and is not needed in the
browser. No algorithmic changes were made.
