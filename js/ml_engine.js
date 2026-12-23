window.PawFinishML = (() => {
    function evalTree(node, x) {
        let cur = node;
        while (cur && cur.v === undefined) {
            cur = x[cur.f] <= cur.t ? cur.l : cur.r;
        }
        return cur ? cur.v : 0;
    }

    function softmax(arr) {
        const m = Math.max(...arr);
        const exps = arr.map((v) => Math.exp(v - m));
        const s = exps.reduce((a, b) => a + b, 0) || 1;
        return exps.map((v) => v / s);
    }

    function computeTfidfRisk(text, tfidf) {
        const clean = (text || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ");
        const tokens = clean.split(/\s+/).filter((t) => t.length >= 2);
        const counts = {};
        for (const tok of tokens) {
            if (Object.prototype.hasOwnProperty.call(tfidf.vocab, tok)) {
                const idx = tfidf.vocab[tok];
                counts[idx] = (counts[idx] || 0) + 1;
            }
        }
        let normSq = 0;
        const vals = {};
        for (const [idxStr, cnt] of Object.entries(counts)) {
            const idx = Number(idxStr);
            const w = cnt * tfidf.idf[idx];
            vals[idx] = w;
            normSq += w * w;
        }
        const norm = Math.sqrt(normSq) || 1;
        let score = tfidf.intercept;
        for (const [idxStr, w] of Object.entries(vals)) {
            score += (w / norm) * tfidf.coef[Number(idxStr)];
        }
        return score;
    }

    function predictAdoption(bundle, input) {
        const mA = bundle.model_a;
        const type = Number(input.type || 1);
        const age = Math.min(Math.max(Number(input.age || 12), 0), 240);
        const logAge = Math.log1p(age);
        const gender = Number(input.gender || 1);
        const maturity = Number(input.maturity || 2);
        const fur = Number(input.fur || 1);
        const vacc = Number(input.vaccinated || 2);
        const deworm = Number(input.dewormed || 2);
        const steril = Number(input.sterilized || 2);
        const health = Number(input.health || 1);
        const qty = Math.min(Math.max(Number(input.quantity || 1), 1), 20);
        const fee = Math.min(Math.max(Number(input.fee || 0), 0), 1000);
        const hasFee = fee > 0 ? 1 : 0;
        const photoAmt = Math.min(Math.max(Number(input.photoAmt || 1), 0), 30);
        const videoAmt = Number(input.videoAmt || 0);
        const isMixed = Number(input.isMixed ?? 1);
        const breedFreq = isMixed ? (mA.breed_freq_top["307"] || 0.39) : 0.02;
        const stateFreq = mA.state_freq_map[String(input.stateId || "41326")] || 0.25;
        const medGap = (vacc !== 1 ? 1 : 0) + (deworm !== 1 ? 1 : 0) + (steril !== 1 ? 1 : 0);

        const nameStr = (input.name || "").trim();
        const hasName = nameStr.length >= 2 && !["no name", "unnamed", "none", "n/a"].includes(nameStr.toLowerCase()) ? 1 : 0;
        const desc = (input.desc || "").trim();
        const descLen = Math.min(desc.length, 3000);
        const descWords = desc ? Math.min(desc.split(/\s+/).length, 600) : 0;
        const descDigits = Math.min((desc.match(/\d/g) || []).length, 50);
        const descLow = desc.toLowerCase();
        let urgencyHits = 0;
        for (const w of mA.urgency_words) {
            if (descLow.includes(w)) urgencyHits += 1;
        }
        const textRisk = computeTfidfRisk(desc, mA.tfidf);

        // Exact 25-feature order matching Phase 2 Kaggle Notebook
        const x = [
            type, age, logAge, gender, maturity, fur, vacc, deworm, steril, health,
            qty, fee, hasFee, photoAmt, videoAmt, isMixed, breedFreq, stateFreq,
            medGap, hasName, descLen, descWords, descDigits, urgencyHits, textRisk
        ];

        const raw = [0, 0, 0, 0, 0];
        const t0 = performance.now();
        for (let i = 0; i < mA.trees.length; i++) {
            raw[i % 5] += evalTree(mA.trees[i], x);
        }
        const latencyMs = performance.now() - t0;
        const probs = softmax(raw);
        const predStayDays = probs.reduce((acc, p, idx) => acc + p * mA.class_midpoint_days[idx], 0);
        const slowProb = probs[3] + probs[4];

        // Assign active Malaysian shelter micro-milestone
        const isDog = type === 1;
        let dailyCare = isDog ? 2.5 : 1.5;
        if (health >= 2) dailyCare += 2.0;
        let milestone = "30-Day Shelter Food & Care";
        let targetRm = 30;
        if (deworm !== 1) { milestone = "Deworming & Parasite Care"; targetRm = 15; }
        else if (vacc !== 1) { milestone = "Core Vaccination Dose"; targetRm = 45; }
        else if (steril !== 1 && age >= 5) {
            milestone = isDog ? "Dog Spay/Neuter (Subsidized)" : "Cat Spay/Neuter (Subsidized)";
            targetRm = isDog ? 180 : 120;
        }

        return {
            probs,
            predStayDays: Number(predStayDays.toFixed(1)),
            slowProb: Number(slowProb.toFixed(3)),
            dailyCare,
            milestone,
            targetRm,
            urgencyHits,
            latencyMs: Number(latencyMs.toFixed(2))
        };
    }

    function analyzeImageCanvas(file) {
        return new Promise((resolve) => {
            if (!file) {
                resolve({ stats: [0.48, 0.22, 0.08, 0.25, 1.0], dhash: null, previewUrl: null });
                return;
            }
            const reader = new FileReader();
            reader.onload = () => {
                const img = new Image();
                img.onload = () => {
                    try {
                        const aspect = Math.min(Math.max(img.width / Math.max(img.height, 1), 0.4), 2.5);
                        // 1) 64x64 browser-compatible stats matching Cell 3
                        const c64 = document.createElement("canvas");
                        c64.width = 64; c64.height = 64;
                        const ctx64 = c64.getContext("2d");
                        ctx64.drawImage(img, 0, 0, 64, 64);
                        const d64 = ctx64.getImageData(0, 0, 64, 64).data;
                        const gray = new Float32Array(64 * 64);
                        let sumG = 0, satSum = 0, satCnt = 0;
                        for (let y = 0; y < 64; y++) {
                            for (let x = 0; x < 64; x++) {
                                const p = (y * 64 + x) * 4;
                                const r = d64[p] / 255, g = d64[p + 1] / 255, b = d64[p + 2] / 255;
                                const gv = 0.299 * r + 0.587 * g + 0.114 * b;
                                gray[y * 64 + x] = gv;
                                sumG += gv;
                                if (x >= 16 && x < 48 && y >= 16 && y < 48) {
                                    satSum += Math.max(r, g, b) - Math.min(r, g, b);
                                    satCnt++;
                                }
                            }
                        }
                        const brightness = sumG / (64 * 64);
                        let varSum = 0;
                        for (let i = 0; i < gray.length; i++) {
                            const diff = gray[i] - brightness;
                            varSum += diff * diff;
                        }
                        const contrast = Math.sqrt(varSum / gray.length);
                        let gx = 0, gy = 0;
                        for (let y = 0; y < 64; y++) {
                            for (let x = 0; x < 63; x++) gx += Math.abs(gray[y * 64 + x + 1] - gray[y * 64 + x]);
                        }
                        for (let y = 0; y < 63; y++) {
                            for (let x = 0; x < 64; x++) gy += Math.abs(gray[(y + 1) * 64 + x] - gray[y * 64 + x]);
                        }
                        const sharpness = gx / (64 * 63) + gy / (63 * 64);
                        const centerSat = satSum / Math.max(satCnt, 1);

                        // 2) 9x8 64-bit dHash matching Cell 5
                        const c9 = document.createElement("canvas");
                        c9.width = 9; c9.height = 8;
                        const ctx9 = c9.getContext("2d");
                        ctx9.drawImage(img, 0, 0, 9, 8);
                        const d9 = ctx9.getImageData(0, 0, 9, 8).data;
                        let bits = 0n;
                        for (let y = 0; y < 8; y++) {
                            for (let x = 0; x < 8; x++) {
                                const p1 = (y * 9 + x) * 4;
                                const p2 = (y * 9 + x + 1) * 4;
                                const g1 = 0.299 * d9[p1] + 0.587 * d9[p1 + 1] + 0.114 * d9[p1 + 2];
                                const g2 = 0.299 * d9[p2] + 0.587 * d9[p2 + 1] + 0.114 * d9[p2 + 2];
                                bits = (bits << 1n) | (g1 > g2 ? 1n : 0n);
                            }
                        }
                        const dhash = bits.toString(16).padStart(16, "0");
                        resolve({ stats: [brightness, contrast, sharpness, centerSat, aspect], dhash, previewUrl: reader.result });
                    } catch (e) {
                        resolve({ stats: [0.48, 0.22, 0.08, 0.25, 1.0], dhash: null, previewUrl: null });
                    }
                };
                img.onerror = () => resolve({ stats: [0.48, 0.22, 0.08, 0.25, 1.0], dhash: null, previewUrl: null });
                img.src = reader.result;
            };
            reader.readAsDataURL(file);
        });
    }

    function predictPawpularity(bundle, stats, flags = {}) {
        const blurFlag = stats[2] < 0.045 ? 1 : 0;
        const x = [
            flags.focus ?? 0, flags.eyes ?? 1, flags.face ?? 1, flags.near ?? 0,
            flags.action ?? 0, flags.accessory ?? 0, flags.group ?? 0, flags.collage ?? 0,
            flags.human ?? 0, flags.occlusion ?? 0, flags.info ?? 0, blurFlag,
            stats[0], stats[1], stats[2], stats[3], stats[4]
        ];
        let pred = 0;
        for (const tr of bundle.model_b.trees) pred += evalTree(tr, x);
        pred = Math.min(Math.max(pred, 1), 100);
        const tips = [];
        if (stats[0] < 0.28) tips.push("Photo is dark — shoot in natural daylight.");
        if (stats[2] < 0.05) tips.push("Photo looks blurry — tap pet's eyes to focus.");
        if (stats[1] < 0.14) tips.push("Low contrast — use a cleaner background.");
        if (!tips.length) tips.push("Good photo clarity & framing for shelter cards.");
        return { score: Number(pred.toFixed(1)), tips };
    }

    function hammingDistanceHex(h1, h2) {
        try {
            let x = BigInt("0x" + h1) ^ BigInt("0x" + h2);
            let dist = 0;
            while (x > 0n) { dist += Number(x & 1n); x >>= 1n; }
            return dist;
        } catch { return 64; }
    }

    function checkTrustShield(bundle, sessionHashes, dhash, input, adoptPred) {
        let minHamming = 64;
        let duplicateFlag = false;
        if (dhash) {
            const allHashes = [...(bundle.trust_shield.dhash_index || []), ...(sessionHashes || [])];
            for (const h of allHashes) {
                const d = hammingDistanceHex(dhash, h);
                if (d < minHamming) minHamming = d;
            }
            if (minHamming <= (bundle.trust_shield.hamming_threshold || 10)) duplicateFlag = true;
        }
        let trust = 90;
        const flags = [];
        if (duplicateFlag) { trust -= 45; flags.push(`Recycled/duplicate photo detected (dHash distance ${minHamming} ≤ 10)`); }
        if (Number(input.fee || 0) > 300) { trust -= 15; flags.push("High adoption fee (>RM300) flagged for manual review"); }
        if (adoptPred.urgencyHits >= 5) { trust -= 12; flags.push("Excessive urgency keyword density"); }
        if ((input.desc || "").trim().length < 15) { trust -= 10; flags.push("Very short rescue description"); }
        return {
            trustScore: Math.max(15, Math.min(98, trust)),
            duplicateFlag,
            minHamming,
            flags
        };
    }

    async function runMicroPoW(payloadStr) {
        // Lightweight client-side SHA-256 anti-bot proof-of-work (<20ms on Android)
        const enc = new TextEncoder();
        for (let nonce = 0; nonce < 5000; nonce++) {
            const buf = await crypto.subtle.digest("SHA-256", enc.encode(`${payloadStr}:${nonce}`));
            const firstByte = new Uint8Array(buf)[0];
            if (firstByte < 16) return { nonce, hashPrefix: firstByte.toString(16).padStart(2, "0") };
        }
        return { nonce: 0, hashPrefix: "00" };
    }

    return { predictAdoption, analyzeImageCanvas, predictPawpularity, checkTrustShield, runMicroPoW };
})();