# OwnIt V1.9.1

The workspace and the standalone demo support English and Simplified Chinese. English is the supported language for Agentaus output. Use the interface and learning language settings independently. The material, learner answer and evidence excerpts stay in their original wording. [Language support](LANGUAGES.md) · [Offline demo](try/index.html) · [中文使用指南](../README.zh-CN.md)

- In tutoring, **Unpack a term or sentence** opens an editable question. Keep the original technical wording and ask in Chinese or English. OwnIt uses the usual tutor request and sharing preview.
- When the experimental Chinese mode returns unreadable, empty, truncated or unsuitable output, keep your draft and choose English if you want to continue. A new preview requires your approval. An unsuccessful assessment adds no evidence.
- The existing synthetic Agentaus case used Chinese material, a Chinese answer and English AI output. The browser regression replays its saved responses. Credential-free CI also checks both interfaces, older SQLite sessions, the standalone demo and core revision and return journeys. The evidence covers application behavior on those cases. Human learning and reliable Chinese AI output still need separate evidence. [Bilingual verification](BILINGUAL-VALIDATION.md) · [Quality workflow](https://github.com/ElliotCui1017/OwnIt/actions/workflows/quality.yml)

## Release and rollback

Download the pinned source archive or open the demo HTML directly. The original V1.8.1 screening snapshot remains available at `a0e41ba`. The public source has its own history. The managed local release shares the reviewed source and retains the earlier local version history. [V1.9.1 source ZIP](https://github.com/ElliotCui1017/OwnIt/archive/refs/tags/v1.9.1.zip) · [V1.8.1 screening snapshot](https://github.com/ElliotCui1017/OwnIt/tree/a0e41ba2e833013c51cd4814d22e0c1dceed46b6) · [V1.9.0 release record](V19-RELEASE.md)

The managed Windows checkout serves `127.0.0.1:4328` and uses its existing SQLite workspace. The launcher verifies a database backup before switching versions. V1.9.1 requires no storage migration.

```powershell
./scripts/stable.ps1 -Action Start -Revision v1.9.1
./scripts/stable.ps1 -Action Status
```

To roll back on the internal managed checkout, run `./scripts/stable.ps1 -Action Start -Revision v1.9.0`. A direct `npm start` works from an extracted source archive. [Package and backup instructions](../CONTRIBUTING.md)
