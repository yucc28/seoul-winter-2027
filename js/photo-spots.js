// js/photo-spots.js — 首爾拍照機位分頁渲染（資料見 data/photo-spots.js；快照日期 2026-12-11）
// 支援「機位總覽 (17)」與「★ 首爾必拍 (X)」獨立子分頁，串接 L2 雙人即時同步。
(function () {
  if (!window.PHOTO_SPOTS) return;

  var STORAGE_KEY = "seoul_winter_2027_mapo_v5";
  var PHOTO_SUBTAB_KEY = "seoul_photo_subtab_v1";
  var spotDayFilter = "all";
  var spotPlanFilter = "all";
  var activePhotoSubtab = "overview";
  var photoMapInstance = null;
  var photoMapLayer = null;
  var collabSubscribed = false;

  try {
    var savedSub = localStorage.getItem(PHOTO_SUBTAB_KEY);
    if (savedSub === "overview" || savedSub === "must-shoot") activePhotoSubtab = savedSub;
  } catch (e) {}

  function escHtml(str) {
    if (window.__seoulPhotoHelpers && typeof window.__seoulPhotoHelpers.escHtml === "function") {
      return window.__seoulPhotoHelpers.escHtml(str);
    }
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function linkifyText(str) {
    if (window.__seoulPhotoHelpers && typeof window.__seoulPhotoHelpers.linkifyTextHtml === "function") {
      return window.__seoulPhotoHelpers.linkifyTextHtml(str);
    }
    return escHtml(str);
  }

  function sanitizeHttpUrl(raw) {
    var s = String(raw || "").trim();
    if (!s) return "";
    try {
      var u = new URL(s);
      if (u.protocol === "http:" || u.protocol === "https:") return u.href;
    } catch (e) {}
    return "";
  }

  function notify(msg) {
    if (window.__seoulPhotoHelpers && typeof window.__seoulPhotoHelpers.showToast === "function") {
      window.__seoulPhotoHelpers.showToast(msg);
    }
  }

  function openLoginOverlay() {
    if (typeof window.openL2LoginOverlay === "function") {
      window.openL2LoginOverlay();
    } else if (window.__seoulPhotoHelpers && typeof window.__seoulPhotoHelpers.openL2LoginOverlay === "function") {
      window.__seoulPhotoHelpers.openL2LoginOverlay();
    }
  }

  function requirePhotoAuth(actionText) {
    if (window.SEOUL_COLLAB && window.SEOUL_COLLAB.isAuthenticated()) return true;
    notify("請先登入共用房間再" + (actionText || "操作首爾必拍清單"));
    openLoginOverlay();
    return false;
  }

  function getCheckMetaSafe(key) {
    if (!window.SEOUL_COLLAB || !window.SEOUL_COLLAB.isAuthenticated()) return null;
    return window.SEOUL_COLLAB.getCheckMeta(key);
  }

  function isCheckedKey(key) {
    var meta = getCheckMetaSafe(key);
    return Boolean(meta && meta.checked);
  }

  function formatBadge(key) {
    var meta = getCheckMetaSafe(key);
    if (!meta || !meta.checked || !meta.updatedBy) return "";
    var tm = window.SEOUL_COLLAB && typeof window.SEOUL_COLLAB.formatTimeHHMM === "function"
      ? window.SEOUL_COLLAB.formatTimeHHMM(meta.updatedAt)
      : "";
    return '<span class="inline-flex items-center px-1.5 py-0.5 rounded bg-[#EBF3F0] text-[#245C4B] text-[11px] font-semibold ml-1.5 align-middle">✓ ' +
      escHtml(meta.updatedBy) + (tm ? " " + escHtml(tm) : "") + "</span>";
  }

  function getPickedRouteSpots() {
    return PHOTO_SPOTS.filter(function (s) {
      return isCheckedKey("must-shoot-pick:" + s.slug);
    });
  }

  function getCustomMustShootItems() {
    if (!window.SEOUL_COLLAB || typeof window.SEOUL_COLLAB.getCustomItems !== "function") return [];
    return window.SEOUL_COLLAB.getCustomItems().filter(function (it) {
      return it && it.type === "must_shoot";
    });
  }

  function updatePhotoSubtabUI() {
    var picked = getPickedRouteSpots();
    var customs = getCustomMustShootItems();
    var totalMust = picked.length + customs.length;

    var countBadge = document.getElementById("photo-must-shoot-tab-count");
    if (countBadge) countBadge.textContent = "(" + totalMust + ")";

    document.querySelectorAll(".photo-subtab-btn").forEach(function (btn) {
      var active = btn.dataset.psubtab === activePhotoSubtab;
      btn.setAttribute("aria-selected", active ? "true" : "false");
      btn.classList.toggle("bg-[#B8332A]", active);
      btn.classList.toggle("text-white", active);
      btn.classList.toggle("border-[#B8332A]", active);
      btn.classList.toggle("bg-white", !active);
      btn.classList.toggle("text-[#475569]", !active);
      btn.classList.toggle("border-[#E5E2DA]", !active);
      btn.classList.toggle("hover:bg-[#EFEDE7]", !active);
    });

    var overviewWrap = document.getElementById("photo-overview-wrap");
    var mustWrap = document.getElementById("photo-must-shoot-wrap");
    if (overviewWrap) overviewWrap.classList.toggle("hidden", activePhotoSubtab !== "overview");
    if (mustWrap) mustWrap.classList.toggle("hidden", activePhotoSubtab !== "must-shoot");
  }

  function setPhotoSubtab(subtab) {
    activePhotoSubtab = subtab === "must-shoot" ? "must-shoot" : "overview";
    try { localStorage.setItem(PHOTO_SUBTAB_KEY, activePhotoSubtab); } catch (e) {}
    updatePhotoSubtabUI();
    if (activePhotoSubtab === "overview") {
      renderPhotoSpots();
      setTimeout(function () {
        if (photoMapInstance) photoMapInstance.invalidateSize();
        else renderPhotoMap();
      }, 60);
    } else {
      renderMustShootTab();
    }
  }

  function renderPhotoSpotBars() {
    var dayBar = document.getElementById("photo-spot-day-bar");
    var planBar = document.getElementById("photo-spot-plan-bar");
    if (!dayBar || !planBar) return;
    var mkBtn = function (label, active) {
      return '<button type="button" class="px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ' +
        (active ? "bg-[#B8332A] text-white border-[#B8332A]" : "bg-[#F5F6F8] text-gray-700 border-[#E2E8F0] hover:bg-[#EEF1F4]") + '">' + escHtml(label) + "</button>";
    };
    dayBar.innerHTML = ["all", 1, 2, 3, 4, 5, 6].map(function (d) {
      var label = d === "all" ? "全部天數" : "Day " + d;
      return '<span data-sday="' + d + '">' + mkBtn(label, String(spotDayFilter) === String(d)) + "</span>";
    }).join("");
    planBar.innerHTML = [["all", "原版＋方案 2"], ["original", "原版"], ["alt", "方案 2"], ["both", "兩版共通"]].map(function (pair) {
      return '<span data-splan="' + pair[0] + '">' + mkBtn(pair[1], spotPlanFilter === pair[0]) + "</span>";
    }).join("");
    dayBar.querySelectorAll("[data-sday]").forEach(function (el) {
      el.addEventListener("click", function () {
        spotDayFilter = el.dataset.sday === "all" ? "all" : Number(el.dataset.sday);
        renderPhotoSpotBars(); renderPhotoSpots(); renderPhotoMap();
      });
    });
    planBar.querySelectorAll("[data-splan]").forEach(function (el) {
      el.addEventListener("click", function () {
        spotPlanFilter = el.dataset.splan;
        renderPhotoSpotBars(); renderPhotoSpots(); renderPhotoMap();
      });
    });
  }

  function filteredSpots() {
    return PHOTO_SPOTS.filter(function (s) {
      var okDay = spotDayFilter === "all" || s.days.indexOf(spotDayFilter) !== -1;
      var okPlan = spotPlanFilter === "all" || s.plan === spotPlanFilter || s.plan === "both";
      return okDay && okPlan;
    });
  }

  function renderPhotoSpots() {
    var grid = document.getElementById("photo-spot-grid");
    var countEl = document.getElementById("photo-spot-count");
    if (!grid) return;
    var filtered = filteredSpots();
    if (countEl) countEl.textContent = "顯示 " + filtered.length + " / " + PHOTO_SPOTS.length + " 個機位";
    if (!filtered.length) {
      grid.innerHTML = '<div class="col-span-full text-center text-sm text-gray-500 py-8 bg-white rounded-2xl border border-[#E2E8F0]">找不到符合條件的機位</div>';
      return;
    }
    grid.innerHTML = filtered.map(function (s) {
      var naverUrl = "https://map.naver.com/p/search/" + encodeURIComponent(s.koName);
      var googleUrl = "https://www.google.com/maps/search/?api=1&query=" + s.lat + "," + s.lng;
      var planLabel = s.plan === "original" ? "原版" : s.plan === "alt" ? "方案 2" : "兩版共通";
      var dayLabel = s.days.map(function (d) { return "Day " + d; }).join("・");
      var safePhoto = sanitizeHttpUrl(s.photo);
      var photoHtml = safePhoto
        ? '<img src="' + escHtml(safePhoto) + '" alt="' + escHtml(s.name) + '實景照片" loading="lazy" class="w-full h-36 object-cover rounded-xl mb-2" onerror="this.style.display=\'none\'">' +
          (s.photoNote ? '<div class="text-[11px] text-gray-400 mb-1">' + escHtml(s.photoNote) + "</div>" : "")
        : '<div class="w-full h-16 rounded-xl bg-[#F5F6F8] text-[11px] text-gray-400 flex items-center justify-center mb-2">尚無實景照片・待補</div>';
      var picked = isCheckedKey("must-shoot-pick:" + s.slug);
      var pickBtnClass = picked
        ? "bg-[#B8332A] text-white border-[#B8332A] hover:bg-[#96261E]"
        : "bg-[#FAF9F6] text-[#334155] border-[#E5E2DA] hover:bg-[#EFEDE7]";
      var pickBtnText = picked ? "★ 已列必拍" : "☆ 加入必拍";

      return '\n          <div class="bg-white rounded-2xl border border-[#E2E8F0] p-4 shadow-sm flex flex-col justify-between gap-3">\n            <div>\n              ' + photoHtml + '\n              <div class="flex items-center justify-between gap-2">\n                <span class="text-[11px] font-medium px-2 py-0.5 rounded-md bg-gray-100 text-gray-600">' + escHtml(s.area) + "</span>\n                " + '<span class="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#EBF3F0] text-[#245C4B]">' + escHtml(dayLabel + " · " + planLabel) + "</span>\n              </div>\n              " + '<div class="text-base font-bold text-gray-900 mt-2">' + (PHOTO_SPOTS.indexOf(s) + 1) + ". " + escHtml(s.name) + "</div>\n              " + '<div class="text-sm text-gray-700">' + escHtml(s.koName) + "</div>\n              " + '<div class="text-xs text-gray-500 mt-1">最佳時間：' + escHtml(s.bestTime) + "</div>\n              " + '<div class="text-xs text-gray-500 mt-1">光線：' + escHtml(s.light) + "</div>\n              " + '<div class="text-xs text-gray-600 mt-1.5">適合鏡頭：' + escHtml(s.lenses) + "</div>\n              " + '<div class="text-xs text-gray-600 mt-1">拍攝主題：' + escHtml(s.subjects) + "</div>\n              " + '<div class="text-xs text-gray-500 mt-1">' + escHtml(s.address) + "</div>\n              " + (s.note ? '<div class="text-xs text-gray-500 mt-1">※ ' + escHtml(s.note) + "</div>" : "") + '\n            </div>\n            <div class="space-y-1.5 pt-2 border-t border-gray-100">\n              <button type="button" data-pick-slug="' + escHtml(s.slug) + '" class="photo-pick-btn w-full px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors ' + pickBtnClass + '">' + pickBtnText + '</button>\n              <div class="flex items-center gap-1.5">\n                <a href="' + escHtml(naverUrl) + '" target="_blank" rel="noopener noreferrer" class="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#03C75A] hover:bg-[#02B150] text-white text-xs font-medium">NAVER 搜尋</a>\n                <a href="' + escHtml(googleUrl) + '" target="_blank" rel="noopener noreferrer" class="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#245C4B] hover:bg-[#1B4A3C] text-white text-xs font-medium">Google 導航</a>\n              </div>\n            </div>\n          </div>';
    }).join("");

    grid.querySelectorAll(".photo-pick-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!requirePhotoAuth("加入或移除首爾必拍")) return;
        var slug = btn.dataset.pickSlug;
        var key = "must-shoot-pick:" + slug;
        var next = !isCheckedKey(key);
        window.SEOUL_COLLAB.setCheck(key, next);
        notify(next ? "已加入「★ 首爾必拍」" : "已從「★ 首爾必拍」移除");
        refreshPhotoSpotsCollab();
      });
    });

    if (window.lucide) lucide.createIcons();
  }

  function renderMustShootTab() {
    var wrap = document.getElementById("photo-must-shoot-wrap");
    if (!wrap) return;

    var authed = Boolean(window.SEOUL_COLLAB && window.SEOUL_COLLAB.isAuthenticated());
    var picked = getPickedRouteSpots();
    var customs = getCustomMustShootItems();
    var total = picked.length + customs.length;

    var donePicked = picked.filter(function (s) { return isCheckedKey("must-shoot-done:" + s.slug); }).length;
    var doneCustom = customs.filter(function (it) { return isCheckedKey(it.id) || Boolean(it.checked); }).length;
    var doneTotal = donePicked + doneCustom;
    var pct = total ? Math.round((doneTotal / total) * 100) : 0;

    var routeCardsHtml = picked.map(function (s) {
      var doneKey = "must-shoot-done:" + s.slug;
      var isDone = isCheckedKey(doneKey);
      var badge = isDone ? formatBadge(doneKey) : "";
      var planLabel = s.plan === "original" ? "原版" : s.plan === "alt" ? "方案 2" : "兩版共通";
      var dayLabel = s.days.map(function (d) { return "Day " + d; }).join("・");
      var naverUrl = "https://map.naver.com/p/search/" + encodeURIComponent(s.koName);
      var googleUrl = "https://www.google.com/maps/search/?api=1&query=" + s.lat + "," + s.lng;

      return (
        '<div class="bg-white rounded-2xl border ' + (isDone ? "border-[#245C4B]/40 bg-[#F6FAF8]" : "border-[#E5E2DA]") + ' p-4 shadow-sm space-y-2.5">' +
          '<div class="flex items-start justify-between gap-2">' +
            '<label class="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">' +
              '<input type="checkbox" data-ms-route-done="' + escHtml(s.slug) + '" ' + (isDone ? "checked" : "") + ' class="ms-route-done-chk mt-1 w-4 h-4 accent-[#245C4B] rounded shrink-0" />' +
              '<div class="flex-1 min-w-0">' +
                '<div class="flex flex-wrap items-center gap-1.5 mb-1">' +
                  '<span class="text-[11px] font-medium px-2 py-0.5 rounded-md bg-gray-100 text-gray-600">' + escHtml(s.area) + '</span>' +
                  '<span class="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#EBF3F0] text-[#245C4B]">' + escHtml(dayLabel + " · " + planLabel) + '</span>' +
                '</div>' +
                '<div class="text-sm sm:text-base font-bold break-words ' + (isDone ? "line-through text-slate-400" : "text-[#111827]") + '">' + (PHOTO_SPOTS.indexOf(s) + 1) + ". " + escHtml(s.name) + badge + '</div>' +
                '<div class="text-xs text-[#475569] mt-0.5">最佳時間：' + escHtml(s.bestTime) + '｜適合鏡頭：' + escHtml(s.lenses) + '</div>' +
              '</div>' +
            '</label>' +
            '<button type="button" data-ms-remove-slug="' + escHtml(s.slug) + '" class="ms-remove-route-btn shrink-0 px-2.5 py-1 rounded-lg border border-[#FECACA] bg-white hover:bg-[#FDF2F2] text-xs font-semibold text-[#B8332A]">移除必拍</button>' +
          '</div>' +
          '<div class="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F1F5F9]">' +
            '<a href="' + escHtml(naverUrl) + '" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#03C75A] hover:bg-[#02B150] text-white text-xs font-medium">NAVER 搜尋</a>' +
            '<a href="' + escHtml(googleUrl) + '" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#245C4B] hover:bg-[#1B4A3C] text-white text-xs font-medium">Google 導航</a>' +
          '</div>' +
        '</div>'
      );
    }).join("");

    var customCardsHtml = customs.map(function (it) {
      var isDone = isCheckedKey(it.id) || Boolean(it.checked);
      var badge = isDone ? formatBadge(it.id) : "";
      var hasCoords = typeof it.lat === "number" && !isNaN(it.lat) && typeof it.lng === "number" && !isNaN(it.lng);
      var safeMapUrl = sanitizeHttpUrl(it.mapUrl);
      var naverUrl = hasCoords
        ? "https://map.naver.com/p/search/" + encodeURIComponent(it.title || "")
        : "";
      var googleUrl = hasCoords
        ? "https://www.google.com/maps/search/?api=1&query=" + it.lat + "," + it.lng
        : "";

      var navHtml = "";
      if (hasCoords) {
        navHtml =
          '<a href="' + escHtml(naverUrl) + '" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#03C75A] hover:bg-[#02B150] text-white text-xs font-medium">NAVER 搜尋</a>' +
          '<a href="' + escHtml(googleUrl) + '" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#245C4B] hover:bg-[#1B4A3C] text-white text-xs font-medium">Google 導航</a>' +
          (safeMapUrl ? '<a href="' + escHtml(safeMapUrl) + '" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#EFEDE7] text-xs font-medium text-[#1D4ED8]">參考地圖 ↗</a>' : "");
      } else if (safeMapUrl) {
        navHtml =
          '<span class="inline-flex items-center px-2 py-0.5 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">未設座標</span>' +
          '<a href="' + escHtml(safeMapUrl) + '" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#EFEDE7] text-xs font-medium text-[#1D4ED8]">參考地圖 ↗</a>';
      } else {
        navHtml = '<span class="inline-flex items-center px-2 py-0.5 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">未設座標</span>';
      }

      return (
        '<div class="bg-white rounded-2xl border ' + (isDone ? "border-[#245C4B]/40 bg-[#F6FAF8]" : "border-[#E5E2DA]") + ' p-4 shadow-sm space-y-2.5">' +
          '<div class="flex items-start justify-between gap-2">' +
            '<label class="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">' +
              '<input type="checkbox" data-ms-custom-done="' + escHtml(it.id) + '" ' + (isDone ? "checked" : "") + ' class="ms-custom-done-chk mt-1 w-4 h-4 accent-[#245C4B] rounded shrink-0" />' +
              '<div class="flex-1 min-w-0">' +
                '<div class="flex flex-wrap items-center gap-1.5 mb-1">' +
                  '<span class="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#FDF2F2] text-[#B8332A] border border-[#F2D2CF]">自訂必拍</span>' +
                  (it.day ? '<span class="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#F1F5F9] text-[#475569]">' + escHtml(it.day === "ALL" ? "彈性天數" : it.day) + '</span>' : "") +
                  (it.bestTime ? '<span class="text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#FFF7ED] text-[#9A3412]">🕒 ' + escHtml(it.bestTime) + '</span>' : "") +
                  (it.focalLength ? '<span class="text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#EFF6FF] text-[#1D4ED8]">📷 ' + escHtml(it.focalLength) + '</span>' : "") +
                '</div>' +
                '<div class="text-sm sm:text-base font-bold break-words ' + (isDone ? "line-through text-slate-400" : "text-[#111827]") + '">' + escHtml(it.title) + badge + '</div>' +
                (it.note ? '<div class="text-xs text-[#475569] mt-1 break-words leading-relaxed">' + linkifyText(it.note) + '</div>' : "") +
              '</div>' +
            '</label>' +
            '<span class="flex gap-1 shrink-0">' +
              '<button type="button" data-ms-edit="' + escHtml(it.id) + '" class="ms-custom-edit-btn px-2 py-1 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#EFEDE7] text-xs text-[#475569]">編輯</button>' +
              '<button type="button" data-ms-del="' + escHtml(it.id) + '" class="ms-custom-del-btn px-2 py-1 rounded-lg border border-[#FECACA] bg-white hover:bg-[#FDF2F2] text-xs text-[#B8332A]">刪除</button>' +
            '</span>' +
          '</div>' +
          '<div class="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F1F5F9]">' + navHtml + '</div>' +
        '</div>'
      );
    }).join("");

    wrap.innerHTML =
      '<div class="bg-white rounded-2xl border border-[#E5E2DA] p-4 sm:p-5 shadow-sm space-y-3">' +
        '<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">' +
          '<div>' +
            '<h3 class="text-base sm:text-lg font-bold text-[#111827]">★ 首爾必拍清單（雙人即時同步）</h3>' +
            '<p class="text-xs text-[#475569] mt-0.5">追蹤必拍口袋名單與已拍攝進度；可從「機位總覽」加入沿線 17 處機位，或自由新增私房機位。</p>' +
          '</div>' +
          '<div class="flex flex-wrap items-center gap-2 shrink-0">' +
            '<span id="ms-progress-text" class="text-xs sm:text-sm font-bold text-[#245C4B] tabular-nums">已拍攝 ' + doneTotal + ' / ' + total + ' 個</span>' +
            '<button id="ms-add-btn" type="button" class="px-3 py-1.5 rounded-xl bg-[#B8332A] hover:bg-[#96261E] text-white text-xs sm:text-sm font-semibold">＋ 新增必拍機位</button>' +
          '</div>' +
        '</div>' +
        '<div class="w-full bg-[#ECEAE4] rounded-full h-1.5 overflow-hidden">' +
          '<div class="bg-[#245C4B] h-1.5 rounded-full transition-[width] duration-300" style="width:' + pct + '%"></div>' +
        '</div>' +
        (!authed
          ? '<div class="rounded-xl border border-[#FDE047] bg-[#FEF9C3] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#854D0E]">' +
              '<span class="font-medium">目前為訪客預覽模式，登入共用房間後即可加入必拍、勾選已拍攝與同步自訂機位。</span>' +
              '<button type="button" class="ms-login-btn shrink-0 px-3 py-1 rounded-lg bg-[#B8332A] hover:bg-[#96261E] text-white font-semibold">登入共用房間</button>' +
            '</div>'
          : "") +
      '</div>' +
      (total === 0
        ? '<div class="bg-white rounded-2xl border border-[#E5E2DA] p-6 sm:p-8 text-center space-y-2 shadow-sm">' +
            '<p class="text-sm text-[#334155] leading-relaxed">尚未加入必拍機位：點上方「＋ 新增必拍機位」自由建立（如解放村、厚岩洞、新興市場、乙支路天橋等），或切回「機位總覽」按「☆ 加入必拍」挑選沿線 17 處機位。</p>' +
          '</div>'
        : (picked.length
            ? '<div class="space-y-2.5">' +
                '<div class="text-xs font-bold text-[#475569] px-1">沿線 17 處加入的必拍機位（' + picked.length + '）</div>' +
                '<div class="grid grid-cols-1 md:grid-cols-2 gap-3">' + routeCardsHtml + '</div>' +
              '</div>'
            : "") +
          (customs.length
            ? '<div class="space-y-2.5">' +
                '<div class="text-xs font-bold text-[#475569] px-1">自由新增的自訂必拍機位（' + customs.length + '）</div>' +
                '<div class="grid grid-cols-1 md:grid-cols-2 gap-3">' + customCardsHtml + '</div>' +
              '</div>'
            : "")
      );

    var addBtn = wrap.querySelector("#ms-add-btn");
    if (addBtn) {
      addBtn.addEventListener("click", function () {
        if (!requirePhotoAuth("新增必拍機位")) return;
        if (typeof window.openL2AddModal === "function") {
          window.openL2AddModal("must_shoot");
        }
      });
    }

    var loginBtn = wrap.querySelector(".ms-login-btn");
    if (loginBtn) {
      loginBtn.addEventListener("click", openLoginOverlay);
    }

    wrap.querySelectorAll(".ms-route-done-chk").forEach(function (inp) {
      inp.addEventListener("change", function () {
        if (!requirePhotoAuth("勾選已拍攝")) {
          inp.checked = !inp.checked;
          return;
        }
        window.SEOUL_COLLAB.setCheck("must-shoot-done:" + inp.dataset.msRouteDone, inp.checked);
        refreshPhotoSpotsCollab();
      });
    });

    wrap.querySelectorAll(".ms-remove-route-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!requirePhotoAuth("移除必拍機位")) return;
        window.SEOUL_COLLAB.setCheck("must-shoot-pick:" + btn.dataset.msRemoveSlug, false);
        notify("已移除必拍機位");
        refreshPhotoSpotsCollab();
      });
    });

    wrap.querySelectorAll(".ms-custom-done-chk").forEach(function (inp) {
      inp.addEventListener("change", function () {
        if (!requirePhotoAuth("勾選已拍攝")) {
          inp.checked = !inp.checked;
          return;
        }
        window.SEOUL_COLLAB.toggleCustomItemCheck(inp.dataset.msCustomDone, inp.checked);
        refreshPhotoSpotsCollab();
      });
    });

    wrap.querySelectorAll(".ms-custom-edit-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!requirePhotoAuth("編輯必拍機位")) return;
        if (typeof window.openL2AddModal === "function") {
          window.openL2AddModal(null, btn.dataset.msEdit);
        }
      });
    });

    wrap.querySelectorAll(".ms-custom-del-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!requirePhotoAuth("刪除必拍機位")) return;
        if (window.confirm("確定刪除此自訂必拍機位？")) {
          window.SEOUL_COLLAB.deleteCustomItem(btn.dataset.msDel);
          notify("已刪除必拍機位");
          refreshPhotoSpotsCollab();
        }
      });
    });
  }

  function renderPhotoMap() {
    var el = document.getElementById("photo-map");
    if (!el || !window.L) return;
    if (!photoMapInstance) {
      photoMapInstance = L.map(el, { zoomControl: true }).setView([37.5450, 126.9850], 11);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19
      }).addTo(photoMapInstance);
      photoMapLayer = L.layerGroup().addTo(photoMapInstance);
    }
    photoMapLayer.clearLayers();
    L.marker([37.5432, 126.9516]).bindPopup("<strong>麻浦樂天城市飯店（孔德站）</strong><br><span style=\"font-size:12px;color:#555;\">行程基地</span>").addTo(photoMapLayer);
    filteredSpots().forEach(function (s) {
      var icon = L.divIcon({
        className: "",
        html: '<div class="custom-pin" style="background:#B8332A;">' + (PHOTO_SPOTS.indexOf(s) + 1) + "</div>",
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });
      var naverUrl = "https://map.naver.com/p/search/" + encodeURIComponent(s.koName);
      var googleUrl = "https://www.google.com/maps/search/?api=1&query=" + s.lat + "," + s.lng;
      L.marker([s.lat, s.lng], { icon: icon })
        .bindPopup("<strong>" + (PHOTO_SPOTS.indexOf(s) + 1) + ". " + escHtml(s.name) + "</strong><br><span style=\"font-size:12px;color:#555;\">" + escHtml(s.koName) + " · " + escHtml(s.area) + "<br>最佳時間：" + escHtml(s.bestTime) + "<br>適合鏡頭：" + escHtml(s.lenses) + "</span><br><a href=\"" + escHtml(naverUrl) + "\" target=\"_blank\" rel=\"noopener\">NAVER 搜尋</a> · <a href=\"" + escHtml(googleUrl) + "\" target=\"_blank\" rel=\"noopener\">Google 導航</a>", { autoPan: true, autoPanPaddingTopLeft: [16, 96] })
        .addTo(photoMapLayer);
    });
    if (el && !el.dataset.invWatched && window.IntersectionObserver) {
      el.dataset.invWatched = "1";
      new IntersectionObserver(function (entries) {
        if (entries.some(function (e) { return e.isIntersecting; }) && photoMapInstance) {
          setTimeout(function () { photoMapInstance.invalidateSize(); }, 60);
        }
      }, { threshold: 0.1 }).observe(el);
    }
    setTimeout(function () {
      if (!photoMapInstance) return;
      photoMapInstance.invalidateSize();
      photoMapInstance.setView([37.5450, 126.9850], 11, { animate: true });
    }, 60);
  }

  function switchToPhotoTab() {
    try {
      var saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      saved.activeTab = "photo-spots";
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch (e) {}
    document.body.classList.remove("printing-a4");
    document.querySelectorAll(".tab-panel").forEach(function (p) {
      p.classList.toggle("hidden", p.id !== "tab-photo-spots");
    });
    document.querySelectorAll(".tab-btn").forEach(function (btn) {
      var active = btn.dataset.tab === "photo-spots";
      btn.classList.toggle("bg-[#B8332A]", active);
      btn.classList.toggle("text-white", active);
      btn.classList.toggle("text-[#475569]", !active);
      btn.classList.toggle("hover:bg-[#EFEDE7]", !active);
    });
    window.scrollTo(0, 0);
    updatePhotoSubtabUI();
    if (activePhotoSubtab === "overview") {
      setTimeout(renderPhotoMap, 80);
    } else {
      renderMustShootTab();
    }
  }

  function injectPhotoSpotsUI() {
    if (document.getElementById("tab-photo-spots")) return;
    var foodBtn = document.querySelector('.tab-btn[data-tab="food-station"]');
    if (foodBtn) {
      var btn = document.createElement("button");
      btn.setAttribute("data-tab", "photo-spots");
      btn.className = "tab-btn flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[13px] sm:text-sm font-medium whitespace-nowrap transition-colors duration-150 text-[#475569] hover:bg-[#EFEDE7]";
      btn.innerHTML = '<i data-lucide="camera" class="w-4 h-4"></i><span>拍照機位</span>';
      btn.addEventListener("click", switchToPhotoTab);
      foodBtn.insertAdjacentElement("afterend", btn);
      if (window.lucide) lucide.createIcons();
    }
    var foodSection = document.getElementById("tab-food-station");
    if (foodSection) {
      var section = document.createElement("section");
      section.id = "tab-photo-spots";
      section.className = "tab-panel hidden space-y-4";
      section.innerHTML =
        '<div class="bg-white rounded-2xl border border-[#E5E2DA] p-3 shadow-[0_1px_3px_rgba(17,24,39,0.04)]">' +
          '<div role="tablist" aria-label="拍照機位子分頁" class="flex flex-wrap items-center gap-2">' +
            '<button type="button" role="tab" aria-selected="true" data-psubtab="overview" class="photo-subtab-btn px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold border transition-colors bg-[#B8332A] text-white border-[#B8332A]">機位總覽 (' + PHOTO_SPOTS.length + ')</button>' +
            '<button type="button" role="tab" aria-selected="false" data-psubtab="must-shoot" class="photo-subtab-btn px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold border transition-colors bg-white text-[#475569] border-[#E5E2DA] hover:bg-[#EFEDE7]">★ 首爾必拍 <span id="photo-must-shoot-tab-count">(0)</span></button>' +
          '</div>' +
        '</div>' +
        '<div id="photo-overview-wrap" class="space-y-4">' +
          '<div class="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-sm">' +
            '<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">' +
              '<div><h2 class="text-lg font-bold text-gray-900">首爾拍照機位 · 17 個行程沿線機位</h2>' +
              '<p class="text-xs sm:text-sm text-gray-600 mt-0.5">只收行程裡實際會經過的拍照點：最佳時間、光線方向與適合鏡頭都寫在卡片上；圖釘已標在下方地圖（紅色編號圖釘，飯店基地為預設圖釘）。照片為可驗證來源的實景照；標「尚無實景照片・待補」者代表查無可驗證的實景照。</p></div>' +
              '<span id="photo-spot-count" class="text-xs font-semibold text-[#B8332A] whitespace-nowrap"></span>' +
            "</div>" +
            '<div class="flex flex-wrap gap-1.5 mt-3" id="photo-spot-day-bar"></div>' +
            '<div class="flex flex-wrap gap-1.5 mt-2" id="photo-spot-plan-bar"></div>' +
          "</div>" +
          '<div class="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-sm">' +
            '<div class="flex items-center justify-between gap-2 mb-2"><div class="text-sm font-semibold text-gray-900">機位地圖</div>' +
            '<button id="photo-map-reset" type="button" class="px-2.5 py-1 rounded-lg text-xs font-medium border border-[#E2E8F0] bg-[#F5F6F8] hover:bg-[#EEF1F4] text-gray-700">首爾全覽</button></div>' +
            '<div id="photo-map" class="w-full rounded-xl overflow-hidden border border-[#E2E8F0]" style="height: 280px;"></div>' +
          "</div>" +
          '<div id="photo-spot-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"></div>' +
        '</div>' +
        '<div id="photo-must-shoot-wrap" class="hidden space-y-4"></div>';
      foodSection.insertAdjacentElement("afterend", section);

      section.querySelectorAll(".photo-subtab-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          setPhotoSubtab(btn.dataset.psubtab);
        });
      });
    }
  }

  function refreshPhotoSpotsCollab() {
    ensureCollabSubscribed();
    updatePhotoSubtabUI();
    renderPhotoSpots();
    renderMustShootTab();
  }

  function ensureCollabSubscribed() {
    if (collabSubscribed) return;
    if (window.SEOUL_COLLAB && typeof window.SEOUL_COLLAB.subscribe === "function") {
      collabSubscribed = true;
      window.SEOUL_COLLAB.subscribe(function () {
        updatePhotoSubtabUI();
        renderPhotoSpots();
        renderMustShootTab();
      });
    }
  }

  function savedActiveTab() {
    try {
      var saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return saved.activeTab || null;
    } catch (e) { return null; }
  }

  function initPhotoSpots() {
    injectPhotoSpotsUI();
    renderPhotoSpotBars();
    ensureCollabSubscribed();
    updatePhotoSubtabUI();
    renderPhotoSpots();
    renderMustShootTab();
    var resetBtn = document.getElementById("photo-map-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        if (photoMapInstance) photoMapInstance.setView([37.5450, 126.9850], 11, { animate: true });
      });
    }
    if (savedActiveTab() === "photo-spots") switchToPhotoTab();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initPhotoSpots);
  } else {
    initPhotoSpots();
  }
  window.renderPhotoMap = renderPhotoMap;
  window.renderPhotoSpots = renderPhotoSpots;
  window.refreshPhotoSpotsCollab = refreshPhotoSpotsCollab;
})();
