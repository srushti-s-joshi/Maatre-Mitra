# Maatre Mitra (ಮಾತ್ರೆ ಮಿತ್ರ)

A Kannada + English voice medicine helper (both languages shown and spoken together) for elderly patients. A family member or pharmacist saves the doctor's confirmed instructions. The patient asks "Eega naanu yaava maatre tagobeku?" and hears which medicine is due. It never gives medical advice or changes a dose.

## Run
```
docker compose up --build
```
Open http://localhost:3000 in **Google Chrome** (internet needed for speech recognition).

## Notes
- No API keys needed (see `.env.example`).
- Speech recognition: Chrome's built-in Web Speech API, `kn-IN`.
- Spoken Kannada replies need a Kannada voice on the device. If missing, the app shows a notice and still shows every answer as text.
- Data is stored on the device (localStorage). Reminders work while the app is open.
- The sample medicines are fictional.
- Prescription photos are stored on the device. Text read from them (Tesseract.js, needs internet) is only a suggestion; every medicine is still checked and confirmed before saving.
