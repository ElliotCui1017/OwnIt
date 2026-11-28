# OwnIt V1.9.0

V1.9 adds a supported English and Simplified Chinese interface, an independent learning-language choice and a bilingual standalone demo. English remains the supported language for live Agentaus output. A real synthetic run completed source checking, mapping, tutoring, assessment and a second assessment check using Chinese original material, a Chinese answer and English AI output. Chinese AI output remains an explicitly selected experiment. [Language support](LANGUAGES.md) · [Verification](BILINGUAL-VALIDATION.md)

The release adds no runtime dependency or storage migration. Source text, answers and history are preserved. The managed Windows service uses the same `127.0.0.1:4328` endpoint and stages the committed source. The manager takes a verified SQLite backup before switching. The Version 1.8.1 screening snapshot is available at its original SHA. [Release and backup instructions](../CONTRIBUTING.md) · [Screening snapshot](https://github.com/ElliotCui1017/OwnIt/tree/a0e41ba2e833013c51cd4814d22e0c1dceed46b6)

```powershell
./scripts/stable.ps1 -Action Start -Revision v1.9.0
./scripts/stable.ps1 -Action Status
```

To return to the previous managed revision:

```powershell
./scripts/stable.ps1 -Action Start -Revision v1.8.1
```
