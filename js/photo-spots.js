// js/photo-spots.js — 首爾拍照機位分頁渲染（資料見 data/photo-spots.js；快照日期 2026-12-11）
// 只渲染 17 個行程沿線機位：Day 1-6／原版／方案 2 篩選、Leaflet 編號圖釘、機位卡片。
// 照片為可驗證來源的實景照；photo 為 null 者卡片顯示「尚無實景照片・待補」。
(function () {
  if (!window.PHOTO_SPOTS) return;

  var spotDayFilter = "all";
  var spotPlanFilter = "all";
  var photoMapInstance = null;
  var photoMapLayer = null;

  function renderPhotoSpotBars() {
    var dayBar = document.getElementById("photo-spot-day-bar");
    var planBar = document.getElementById("photo-spot-plan-bar");
    if (!dayBar || !planBar) return;
    var mkBtn = function (label, active) {
      return '<button class="px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ' +
        (active ? "bg-[#B8332A] text-white border-[#B8332A]" : "bg-[#F5F6F8] text-gray-700 border-[#E2E8F0] hover:bg-[#EEF1F4]") + '">' + label + "</button>";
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
      var photoHtml = s.photo
        ? '<img src="' + s.photo + '" alt="' + s.name + '實景照片" loading="lazy" class="w-full h-36 object-cover rounded-xl mb-2" onerror="this.style.display=\'none\'">' +
          (s.photoNote ? '<div class="text-[11px] text-gray-400 mb-1">' + s.photoNote + "</div>" : "")
        : '<div class="w-full h-16 rounded-xl bg-[#F5F6F8] text-[11px] text-gray-400 flex items-center justify-center mb-2">尚無實景照片・待補</div>';
      return '\n          <div class="bg-white rounded-2xl border border-[#E2E8F0] p-4 shadow-sm flex flex-col justify-between gap-3">\n            <div>\n              ' + photoHtml + '\n              <div class="flex items-center justify-between gap-2">\n                <span class="text-[11px] font-medium px-2 py-0.5 rounded-md bg-gray-100 text-gray-600">' + s.area + "</span>\n                " + '<span class="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#EBF3F0] text-[#245C4B]">' + dayLabel + " · " + planLabel + "</span>\n              </div>\n              " + '<div class="text-base font-bold text-gray-900 mt-2">' + PHOTO_SPOTS.indexOf(s) + 1 + ". " + s.name + "</div>\n              " + '<div class="text-sm text-gray-700">' + s.koName + "</div>\n              " + '<div class="text-xs text-gray-500 mt-1">最佳時間：' + s.bestTime + "</div>\n              " + '<div class="text-xs text-gray-500 mt-1">光線：' + s.light + "</div>\n              " + '<div class="text-xs text-gray-600 mt-1.5">適合鏡頭：' + s.lenses + "</div>\n              " + '<div class="text-xs text-gray-600 mt-1">拍攝主題：' + s.subjects + "</div>\n              " + '<div class="text-xs text-gray-500 mt-1">' + s.address + "</div>\n              " + (s.note ? '<div class="text-xs text-gray-500 mt-1">※ ' + s.note + "</div>" : "") + '\n            </div>\n            <div class="flex items-center gap-1.5 pt-2 border-t border-gray-100">\n              <a href="' + naverUrl + '" target="_blank" rel="noopener noreferrer" class="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#03C75A] hover:bg-[#02B150] text-white text-xs font-medium">NAVER 搜尋</a>\n              <a href="' + googleUrl + '" target="_blank" rel="noopener noreferrer" class="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#245C4B] hover:bg-[#1B4A3C] text-white text-xs font-medium">Google 導航</a>\n            </div>\n          </div>';
    }).join("");
    if (window.lucide) lucide.createIcons();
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
    var hotel = { lat: 37.5432, lng: 126.9516 };
    L.marker([hotel.lat, hotel.lng]).bindPopup("<strong>麻浦樂天城市飯店（孔德站）</strong><br><span style=\"font-size:12px;color:#555;\">行程基地</span>").addTo(photoMapLayer);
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
        .bindPopup("<strong>" + (PHOTO_SPOTS.indexOf(s) + 1) + ". " + s.name + "</strong><br><span style=\"font-size:12px;color:#555;\">" + s.koName + " · " + s.area + "<br>最佳時間：" + s.bestTime + "<br>適合鏡頭：" + s.lenses + "</span><br><a href=\"" + naverUrl + "\" target=\"_blank\" rel=\"noopener\">NAVER 搜尋</a> · <a href=\"" + googleUrl + "\" target=\"_blank\" rel=\"noopener\">Google 導航</a>")
        .addTo(photoMapLayer);
    });
    setTimeout(function () {
      if (!photoMapInstance) return;
      photoMapInstance.invalidateSize();
      photoMapInstance.setView([37.5450, 126.9850], 11, { animate: true });
    }, 60);
  }

  function initPhotoSpots() {
    renderPhotoSpotBars();
    renderPhotoSpots();
    var tabBtn = document.querySelector('.tab-btn[data-tab="photo-spots"]');
    if (tabBtn) {
      tabBtn.addEventListener("click", function () { setTimeout(renderPhotoMap, 80); });
    }
    var resetBtn = document.getElementById("photo-map-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        if (photoMapInstance) photoMapInstance.setView([37.5450, 126.9850], 11, { animate: true });
      });
    }
    var panel = document.getElementById("tab-photo-spots");
    if (panel && !panel.classList.contains("hidden")) renderPhotoMap();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initPhotoSpots);
  } else {
    initPhotoSpots();
  }
  window.renderPhotoMap = renderPhotoMap;
  window.renderPhotoSpots = renderPhotoSpots;
})();
