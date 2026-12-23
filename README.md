# PawFinish MY — Zero-Cost On-Device ML Micro-Fundraising PWA

**Submission for Kaggle PetFinder.my – AI Fur Good Hackathon**

PawFinish converts overlooked Malaysian rescue pets into verifiable micro-care milestones (RM15–RM180), dynamically rations corporate **1:1 brand matching** to push high-need pets into the behavioral **Completion-Effect Finish-Line Zone**, and protects donors with an in-browser **Trust Shield** (64-bit Canvas `dHash` duplicate-photo detector + listing anomaly scorer).

## Key Highlights
- **$0.00 Hosting & Inference Cost / 1,000 Active Users:** Compact LightGBM + TF-IDF Ridge + `dHash` bundle (`188.2 KB` JSON) runs 100% client-side in Vanilla JS (<5 ms/prediction).
- **Leak-Free Validation:** Model A validated with 5-Fold `StratifiedGroupKFold` grouped strictly by `RescuerID` (QWK `0.2391`, Slow-Adopt AUC `0.6914`, Brier `0.2228`).
- **Simulated Payments:** Sandbox DuitNow QR checkout with anti-bot SHA-256 micro-PoW and RM50/day user match cap (zero real charges).

## Local Run
Open `index.html` with any static server (e.g., VS Code Live Server or `python -m http.server 8000`).

## Licenses
- Source code & ML pipeline: **MIT License** (`LICENSE`)
- Documentation & Writeup: **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/)