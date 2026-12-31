(function () {
  "use strict";

  const SHORTCUT_NAME = "匯入首爾2027提醒事項";
  const SHOPPING_KEYWORDS = [
    "Olive Young",
    "NYU NYU",
    "뉴뉴",
    "ARTBOX",
    "樂天超市",
    "ZETTAPLEX",
    "Lotte Super",
    "KWANGYA",
    "GoTo Mall",
    "高速巴士地下街",
    "OFF pharmacy",
    "hetras",
    "SW19",
    "OIMU",
    "BLUEELEPHANT",
    "C.T RECORD",
    "Buruttrak",
    "大創",
    "DAISO",
    "人生四格",
    "key 圈",
    "鑰匙圈",
    "護照套",
    "鍵盤",
    "拖鞋",
    "飯碗",
    "軍隊",
    "筷子",
    "DIY",
    "藥妝",
    "伴手禮",
    "唱片行",
    "購物"
  ];

  let previewFormat = "json";
  let lastFocusedEl = null;

  function getCtx() {
    return window.SEOUL_EXPORT_CTX || {};
  }

  function isAltPlan(ctx) {
    return (
      typeof ctx.getDayPlanSource === "function" &&
      ctx.getDayPlanSource() === "alt" &&
      Array.isArray(window.ALT_DAYS_DATA)
    );
  }

  function shortDayTitle(title) {
    const clean = String(title || "").split("→")[0].trim();
    return clean.length > 14 ? clean.slice(0, 14) + "…" : clean;
  }

  function matchesShopping(text) {
    const hay = String(text || "").toLowerCase();
    return SHOPPING_KEYWORDS.some((kw) => hay.includes(kw.toLowerCase()));
  }

  function getCustomItemsSafe() {
    if (window.SEOUL_COLLAB && typeof window.SEOUL_COLLAB.getCustomItems === "function") {
      return window.SEOUL_COLLAB.getCustomItems();
    }
    return [];
  }

  function buildDaySections(ctx) {
    const days = Array.isArray(ctx.DAYS_DATA) ? ctx.DAYS_DATA : [];
    const customItems = getCustomItemsSafe();
    const sections = days.map((base) => {
      const d = typeof ctx.getDayObj === "function" ? ctx.getDayObj(base) : base;
      const group = `DAY ${d.day}｜${d.date} ${shortDayTitle(d.title)}`;
      const items = (d.items || []).map((it) => {
        const parts = [
          it.segmentBadge,
          it.address,
          it.hours,
          it.transitNote,
          it.foodTip ? `無牛美食：${it.foodTip}` : ""
        ].filter(Boolean);
        return {
          title: it.name,
          notes: parts.join("｜")
        };
      });

      const dayCustom = customItems.filter(
        (c) => (c.type === "food" || c.type === "photo") && c.day === `D${d.day}`
      );
      dayCustom.forEach((c) => {
        const tag = c.type === "photo" ? "[自訂機位]" : "[自訂美食]";
        const extra =
          c.type === "photo"
            ? [c.bestTime, c.focalLength, c.note]
            : [c.noBeefConfirmed ? "無牛確認" : "", c.note];
        if (typeof c.lat === "number" && typeof c.lng === "number") {
          extra.push(`座標：${c.lat.toFixed(5)},${c.lng.toFixed(5)}`);
        }
        items.push({
          title: `${tag} ${c.title}`,
          notes: extra.filter(Boolean).join("｜")
        });
      });

      const mealLabels = [
        ["breakfast", "早餐"],
        ["lunch", "午餐"],
        ["snack", "點心"],
        ["dinner", "晚餐"]
      ];
      if (d.meals && typeof d.meals === "object") {
        mealLabels.forEach(([key, label]) => {
          const val = (d.meals[key] || "").trim();
          if (val) {
            items.push({
              title: `【${label}】${val}`,
              notes: `Day ${d.day}（${d.date}）餐食安排`
            });
          }
        });
      }

      if (Array.isArray(d.alerts) && d.alerts.length) {
        items.push({
          title: `⚠️ Day ${d.day} 關鍵提醒`,
          notes: d.alerts.join("｜")
        });
      }

      return { group, items };
    });

    const flexCustom = customItems.filter(
      (c) => (c.type === "food" || c.type === "photo") && (!c.day || c.day === "ALL")
    );
    if (flexCustom.length) {
      sections.push({
        group: "共用自訂美食＆攝影機位（彈性／未排程）",
        items: flexCustom.map((c) => {
          const tag = c.type === "photo" ? "[自訂機位]" : "[自訂美食]";
          const extra =
            c.type === "photo"
              ? [c.bestTime, c.focalLength, c.note]
              : [c.noBeefConfirmed ? "無牛確認" : "", c.note];
          if (typeof c.lat === "number" && typeof c.lng === "number") {
            extra.push(`座標：${c.lat.toFixed(5)},${c.lng.toFixed(5)}`);
          }
          return {
            title: `${tag} ${c.title}`,
            notes: extra.filter(Boolean).join("｜")
          };
        })
      });
    }

    return sections;
  }

  function buildChecklistSection(ctx) {
    const groups = Array.isArray(ctx.CHECKLIST_GROUPS) ? ctx.CHECKLIST_GROUPS : [];
    const items = [];
    groups.forEach((g) => {
      (g.items || []).forEach((it) => {
        items.push({
          title: it.text,
          notes: [g.title, it.link || ""].filter(Boolean).join("｜")
        });
      });
    });

    items.push({
      title: "換匯與刷卡順序（一律選韓元 KRW）",
      notes: "明洞首選 SKY 換錢所（南大門路 52-13）比價大使館／一品香，1/1 備案麻浦樂天大廳 24H WOWPASS；刷卡先刷中信 uniopen（約 NT$6,250 吃滿 11%，出發前須先在中信 App 連結會員）→ 滿額改刷國泰 CUBE（切換「趣旅行」）"
    });

    items.push({
      title: "退稅收據判讀（즉시환급 vs 사후환급／Tax Free）",
      notes: "收據最上方 즉시환급＝即時退稅（機場免再辦）；사후환급／Tax Free＝事後退稅（留單、商品未開封、1/6 13:15 託運前先辦海關查驗與 KIOSK 掃描）"
    });

    return {
      group: "行前必備清單",
      items
    };
  }

  function buildShoppingSection(ctx) {
    const days = Array.isArray(ctx.DAYS_DATA) ? ctx.DAYS_DATA : [];
    const items = [];
    const seen = new Set();

    days.forEach((base) => {
      const d = typeof ctx.getDayObj === "function" ? ctx.getDayObj(base) : base;
      const candidates = [...(d.items || []), ...(Array.isArray(d.backups) ? d.backups : [])];
      candidates.forEach((it) => {
        const blob = `${it.name || ""} ${it.desc || ""} ${it.note || ""} ${it.address || ""}`;
        if (!matchesShopping(blob)) return;
        const key = `${d.day}:${it.name}`;
        if (seen.has(key)) return;
        seen.add(key);

        const notes = [
          it.segmentBadge,
          it.address,
          it.hours,
          it.desc || it.note
        ]
          .filter(Boolean)
          .join("｜");

        items.push({
          title: `[D${d.day}] ${it.name}`,
          notes
        });
      });
    });

    const mustBuy = typeof ctx.getMustBuyList === "function"
      ? ctx.getMustBuyList()
      : (Array.isArray(ctx.MUST_BUY_LIST) ? ctx.MUST_BUY_LIST : []);
    mustBuy.forEach((mb) => {
      const key = `must-buy:${mb.name}`;
      if (seen.has(key)) return;
      seen.add(key);
      items.push({
        title: `[必買榜] ${mb.name}`,
        notes: [mb.day ? `建議時段：${mb.day}` : "", mb.note].filter(Boolean).join("｜")
      });
    });

    const customShops = getCustomItemsSafe().filter((c) => c.type === "shop");
    customShops.forEach((cs) => {
      items.push({
        title: `[自訂採買] ${cs.title}${cs.quantity ? ` ×${cs.quantity}` : ""}`,
        notes: [
          cs.category,
          cs.day ? `時段：${cs.day}` : "",
          cs.priceEstimate,
          cs.locationHint,
          cs.note
        ]
          .filter(Boolean)
          .join("｜")
      });
    });

    items.push({
      title: "[採購與退稅紅線] 逐一核對成分表避開 소고기（牛肉）",
      notes: "嚴禁攜帶肉類加工品回台；泡麵挑粉狀調味包型；1/5 19:30–22:00 飯店 B1 樂天超市主力採買帶護照正本（즉시환급 即時退稅／사후환급 事後退稅），當晚裝箱秤重 ≤23 kg"
    });

    return {
      group: "韓國採買・藥妝清單",
      items
    };
  }

  function buildMustEatSection(ctx) {
    const list = Array.isArray(ctx.MUST_EAT_LIST) ? ctx.MUST_EAT_LIST : [];
    const items = list.map((it) => {
      const notes = [];
      if (it.day) notes.push(`建議安排：${it.day}`);
      if (it.note) notes.push(it.note);
      return {
        title: it.name,
        notes: notes.join("｜")
      };
    });
    return {
      group: `首爾必吃榜（${items.length} 項）`,
      items
    };
  }

  function isSeongsuPopupChecked(ctx, id) {
    if (typeof ctx.isPopupChecked === "function") {
      return Boolean(ctx.isPopupChecked(id));
    }
    if (window.SEOUL_COLLAB && window.SEOUL_COLLAB.isAuthenticated()) {
      const meta = window.SEOUL_COLLAB.getCheckMeta(`seongsu-popup:${id}`);
      if (meta && typeof meta.checked === "boolean") return meta.checked;
    }
    try {
      const raw = localStorage.getItem("seoul_winter_2027_mapo_v5");
      if (raw) {
        const st = JSON.parse(raw);
        if (st && st.donePopups && typeof st.donePopups[id] === "boolean") {
          return st.donePopups[id];
        }
      }
    } catch (_) {}
    return false;
  }

  function buildSeongsuPopupsSection(ctx) {
    const data = window.SEONGSU_POPUPS_DATA;
    const base = data && Array.isArray(data.items) ? data.items : [];
    const custom = ctx && typeof ctx.getCustomSeongsuPopups === "function"
      ? ctx.getCustomSeongsuPopups()
      : (ctx && ctx.state && Array.isArray(ctx.state.customSeongsuPopups) ? ctx.state.customSeongsuPopups : []);
    const all = [...custom, ...base];
    const selected = all.filter((it) => isSeongsuPopupChecked(ctx, it.id));
    if (!selected.length) return { group: "聖水快閃清單", items: [] };

    const items = selected.map((it) => {
      const notes = [
        `分區：${it.zoneLabel}`,
        `檔期：${it.dates}（${it.hours}）`,
        it.bookingType === "reserve"
          ? "⚠️ 需提前確認預約方式與韓國門號／CatchTable 限制"
          : `入場：${it.bookingStatus}`,
        it.hasExactAddress && it.koAddress
          ? `地址：${it.koAddress}（${it.zhAddress}）`
          : `⚠️ 待補門牌（現場搜尋 성수동 ${it.name}）`,
        it.note
      ]
        .filter(Boolean)
        .join("｜");

      return {
        title: `🎪 ${it.name}（${it.dates}）`,
        notes
      };
    });

    return {
      group: `聖水快閃清單（已勾選 ${items.length} 間）`,
      items
    };
  }

  function buildPayload(opts) {
    const ctx = getCtx();
    const alt = isAltPlan(ctx);
    const sections = [];

    if (opts.includeDays) {
      sections.push(...buildDaySections(ctx));
    }
    if (opts.includeChecklist) {
      sections.push(buildChecklistSection(ctx));
    }
    if (opts.includeMustEat) {
      const eatSec = buildMustEatSection(ctx);
      if (eatSec.items.length) sections.push(eatSec);
    }
    if (opts.includeShopping) {
      const shopSec = buildShoppingSection(ctx);
      if (shopSec.items.length) sections.push(shopSec);
    }
    if (opts.includeSeongsu !== false) {
      const seongsuSec = buildSeongsuPopupsSection(ctx);
      if (seongsuSec.items.length) sections.push(seongsuSec);
    }

    return {
      listName: alt ? "首爾 2027（方案 2）" : "首爾 2027（原版）",
      exportedAt: new Date().toISOString().slice(0, 10),
      sections
    };
  }

  function buildPlainText(payload) {
    const lines = [`【${payload.listName}】`];
    payload.sections.forEach((sec) => {
      lines.push("", `■ ${sec.group}`);
      sec.items.forEach((it) => {
        lines.push(`- ${it.title}${it.notes ? `\n  備註：${it.notes}` : ""}`);
      });
    });
    return lines.join("\n");
  }

  function copyWithFallback(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => execCommandCopy(text));
    }
    return execCommandCopy(text);
  }

  function execCommandCopy(text) {
    return new Promise((resolve, reject) => {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-9999px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error("execCommand copy failed"));
      } catch (err) {
        document.body.removeChild(ta);
        reject(err);
      }
    });
  }

  function getSelectedOptions() {
    const incDays = document.getElementById("rem-opt-days");
    const incCheck = document.getElementById("rem-opt-checklist");
    const incEat = document.getElementById("rem-opt-must-eat");
    const incShop = document.getElementById("rem-opt-shopping");
    const incSeongsu = document.getElementById("rem-opt-seongsu");
    return {
      includeDays: incDays ? incDays.checked : true,
      includeChecklist: incCheck ? incCheck.checked : true,
      includeMustEat: incEat ? incEat.checked : true,
      includeShopping: incShop ? incShop.checked : true,
      includeSeongsu: incSeongsu ? incSeongsu.checked : true
    };
  }

  function renderPreview() {
    const ctx = getCtx();
    const alt = isAltPlan(ctx);
    const badge = document.getElementById("rem-plan-badge");
    const stats = document.getElementById("rem-stats");
    const previewEl = document.getElementById("rem-preview-box");
    const statusEl = document.getElementById("rem-copy-status");
    if (!previewEl) return;

    if (badge) {
      badge.textContent = alt ? "目前版本：方案 2（孔德放射狀順路）" : "目前版本：原版行程（Day 1–6）";
    }

    const payload = buildPayload(getSelectedOptions());
    const totalItems = payload.sections.reduce((sum, s) => sum + s.items.length, 0);
    if (stats) {
      stats.textContent = `共 ${payload.sections.length} 個直欄分組 · ${totalItems} 筆提醒`;
    }

    previewEl.textContent =
      previewFormat === "text" ? buildPlainText(payload) : JSON.stringify(payload, null, 2);

    if (statusEl && totalItems === 0) {
      statusEl.textContent = "請至少勾選 1 個匯出分類。";
    } else if (statusEl && statusEl.textContent === "請至少勾選 1 個匯出分類。") {
      statusEl.textContent = "";
    }
  }

  function openModal() {
    const modal = document.getElementById("reminders-export-modal");
    if (!modal) return;
    lastFocusedEl = document.activeElement;
    renderPreview();
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    const closeBtn = document.getElementById("close-reminders-modal-btn");
    if (closeBtn) closeBtn.focus();
  }

  function closeModal() {
    const modal = document.getElementById("reminders-export-modal");
    if (!modal) return;
    modal.classList.add("hidden");
    modal.classList.remove("flex");
    if (lastFocusedEl && typeof lastFocusedEl.focus === "function") {
      lastFocusedEl.focus();
    }
  }

  function init() {
    const openBtn = document.getElementById("open-reminders-export-btn");
    const modal = document.getElementById("reminders-export-modal");
    const closeBtn = document.getElementById("close-reminders-modal-btn");
    const copyJsonBtn = document.getElementById("rem-copy-json-btn");
    const copyTextBtn = document.getElementById("rem-copy-text-btn");
    const statusEl = document.getElementById("rem-copy-status");

    if (!openBtn || !modal) return;

    openBtn.addEventListener("click", openModal);
    if (closeBtn) closeBtn.addEventListener("click", closeModal);

    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.classList.contains("hidden")) {
        closeModal();
      }
    });

    ["rem-opt-days", "rem-opt-checklist", "rem-opt-must-eat", "rem-opt-shopping", "rem-opt-seongsu"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("change", renderPreview);
    });

    document.querySelectorAll(".rem-fmt-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        previewFormat = btn.dataset.remfmt || "json";
        document.querySelectorAll(".rem-fmt-btn").forEach((b) => {
          const active = b.dataset.remfmt === previewFormat;
          b.classList.toggle("bg-[#B8332A]", active);
          b.classList.toggle("text-white", active);
          b.classList.toggle("text-[#475569]", !active);
        });
        renderPreview();
      });
    });

    if (copyJsonBtn) {
      copyJsonBtn.addEventListener("click", () => {
        const payload = buildPayload(getSelectedOptions());
        if (!payload.sections.length) {
          if (statusEl) statusEl.textContent = "請至少勾選 1 個匯出分類。";
          return;
        }
        const jsonStr = JSON.stringify(payload, null, 2);
        copyWithFallback(jsonStr)
          .then(() => {
            const msg = `已複製結構化 JSON（${payload.listName}），正在嘗試喚起 iOS 捷徑「${SHORTCUT_NAME}」`;
            if (statusEl) statusEl.textContent = msg + "；若未安裝請展開下方 4 步教學。";
            const ctx = getCtx();
            if (typeof ctx.showToast === "function") ctx.showToast(msg);
            window.location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}`;
          })
          .catch(() => {
            if (statusEl) statusEl.textContent = "剪貼簿權限受限，請手動選取下方預覽框複製。";
          });
      });
    }

    if (copyTextBtn) {
      copyTextBtn.addEventListener("click", () => {
        const payload = buildPayload(getSelectedOptions());
        if (!payload.sections.length) {
          if (statusEl) statusEl.textContent = "請至少勾選 1 個匯出分類。";
          return;
        }
        const txt = buildPlainText(payload);
        copyWithFallback(txt)
          .then(() => {
            const msg = `已複製純文字清單（${payload.listName}），可直接貼入 Apple 提醒事項或備忘錄`;
            if (statusEl) statusEl.textContent = msg;
            const ctx = getCtx();
            if (typeof ctx.showToast === "function") ctx.showToast(msg);
          })
          .catch(() => {
            if (statusEl) statusEl.textContent = "剪貼簿權限受限，請手動選取下方預覽框複製。";
          });
      });
    }

    window.SEOUL_REMINDERS_EXPORT = {
      buildPayload,
      buildPlainText,
      openModal,
      closeModal,
      renderPreview
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
