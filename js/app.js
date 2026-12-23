(() => {
    const STORAGE_KEY = "pawfinish_state_v3";
    let bundle = null;
    let state = {
        sponsorPoolRm: 500.0,
        userDailyMatchedRm: 0.0,
        totalDirectRm: 0.0,
        totalMatchedRm: 0.0,
        milestonesFinished: 0,
        filter: "all",
        pets: [],
        receipts: [],
        sessionHashes: [],
        barHistory: [24, 38, 30, 52, 44, 62, 48, 70, 58, 76, 65, 88]
    };
    let activeCheckout = null;
    let lastDraftPet = null;

    function escapeHtml(s) {
        return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    }

    function saveState() {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { }
    }

    function loadSavedState(defaultCatalog) {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && Array.isArray(parsed.pets) && parsed.pets.length > 0) {
                    state = { ...state, ...parsed };
                    return;
                }
            }
        } catch { }
        state.pets = defaultCatalog.map((p) => ({ ...p }));
    }

    function computeMatchEligibility(pet) {
        const rem = Math.max(0, pet.target_rm - pet.raised_rm);
        const pct = pet.target_rm > 0 ? pet.raised_rm / pet.target_rm : 1;
        const eligible =
            rem > 0 &&
            pct >= 0.45 &&
            rem <= 40 &&
            pet.trust_score >= 60 &&
            state.sponsorPoolRm >= 5 &&
            state.userDailyMatchedRm < (bundle?.trust_shield?.max_daily_match_per_user_rm || 50);
        const donorToFinish = eligible ? Math.max(5, Math.ceil(rem / 2)) : Math.max(5, Math.ceil(rem));
        return { rem, pct, eligible, donorToFinish };
    }

    function renderHeroBars() {
        const el = document.getElementById("hero-bars");
        if (!el) return;
        const colors = ["#A7D7C5", "#F3D58D", "#A8CBE8", "#E8A5B8"];
        const maxV = Math.max(...state.barHistory, 20);
        el.innerHTML = state.barHistory.map((v, i) => {
            const h = Math.max(18, Math.round((v / maxV) * 100));
            return `<div class="hero-bar" style="height:${h}%; background:${colors[i % colors.length]};" title="Momentum: ${v}"></div>`;
        }).join("");
    }

    function renderKPIs() {
        document.getElementById("kpi-pool").textContent = `RM ${state.sponsorPoolRm.toFixed(0)}`;
        document.getElementById("kpi-raised").textContent = `RM ${(state.totalDirectRm + state.totalMatchedRm).toFixed(2)}`;
        document.getElementById("kpi-finished").textContent = `${state.milestonesFinished} milestones`;
        const pctPool = Math.round((state.sponsorPoolRm / 500) * 100);
        const poolPctEl = document.getElementById("bento-pool-pct");
        if (poolPctEl) poolPctEl.textContent = `${pctPool}% ready`;
        renderHeroBars();
    }

    function renderFeed() {
        renderKPIs();
        const container = document.getElementById("pet-feed");
        let list = [...state.pets];

        if (state.filter === "finish") list = list.filter((p) => computeMatchEligibility(p).eligible);
        else if (state.filter === "dog") list = list.filter((p) => p.species === "Dog");
        else if (state.filter === "cat") list = list.filter((p) => p.species === "Cat");
        else if (state.filter === "verified") list = list.filter((p) => p.verified_shelter);

        list.sort((a, b) => {
            const ea = computeMatchEligibility(a);
            const eb = computeMatchEligibility(b);
            if (ea.rem === 0 && eb.rem > 0) return 1;
            if (eb.rem === 0 && ea.rem > 0) return -1;
            return b.need_score * (eb.eligible ? 3 : 1) - a.need_score * (ea.eligible ? 3 : 1);
        });

        if (!list.length) {
            container.innerHTML = `
        <div class="card" style="grid-column:1/-1; text-align:center; padding:36px;">
          <h3 style="margin:0 0 6px;">No rescues match this filter</h3>
          <p class="card-sub" style="margin:0 0 14px;">Switch back to view all active Malaysian care milestones.</p>
          <button class="btn btn-dark" style="max-width:190px;" onclick="window.setFilter('all')">Show All Rescues</button>
        </div>`;
            return;
        }

        container.innerHTML = list.slice(0, 24).map((p) => {
            const m = computeMatchEligibility(p);
            const pctInt = Math.min(100, Math.round(m.pct * 100));
            const trustBadge = p.trust_score >= 75
                ? `<span class="badge badge-sage">Trust ${p.trust_score}</span>`
                : `<span class="badge badge-amber">Trust ${p.trust_score}</span>`;
            const finished = m.rem <= 0;
            const secondaryAmt = m.donorToFinish > 5 ? 5 : 10;

            return `
        <article class="card pet-card ${m.eligible ? "finish-zone" : ""}">
          <div class="card-head" style="margin-bottom:0;">
            <div>
              <h3 class="card-title">${escapeHtml(p.name)} <span style="color:var(--ink-3); font-weight:500;">· ${p.species}</span></h3>
              <div class="card-sub">${escapeHtml(p.breed)} · ${p.age_months}m · ${escapeHtml(p.state)}</div>
            </div>
            <div style="display:flex; gap:6px; align-items:center;">
              ${m.eligible ? `<span class="badge badge-amber">1:1 Match</span>` : ""}
              ${trustBadge}
            </div>
          </div>

          <div class="milestone-box">
            <div class="milestone-top">
              <span style="font-weight:600;">${escapeHtml(p.milestone)}</span>
              <span class="mono" style="font-size:0.76rem; color:var(--ink-2);">RM ${p.raised_rm.toFixed(0)} / ${p.target_rm.toFixed(0)} (${pctInt}%)</span>
            </div>
            <div class="progress-track"><div class="progress-fill" style="width:${pctInt}%"></div></div>
            ${finished
                    ? `<div style="font-size:0.76rem; font-weight:600; color:var(--sage-ink);">✓ 100% Funded · Disbursed to shelter ledger</div>`
                    : m.eligible
                        ? `<div style="font-size:0.76rem; font-weight:600; color:var(--amber-ink);">Finish-Line Zone: Give RM ${m.donorToFinish} → Brand matches 1:1 → Hits 100%</div>`
                        : `<div class="card-sub">RM ${m.rem.toFixed(0)} remaining to complete milestone</div>`
                }
          </div>

          <details class="ml-drawer">
            <summary>
              <span>ML Signals · Est. Stay ${p.pred_stay_days}d · Slow Risk ${Math.round(p.pred_slow_prob * 100)}%</span>
              <span>▾</span>
            </summary>
            <div class="ml-grid">
              <div class="ml-stat"><span>Est. Stay</span><strong>${p.pred_stay_days}d</strong></div>
              <div class="ml-stat"><span>Slow Risk</span><strong>${Math.round(p.pred_slow_prob * 100)}%</strong></div>
              <div class="ml-stat"><span>NeedScore</span><strong>${p.need_score}</strong></div>
            </div>
          </details>

          <div class="btn-row">
            ${finished
                    ? `<button class="btn btn-soft" disabled>Milestone Completed</button>`
                    : m.eligible
                        ? `<button class="btn btn-dark" onclick="window.openCheckout('${p.id}', ${m.donorToFinish})">Finish 100% (RM ${m.donorToFinish})</button>
                     <button class="btn btn-soft" onclick="window.openCheckout('${p.id}', ${secondaryAmt})">RM ${secondaryAmt}</button>`
                        : `<button class="btn btn-dark" onclick="window.openCheckout('${p.id}', 10)">Give RM 10</button>
                     <button class="btn btn-soft" onclick="window.openCheckout('${p.id}', 5)">RM 5</button>`
                }
          </div>
        </article>
      `;
        }).join("");
    }

    window.setFilter = (f) => {
        state.filter = f;
        document.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c.dataset.filter === f));
        renderFeed();
    };

    window.openCheckout = (petId, amountRm) => {
        const pet = state.pets.find((p) => p.id === petId);
        if (!pet) return;
        const m = computeMatchEligibility(pet);
        const gift = Math.min(Number(amountRm), Math.max(1, m.rem));
        const maxCapLeft = Math.max(0, (bundle.trust_shield.max_daily_match_per_user_rm || 50) - state.userDailyMatchedRm);
        const matchAdd = m.eligible ? Math.min(gift, state.sponsorPoolRm, maxCapLeft, Math.max(0, m.rem - gift)) : 0;
        const duitNowMdr = Number((gift * 0.0035).toFixed(2));

        activeCheckout = { petId, gift, matchAdd, duitNowMdr };
        document.getElementById("modal-body").innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <h3 style="margin:0; font-family:var(--font-serif); font-size:1.5rem; font-weight:400;">DuitNow QR Sandbox</h3>
        <span class="badge badge-amber">No Real Charge</span>
      </div>
      <div class="card-sub">Supporting <b style="color:var(--ink-1);">${escapeHtml(pet.name)}</b> — ${escapeHtml(pet.milestone)}</div>
      <div class="qr-box">
        <div style="font-weight:700; color:var(--rose-ink);">DuitNow QR · Instant Micro-Rail</div>
        <div class="card-sub" style="margin-top:3px;">0.35% MDR (RM ${duitNowMdr.toFixed(2)}) vs FPX RM 1.50 flat fee</div>
      </div>
      <table>
        <tr><td>Your Micro-Gift</td><td class="mono"><b>RM ${gift.toFixed(2)}</b></td></tr>
        <tr><td>1:1 Corporate Brand Match</td><td class="mono" style="color:var(--amber-ink);"><b>+ RM ${matchAdd.toFixed(2)}</b></td></tr>
        <tr><td>Total Reaching Shelter</td><td class="mono" style="color:var(--sage-ink);"><b>RM ${(gift + matchAdd).toFixed(2)}</b></td></tr>
      </table>
      <div class="card-sub" style="margin-top:10px;">Anti-Bot Guard: Payment-gated match release + SHA-256 micro-PoW + RM50/day cap.</div>
      <div id="checkout-receipt"></div>
      <div class="btn-row" style="margin-top:14px;">
        <button id="confirm-pay-btn" class="btn btn-dark" onclick="window.confirmSimulatedPay()">Confirm Sandbox Gift</button>
        <button class="btn btn-soft" onclick="window.closeCheckout()">Close</button>
      </div>
    `;
        document.getElementById("checkout-modal").classList.add("open");
    };

    window.confirmSimulatedPay = async () => {
        if (!activeCheckout) return;
        const btn = document.getElementById("confirm-pay-btn");
        btn.disabled = true;
        btn.textContent = "Verifying Anti-Bot PoW...";

        const pow = await window.PawFinishML.runMicroPoW(`${activeCheckout.petId}:${Date.now()}`);
        const pet = state.pets.find((p) => p.id === activeCheckout.petId);
        if (!pet) return;

        const totalAdd = activeCheckout.gift + activeCheckout.matchAdd;
        const wasIncomplete = pet.raised_rm < pet.target_rm;
        pet.raised_rm = Math.min(pet.target_rm, pet.raised_rm + totalAdd);
        state.totalDirectRm += activeCheckout.gift;
        state.totalMatchedRm += activeCheckout.matchAdd;
        state.sponsorPoolRm = Math.max(0, state.sponsorPoolRm - activeCheckout.matchAdd);
        state.userDailyMatchedRm += activeCheckout.matchAdd;
        if (wasIncomplete && pet.raised_rm >= pet.target_rm) state.milestonesFinished += 1;
        state.barHistory.push(Math.min(100, 45 + Math.round(totalAdd * 2)));
        if (state.barHistory.length > 14) state.barHistory.shift();

        const receiptId = "PF-" + Math.random().toString(36).substring(2, 8).toUpperCase();
        state.receipts.unshift({ id: receiptId, pet: pet.name, milestone: pet.milestone, gift: activeCheckout.gift, match: activeCheckout.matchAdd });
        saveState();
        renderFeed();

        document.getElementById("checkout-receipt").innerHTML = `
      <div class="receipt-card">
        <b>✓ Instant Tax-Ready Digital Receipt (${receiptId})</b><br>
        Paid: <span class="mono">RM ${activeCheckout.gift.toFixed(2)}</span> + Match: <span class="mono">RM ${activeCheckout.matchAdd.toFixed(2)}</span><br>
        PoW Nonce: <span class="mono">${pow.nonce}</span> (0x${pow.hashPrefix}) · Zero WhatsApp screenshot needed.
      </div>
    `;
        btn.textContent = "Gift Recorded ✓";
    };

    window.closeCheckout = () => {
        document.getElementById("checkout-modal").classList.remove("open");
        activeCheckout = null;
    };

    async function handleLiveScore(e) {
        e.preventDefault();
        const input = {
            name: document.getElementById("f-name").value.trim() || "New Rescue",
            type: document.getElementById("f-type").value,
            age: document.getElementById("f-age").value,
            isMixed: document.getElementById("f-mixed").value,
            vaccinated: document.getElementById("f-vacc").value,
            dewormed: document.getElementById("f-deworm").value,
            sterilized: document.getElementById("f-steril").value,
            health: document.getElementById("f-health").value,
            fee: document.getElementById("f-fee").value,
            photoAmt: document.getElementById("f-photo").files.length ? 2 : 1,
            desc: document.getElementById("f-desc").value
        };

        const adoptPred = window.PawFinishML.predictAdoption(bundle, input);
        const file = document.getElementById("f-photo").files[0] || null;
        const imgInfo = await window.PawFinishML.analyzeImageCanvas(file);
        const pawPred = window.PawFinishML.predictPawpularity(bundle, imgInfo.stats);
        const trust = window.PawFinishML.checkTrustShield(bundle, state.sessionHashes, imgInfo.dhash, input, adoptPred);
        const needScore = Number((adoptPred.predStayDays * adoptPred.dailyCare * (1 - pawPred.score / 100)).toFixed(1));

        lastDraftPet = {
            id: "LIVE-" + Date.now(),
            name: input.name,
            species: Number(input.type) === 1 ? "Dog" : "Cat",
            breed: Number(input.isMixed) === 1 ? "Local Mixed Breed" : "Purebred",
            state: "Selangor",
            age_months: Number(input.age),
            pred_stay_days: adoptPred.predStayDays,
            pred_slow_prob: adoptPred.slowProb,
            est_visibility: pawPred.score,
            need_score: needScore,
            milestone: adoptPred.milestone,
            target_rm: adoptPred.targetRm,
            raised_rm: Math.round(adoptPred.targetRm * 0.65),
            trust_score: trust.trustScore,
            verified_shelter: trust.trustScore >= 75,
            dhash: imgInfo.dhash
        };

        const trustClass = trust.duplicateFlag ? "badge-rose" : (trust.trustScore >= 75 ? "badge-sage" : "badge-amber");
        document.getElementById("live-ml-output").innerHTML = `
      <div class="result-panel">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
          <b style="font-size:0.9rem;">On-Device Inference (${adoptPred.latencyMs} ms · $0.00 API)</b>
          <span class="badge ${trustClass}">Trust ${trust.trustScore}/100</span>
        </div>
        <table>
          <tr><td>Model A · Expected Stay</td><td class="mono"><b>${adoptPred.predStayDays}d</b> (Slow Risk ${Math.round(adoptPred.slowProb * 100)}%)</td></tr>
          <tr><td>Model B · Photo Hygiene</td><td class="mono"><b>${pawPred.score}/100</b> · ${escapeHtml(pawPred.tips[0])}</td></tr>
          <tr><td>Model C · Auto Milestone</td><td><b>${escapeHtml(adoptPred.milestone)}</b> (<span class="mono">RM ${adoptPred.targetRm}</span>)</td></tr>
          <tr><td>Model D · Canvas dHash</td><td class="mono">${imgInfo.dhash || "No photo"} ${trust.duplicateFlag ? "<span style='color:var(--rose-ink); font-weight:700;'>⚠ DUPLICATE PHOTO!</span>" : ""}</td></tr>
        </table>
        ${trust.flags.length ? `<div class="card-sub" style="color:var(--rose-ink); margin-top:8px;">Flags: ${trust.flags.map(escapeHtml).join(" · ")}</div>` : ""}
        <div class="btn-row" style="margin-top:12px;">
          <button type="button" class="btn btn-dark" onclick="window.publishDraftPet()">Add Pet to Finish-Line Feed</button>
        </div>
      </div>
    `;
    }

    window.publishDraftPet = () => {
        if (!lastDraftPet) return;
        if (lastDraftPet.dhash) state.sessionHashes.push(lastDraftPet.dhash);
        state.pets.unshift({ ...lastDraftPet });
        saveState();
        renderFeed();
        window.jumpTab("tab-feed");
    };

    function renderEvidence() {
        const mA = bundle.model_a.metrics;
        const mB = bundle.model_b.metrics;
        const sim = bundle.simulation_summary || [];
        const maxRm = Math.max(...sim.map((r) => r.Total_RM), 1);
        const barColors = ["#E7E5DF", "#A8CBE8", "#E8A5B8", "#A7D7C5"];

        const bars = sim.map((r, i) => {
            const pct = Math.round((r.Total_RM / maxRm) * 100);
            const isWinner = r.Policy.includes("PawFinish");
            return `
        <div style="margin-bottom:14px;">
          <div style="display:flex; justify-content:space-between; font-size:0.82rem; margin-bottom:5px;">
            <span style="font-weight:${isWinner ? 700 : 500};">${escapeHtml(r.Policy)}</span>
            <span class="mono">RM ${r.Total_RM} · ${r["Invisible_Share_%"]}% invisible</span>
          </div>
          <div class="progress-track" style="height:10px;">
            <div class="progress-fill" style="width:${pct}%; background:${barColors[i % barColors.length]};"></div>
          </div>
        </div>
      `;
        }).join("");

        document.getElementById("evidence-content").innerHTML = `
      <div class="card" style="margin-bottom:16px; padding:22px;">
        <h3 style="margin:0 0 10px; font-family:var(--font-serif); font-size:1.6rem; font-weight:400;">Verified Kaggle Notebook Validation</h3>
        <table>
          <tr><td>Model A (5-Fold RescuerID-Group CV)</td><td class="mono">QWK <b>${mA.qwk}</b> · AUC <b>${mA.slow_auc}</b> · Brier <b>${mA.brier}</b></td></tr>
          <tr><td>Model B (Pawpularity Stratified CV)</td><td class="mono">RMSE <b>${mB.rmse}</b> (Honest finding: Ridge 20.58 beat LGBM on pixel stats)</td></tr>
          <tr><td>Browser Artifact Footprint</td><td class="mono"><b>188.2 KB</b> JSON · Zero WASM · Zero Paid APIs</td></tr>
          <tr><td>Operating Cost / 1,000 Active Users</td><td class="mono" style="color:var(--sage-ink);"><b>$0.00 / mo</b> (Static PWA + Client JS)</td></tr>
        </table>
      </div>
      <div class="card" style="padding:22px;">
        <h3 style="margin:0 0 14px; font-family:var(--font-serif); font-size:1.6rem; font-weight:400;">10,000-Session Counterfactual Policy Simulation</h3>
        ${bars}
      </div>
    `;
    }

    window.jumpTab = (tabId) => {
        document.querySelectorAll(".tab-panel").forEach((el) => el.classList.remove("active"));
        document.querySelectorAll(".nav-pill, .mobile-nav-btn").forEach((el) => el.classList.toggle("active", el.dataset.tab === tabId));
        const target = document.getElementById(tabId);
        if (target) target.classList.add("active");
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    function openCmdPalette() {
        const modal = document.getElementById("cmd-modal");
        const input = document.getElementById("cmd-input");
        modal.classList.add("open");
        input.value = "";
        renderCmdList("");
        setTimeout(() => input.focus(), 40);
    }

    function closeCmdPalette() { document.getElementById("cmd-modal").classList.remove("open"); }

    function renderCmdList(query) {
        const q = (query || "").toLowerCase().trim();
        const actions = [
            { label: "Filter: Finish-Line 1:1 Matched Rescues", hint: "Filter", run: () => { window.jumpTab("tab-feed"); window.setFilter("finish"); } },
            { label: "Open Live On-Device ML & Trust Lab", hint: "Tab", run: () => window.jumpTab("tab-studio") },
            { label: "Open Kaggle Benchmarks & Simulation", hint: "Tab", run: () => window.jumpTab("tab-evidence") },
            { label: "Reset Sandbox Demo State", hint: "Action", run: () => { localStorage.removeItem(STORAGE_KEY); location.reload(); } }
        ];
        const petHits = state.pets
            .filter((p) => !q || `${p.name} ${p.breed} ${p.state} ${p.milestone}`.toLowerCase().includes(q))
            .slice(0, 6)
            .map((p) => ({
                label: `${p.name} (${p.species}) — ${p.milestone}`,
                hint: `RM ${p.raised_rm}/${p.target_rm}`,
                run: () => { window.jumpTab("tab-feed"); window.openCheckout(p.id, computeMatchEligibility(p).donorToFinish); }
            }));

        const items = [...actions.filter((a) => !q || a.label.toLowerCase().includes(q)), ...petHits];
        const listEl = document.getElementById("cmd-list");
        listEl.innerHTML = items.length
            ? items.map((it, idx) => `<button class="cmd-item" data-idx="${idx}"><span>${escapeHtml(it.label)}</span><span class="kbd">${escapeHtml(it.hint)}</span></button>`).join("")
            : `<div class="card-sub" style="padding:14px; text-align:center;">No matching commands or rescues.</div>`;

        listEl.querySelectorAll(".cmd-item").forEach((btn, idx) => {
            btn.addEventListener("click", () => { closeCmdPalette(); items[idx].run(); });
        });
    }

    async function init() {
        if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => { });
        try {
            const res = await fetch("./data/model_bundle.json");
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            bundle = await res.json();
            loadSavedState(bundle.catalog || []);
            renderFeed();
            renderEvidence();
        } catch (err) {
            document.getElementById("pet-feed").innerHTML = `<div class="card"><b>Could not load model_bundle.json</b> (${escapeHtml(err.message)})</div>`;
        }

        document.querySelectorAll(".chip").forEach((b) => b.addEventListener("click", () => window.setFilter(b.dataset.filter)));
        document.querySelectorAll(".nav-pill, .mobile-nav-btn").forEach((b) => b.addEventListener("click", () => window.jumpTab(b.dataset.tab)));
        document.getElementById("live-score-form").addEventListener("submit", handleLiveScore);
        document.getElementById("f-photo").addEventListener("change", (e) => {
            const f = e.target.files[0];
            document.getElementById("f-photo-label").textContent = f ? f.name : "Tap to choose photo (optional)";
        });
        document.getElementById("reset-demo-btn").addEventListener("click", () => { localStorage.removeItem(STORAGE_KEY); location.reload(); });
        document.getElementById("open-cmd-btn").addEventListener("click", openCmdPalette);
        document.getElementById("cmd-input").addEventListener("input", (e) => renderCmdList(e.target.value));
        document.getElementById("cmd-modal").addEventListener("click", (e) => { if (e.target.id === "cmd-modal") closeCmdPalette(); });
        document.getElementById("checkout-modal").addEventListener("click", (e) => { if (e.target.id === "checkout-modal") window.closeCheckout(); });

        document.addEventListener("keydown", (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openCmdPalette(); }
            else if (e.key === "Escape") { closeCmdPalette(); window.closeCheckout(); }
        });
    }

    window.addEventListener("DOMContentLoaded", init);
})();
