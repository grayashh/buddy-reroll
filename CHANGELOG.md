# Changelog

## [0.8.1](https://github.com/grayashh/buddy-reroll/compare/v0.8.0...v0.8.1) (2027-01-01)


### Bug Fixes

* distinguish saved April seeds from selectable buddies ([#31](https://github.com/grayashh/buddy-reroll/issues/31)) ([e94f43b](https://github.com/grayashh/buddy-reroll/commit/e94f43b08c981bcbe8bd5e675842ed7612de6992))

## [0.8.0](https://github.com/grayashh/buddy-reroll/compare/v0.7.0...v0.8.0) (2026-12-23)


### Features

* unify the terminal picker and keep Winter rolls across Claude updates ([f08e70a](https://github.com/grayashh/buddy-reroll/commit/f08e70a6ab0d1d462bbb450aa7742a438a57c9e5))

## [0.7.0](https://github.com/grayashh/buddy-reroll/compare/v0.6.0...v0.7.0) (2026-12-22)


### Features

* support macOS bundle launchers and compatible future Claude Code 2.1 patches ([0775a0d](https://github.com/grayashh/buddy-reroll/commit/0775a0dc75090d6e28f3c79a61c5b78a80c6501c))

## [0.6.0](https://github.com/grayashh/buddy-reroll/compare/v0.5.2...v0.6.0) (2026-12-22)


### Features

* save Winter rolls to claude with verified backup and restore ([0e529e8](https://github.com/grayashh/buddy-reroll/commit/0e529e88ad46c415b1562a2b8e1de9514a77091d))

## [0.5.2](https://github.com/grayashh/buddy-reroll/compare/v0.5.1...v0.5.2) (2026-12-21)


### Bug Fixes

* show live picker previews and suggest unused Winter export names ([67d207a](https://github.com/grayashh/buddy-reroll/commit/67d207aae1b916aa07514362ac7e7c78750a53ee))

## [0.5.1](https://github.com/grayashh/buddy-reroll/compare/v0.5.0...v0.5.1) (2026-12-21)


### Bug Fixes

* use saved April seeds and support Winter on Claude Code 2.1.351–2.1.353 ([1a8235b](https://github.com/grayashh/buddy-reroll/commit/1a8235bccb8f5a590d5be60a4007bc32677a5795)), see [#22](https://github.com/grayashh/buddy-reroll/issues/22)

## [0.5.0](https://github.com/grayashh/buddy-reroll/compare/v0.4.1...v0.5.0) (2026-12-17)


### Features

* add buddy-reroll update for global npm, Bun and pnpm installs ([6e0110f](https://github.com/grayashh/buddy-reroll/commit/6e0110f34fd8dd0b5a3ac39ad03caaa75bea6fd7))

## [0.4.1](https://github.com/grayashh/buddy-reroll/compare/v0.4.0...v0.4.1) (2026-12-16)


### Bug Fixes

* **release:** restore npm provenance and verify the published package ([cece2e5](https://github.com/grayashh/buddy-reroll/commit/cece2e51ae1d502de14e92478b1b61c99a0b4cf6))

## [0.4.0](https://github.com/grayashh/buddy-reroll/compare/v0.3.8...v0.4.0) (2026-12-16)


### ⚠ BREAKING CHANGES

* Automatic binary patching and --hook are retired. Use --unhook to remove the old startup command. Winter exports require a new --output path or an interactive confirmation. --restore now restores the original April seed.

### Features

* restore April and Winter 2026 buddy rerolls ([a7d1fe2](https://github.com/grayashh/buddy-reroll/commit/a7d1fe2b2cc1cddce51471a2a84da851a8ee6e34))

## [0.3.8](https://github.com/grayashh/buddy-reroll/compare/v0.3.7...v0.3.8) (2026-04-07)


### Bug Fixes

* detect Claude runtime and use matching hash function ([6c29191](https://github.com/grayashh/buddy-reroll/commit/6c291918028783951cde9274763848c442b9b219)), closes [#17](https://github.com/grayashh/buddy-reroll/issues/17)

## [0.3.7](https://github.com/grayashh/buddy-reroll/compare/v0.3.6...v0.3.7) (2026-04-05)


### Bug Fixes

* replace misleading percentage progress with time-based display ([5575e2a](https://github.com/grayashh/buddy-reroll/commit/5575e2ade770e1ecc2bc671dda484322d5fc2e3f))

## [0.3.6](https://github.com/grayashh/buddy-reroll/compare/v0.3.5...v0.3.6) (2026-04-05)


### Bug Fixes

* findCurrentSalt accepts purely-alphabetic patched salts ([#12](https://github.com/grayashh/buddy-reroll/issues/12)) ([209c598](https://github.com/grayashh/buddy-reroll/commit/209c598fb66ec61321e5b0170fa2060b0f97ebc3))
* revert to wyhash — Claude Code binary uses Bun.hash, not FNV-1a ([0a68c02](https://github.com/grayashh/buddy-reroll/commit/0a68c026ca407a670249fcb2be13983f3aa46c7a))

## [0.3.5](https://github.com/grayashh/buddy-reroll/compare/v0.3.4...v0.3.5) (2026-04-04)


### Bug Fixes

* use FNV-1a hash to match Claude Code binary ([aa77a3a](https://github.com/grayashh/buddy-reroll/commit/aa77a3a639deb40beb2738a1e14c54bd9a7606c7))

## [0.3.4](https://github.com/grayashh/buddy-reroll/compare/v0.3.3...v0.3.4) (2026-04-02)


### Bug Fixes

* harden all user-facing code paths against corruption, exit, and data loss ([653b29c](https://github.com/grayashh/buddy-reroll/commit/653b29ca173056c3fccd66e50a5dcc965dc86f8e))
* production hardening — rollback-safe patch, atomic config writes, cancel-safe search ([3169fb9](https://github.com/grayashh/buddy-reroll/commit/3169fb98796ca0fdf147ae330b18f95baa497127))

## [0.3.3](https://github.com/grayashh/buddy-reroll/compare/v0.3.2...v0.3.3) (2026-04-02)


### Bug Fixes

* use correct Claude Code hook format (matcher+hooks object), auto-fix permissions in --doctor ([f71315c](https://github.com/grayashh/buddy-reroll/commit/f71315ca2ee91bff3a390acd92a56edc75116139))

## [0.3.2](https://github.com/grayashh/buddy-reroll/compare/v0.3.1...v0.3.2) (2026-04-02)


### Bug Fixes

* preserve file permissions after patch, force exit on DoneStep keypress ([8cb32c3](https://github.com/grayashh/buddy-reroll/commit/8cb32c3bc39b242302a065cbc5b60b0b5697c12f))

## [0.3.1](https://github.com/grayashh/buddy-reroll/compare/v0.3.0...v0.3.1) (2026-04-02)


### Bug Fixes

* deep review — interactive parallel search, state machine gaps, estimator bug, terminology ([f310335](https://github.com/grayashh/buddy-reroll/commit/f3103357f53a277df1f45f8eb08c6f40a79df465))
* patch verification, auto-hook by default, friendlier messages, worker error reporting ([2994335](https://github.com/grayashh/buddy-reroll/commit/299433570542802e30242cc89f976363a27b9592))

## [0.3.0](https://github.com/grayashh/buddy-reroll/compare/v0.2.1...v0.3.0) (2026-04-02)


### Features

* multi-worker search, stats customization, auto-patch hooks, Node.js interactive fallback ([6b9a89a](https://github.com/grayashh/buddy-reroll/commit/6b9a89a0c824093b645f9eaa23675d0d789c9a67))

## [0.2.1](https://github.com/grayashh/buddy-reroll/compare/v0.2.0...v0.2.1) (2026-04-01)


### Bug Fixes

* Windows compatibility, UI bugs, code cleanup ([2db4c95](https://github.com/grayashh/buddy-reroll/commit/2db4c95e8d50b42e136916bc78c211726a248e9b))

## [0.2.0](https://github.com/grayashh/buddy-reroll/compare/v0.1.1...v0.2.0) (2026-04-01)


### Features

* add Ink-based interactive UI with persistent sprite preview ([3247d17](https://github.com/grayashh/buddy-reroll/commit/3247d17bc2e074a237785f0c6d116dff4e041ef4))

## [0.1.1](https://github.com/grayashh/buddy-reroll/compare/v0.1.0...v0.1.1) (2026-04-01)


### Bug Fixes

* salt detection, Bun runtime check, process detection, config path ([e316416](https://github.com/grayashh/buddy-reroll/commit/e3164167b68101e02e14e128c33d2349d30050e2))
