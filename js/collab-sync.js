(function () {
  "use strict";

  const HASH_KEY = "seoul2027_passcode_hash";
  const NAME_KEY = "seoul2027_display_name";
  const SESSION_NAME_KEY = "seoul2027_session_name";
  const ROOM_PREFIX = "seoul2027_room_";
  const QUEUE_PREFIX = "seoul2027_offline_queue_";
  const FIREBASE_SDK_VER = "10.14.1";

  const state = {
    passcodeHash: "",
    displayName: "",
    mode: "local", // "cloud" | "local" | "offline-queued"
    checks: {},
    customItems: [],
    queue: [],
    listeners: [],
    db: null,
    unsubChecks: null,
    unsubItems: null,
    cloudConnecting: false
  };

  function isValidFirebaseConfig(cfg) {
    if (!cfg || typeof cfg !== "object") return false;
    if (!cfg.apiKey || !cfg.projectId) return false;
    if (String(cfg.apiKey).startsWith("YOUR_")) return false;
    if (String(cfg.projectId).startsWith("YOUR_")) return false;
    return true;
  }

  // Pure-JS SHA-256 fallback for non-secure contexts
  function sha256Fallback(ascii) {
    const rightRotate = (v, a) => (v >>> a) | (v << (32 - a));
    const mathPow = Math.pow;
    const maxWord = mathPow(2, 32);
    let result = "";
    const words = [];
    const asciiBitLength = ascii.length * 8;
    const hash = [];
    const k = [];
    let primeCounter = 0;
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    ascii += "\x80";
    while ((ascii.length % 64) - 56) ascii += "\x00";
    for (let i = 0; i < ascii.length; i++) {
      const j = ascii.charCodeAt(i);
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;
    for (let j = 0; j < words.length; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = hash[0], e = hash[4];
        const temp1 =
          hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash.unshift((temp1 + temp2) | 0);
        hash.pop();
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? "0" : "") + b.toString(16);
      }
    }
    return result;
  }

  async function sha256Hex(text) {
    const raw = String(text || "");
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      try {
        const buf = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
        return Array.from(new Uint8Array(buf))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
      } catch (_) {}
    }
    return sha256Fallback(unescape(encodeURIComponent(raw)));
  }

  function roomStorageKey() {
    return ROOM_PREFIX + (state.passcodeHash || "default");
  }

  function queueStorageKey() {
    return QUEUE_PREFIX + (state.passcodeHash || "default");
  }

  function loadLocalRoom() {
    if (!state.passcodeHash) return;
    try {
      const raw = localStorage.getItem(roomStorageKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          state.checks = parsed.checks && typeof parsed.checks === "object" ? parsed.checks : {};
          state.customItems = Array.isArray(parsed.customItems) ? parsed.customItems : [];
          return;
        }
      }
    } catch (_) {}
    state.checks = {};
    state.customItems = [];
  }

  function saveLocalRoom() {
    if (!state.passcodeHash) return;
    try {
      localStorage.setItem(
        roomStorageKey(),
        JSON.stringify({
          checks: state.checks,
          customItems: state.customItems,
          updatedAt: Date.now()
        })
      );
    } catch (_) {}
  }

  function loadQueue() {
    if (!state.passcodeHash) return;
    try {
      const raw = localStorage.getItem(queueStorageKey());
      const parsed = raw ? JSON.parse(raw) : [];
      state.queue = Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      state.queue = [];
    }
  }

  function saveQueue() {
    if (!state.passcodeHash) return;
    try {
      localStorage.setItem(queueStorageKey(), JSON.stringify(state.queue));
    } catch (_) {}
  }

  function emitChange(reason) {
    state.listeners.forEach((fn) => {
      try {
        fn({
          reason,
          mode: state.mode,
          passcodeHash: state.passcodeHash,
          displayName: state.displayName,
          checks: state.checks,
          customItems: state.customItems,
          queueLength: state.queue.length
        });
      } catch (_) {}
    });
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        resolve();
        return;
      }
      const s = document.createElement("script");
      s.src = src;
      s.async = false;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("Failed to load " + src));
      document.head.appendChild(s);
    });
  }

  async function ensureFirebaseSdk() {
    if (window.firebase && window.firebase.firestore) return window.firebase;
    await loadScript(`https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VER}/firebase-app-compat.js`);
    await loadScript(`https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VER}/firebase-firestore-compat.js`);
    return window.firebase;
  }

  function stopCloudListeners() {
    if (typeof state.unsubChecks === "function") {
      state.unsubChecks();
      state.unsubChecks = null;
    }
    if (typeof state.unsubItems === "function") {
      state.unsubItems();
      state.unsubItems = null;
    }
  }

  async function flushQueue() {
    if (!state.db || !state.passcodeHash || !navigator.onLine || !state.queue.length) return;
    const pending = state.queue.slice();
    const remaining = [];
    const base = state.db.collection("rooms").doc(state.passcodeHash);

    for (let i = 0; i < pending.length; i++) {
      const op = pending[i];
      try {
        if (op.kind === "check") {
          await base.collection("checks").doc(op.id).set(op.payload, { merge: true });
        } else if (op.kind === "upsert_item") {
          await base.collection("custom_items").doc(op.id).set(op.payload, { merge: true });
        } else if (op.kind === "delete_item") {
          await base.collection("custom_items").doc(op.id).delete();
        }
      } catch (_) {
        remaining.push(...pending.slice(i));
        break;
      }
    }
    state.queue = remaining;
    saveQueue();
    state.mode = remaining.length ? "offline-queued" : "cloud";
    emitChange("queue-flushed");
  }

  async function connectCloudIfConfigured() {
    if (!state.passcodeHash) return false;
    if (!isValidFirebaseConfig(window.FIREBASE_CONFIG)) {
      state.mode = "local";
      emitChange("mode");
      return false;
    }
    if (state.cloudConnecting) return false;
    state.cloudConnecting = true;

    try {
      const fb = await ensureFirebaseSdk();
      if (!fb.apps || !fb.apps.length) {
        fb.initializeApp(window.FIREBASE_CONFIG);
      }
      state.db = fb.firestore();
      stopCloudListeners();

      const roomRef = state.db.collection("rooms").doc(state.passcodeHash);

      state.unsubChecks = roomRef.collection("checks").onSnapshot(
        (snap) => {
          const nextChecks = { ...state.checks };
          snap.docChanges().forEach((chg) => {
            if (chg.type === "removed") {
              delete nextChecks[chg.doc.id];
            } else {
              nextChecks[chg.doc.id] = chg.doc.data();
            }
          });
          state.checks = nextChecks;
          saveLocalRoom();
          state.mode = !navigator.onLine || state.queue.length ? "offline-queued" : "cloud";
          emitChange("cloud-checks");
        },
        () => {
          state.mode = state.queue.length ? "offline-queued" : "local";
          emitChange("cloud-error");
        }
      );

      state.unsubItems = roomRef.collection("custom_items").onSnapshot(
        (snap) => {
          const list = [];
          snap.forEach((doc) => {
            list.push({ id: doc.id, ...doc.data() });
          });
          list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
          state.customItems = list;
          saveLocalRoom();
          state.mode = !navigator.onLine || state.queue.length ? "offline-queued" : "cloud";
          emitChange("cloud-items");
        },
        () => {
          state.mode = state.queue.length ? "offline-queued" : "local";
          emitChange("cloud-error");
        }
      );

      state.mode = navigator.onLine ? "cloud" : "offline-queued";
      emitChange("cloud-connected");
      await flushQueue();
      return true;
    } catch (_) {
      state.mode = "local";
      emitChange("cloud-fallback");
      return false;
    } finally {
      state.cloudConnecting = false;
    }
  }

  async function enqueueOrWriteCloud(op) {
    if (!state.db || !isValidFirebaseConfig(window.FIREBASE_CONFIG)) return;
    if (!navigator.onLine) {
      state.queue.push(op);
      saveQueue();
      state.mode = "offline-queued";
      emitChange("queued");
      return;
    }
    const base = state.db.collection("rooms").doc(state.passcodeHash);
    try {
      if (op.kind === "check") {
        await base.collection("checks").doc(op.id).set(op.payload, { merge: true });
      } else if (op.kind === "upsert_item") {
        await base.collection("custom_items").doc(op.id).set(op.payload, { merge: true });
      } else if (op.kind === "delete_item") {
        await base.collection("custom_items").doc(op.id).delete();
      }
      state.mode = state.queue.length ? "offline-queued" : "cloud";
      emitChange("cloud-write");
    } catch (_) {
      state.queue.push(op);
      saveQueue();
      state.mode = "offline-queued";
      emitChange("queued");
    }
  }

  async function login(passcode, displayName) {
    const cleanPass = String(passcode || "").trim();
    const cleanName = String(displayName || "").trim();
    if (cleanPass.length < 4) throw new Error("共用暗號至少需要 4 碼");
    if (!cleanName) throw new Error("請輸入您的稱呼");

    const hash = await sha256Hex(cleanPass);
    state.passcodeHash = hash;
    state.displayName = cleanName;

    try {
      localStorage.setItem(HASH_KEY, hash);
      localStorage.setItem(NAME_KEY, cleanName);
      sessionStorage.setItem(SESSION_NAME_KEY, cleanName);
    } catch (_) {}

    loadLocalRoom();
    loadQueue();
    emitChange("login");
    await connectCloudIfConfigured();
    return { passcodeHash: hash, displayName: cleanName };
  }

  function updateDisplayName(newName) {
    const clean = String(newName || "").trim();
    if (!clean) return false;
    state.displayName = clean;
    try {
      localStorage.setItem(NAME_KEY, clean);
      sessionStorage.setItem(SESSION_NAME_KEY, clean);
    } catch (_) {}
    emitChange("name-changed");
    return true;
  }

  function logout() {
    stopCloudListeners();
    state.passcodeHash = "";
    state.displayName = "";
    state.checks = {};
    state.customItems = [];
    state.queue = [];
    state.mode = "local";
    try {
      localStorage.removeItem(HASH_KEY);
      localStorage.removeItem(NAME_KEY);
      sessionStorage.removeItem(SESSION_NAME_KEY);
    } catch (_) {}
    emitChange("logout");
  }

  function setCheck(itemId, checked) {
    if (!state.passcodeHash || !itemId) return null;
    const payload = {
      itemId: String(itemId),
      checked: Boolean(checked),
      updatedBy: state.displayName || "旅伴",
      updatedAt: Date.now()
    };
    state.checks[itemId] = payload;
    saveLocalRoom();
    emitChange("local-check");
    enqueueOrWriteCloud({ kind: "check", id: String(itemId), payload });
    return payload;
  }

  function clearChecksByPrefix(ids) {
    if (!state.passcodeHash || !Array.isArray(ids)) return;
    ids.forEach((id) => {
      setCheck(id, false);
    });
  }

  function upsertCustomItem(item) {
    if (!state.passcodeHash || !item || !item.title) return null;
    const now = Date.now();
    const id = item.id || `c_${item.type || "item"}_${now}_${Math.random().toString(36).slice(2, 6)}`;
    const existing = state.customItems.find((x) => x.id === id);
    const clean = {
      id,
      type: ["food", "photo", "shop", "must_buy", "personal_a", "personal_b", "must_shoot", "list_meta", "budget_carry", "expense", "seongsu_popup"].includes(item.type) ? item.type : "food",
      title: String(item.title).trim(),
      day: item.day || "ALL",
      note: String(item.note || "").trim(),
      checked: existing ? Boolean(existing.checked) : Boolean(item.checked),
      createdBy: existing ? existing.createdBy : state.displayName || "旅伴",
      updatedBy: state.displayName || "旅伴",
      updatedAt: now
    };

    if (clean.type === "food") {
      clean.lat = typeof item.lat === "number" && !Number.isNaN(item.lat) ? item.lat : null;
      clean.lng = typeof item.lng === "number" && !Number.isNaN(item.lng) ? item.lng : null;
      clean.mapUrl = String(item.mapUrl || "").trim();
      clean.noBeefConfirmed = Boolean(item.noBeefConfirmed);
    } else if (clean.type === "photo" || clean.type === "must_shoot") {
      clean.lat = typeof item.lat === "number" && !Number.isNaN(item.lat) ? item.lat : null;
      clean.lng = typeof item.lng === "number" && !Number.isNaN(item.lng) ? item.lng : null;
      clean.mapUrl = String(item.mapUrl || "").trim();
      clean.bestTime = String(item.bestTime || "").trim();
      clean.focalLength = String(item.focalLength || "").trim();
    } else if (clean.type === "shop") {
      clean.category = String(item.category || "其他").trim();
      clean.url = String(item.url || "").trim();
      clean.priceEstimate = String(item.priceEstimate || "").trim();
      clean.locationHint = String(item.locationHint || "").trim();
      clean.quantity = String(item.quantity || "1").trim();
    } else if (clean.type === "personal_a" || clean.type === "personal_b") {
      clean.url = String(item.url || "").trim();
    } else if (clean.type === "budget_carry") {
      clean.carryTwd = String(item.carryTwd ?? "").trim();
      clean.carryKrw = String(item.carryKrw ?? "").trim();
      clean.fxRate = String(item.fxRate ?? "").trim();
    } else if (clean.type === "expense") {
      clean.method = String(item.method || "cash_krw").trim();
      clean.currency = item.currency === "TWD" ? "TWD" : "KRW";
      clean.amount = Number(item.amount) || 0;
      clean.createdAt = Number(item.createdAt) || now;
    } else if (clean.type === "seongsu_popup") {
      clean.zone = String(item.zone || "custom").trim();
      clean.zoneLabel = String(item.zoneLabel || "自訂聖水點").trim();
      clean.bookingType = String(item.bookingType || "free").trim();
      clean.bookingStatus = String(item.bookingStatus || "免費／免預約").trim();
      clean.badges = Array.isArray(item.badges) ? item.badges.map(String) : ["自訂"];
      clean.dates = String(item.dates || "2027/01/01–01/06").trim();
      clean.hours = String(item.hours || "待確認").trim();
      clean.hasExactAddress = Boolean(item.hasExactAddress);
      clean.koAddress = String(item.koAddress || "").trim();
      clean.zhAddress = String(item.zhAddress || "").trim();
      clean.mapQuery = String(item.mapQuery || "").trim();
      clean.lat = typeof item.lat === "number" && !Number.isNaN(item.lat) ? item.lat : null;
      clean.lng = typeof item.lng === "number" && !Number.isNaN(item.lng) ? item.lng : null;
    }

    const idx = state.customItems.findIndex((x) => x.id === id);
    if (idx >= 0) state.customItems[idx] = clean;
    else state.customItems.unshift(clean);

    saveLocalRoom();
    emitChange("local-item-upsert");
    enqueueOrWriteCloud({ kind: "upsert_item", id, payload: clean });
    return clean;
  }

  function toggleCustomItemCheck(id, checked) {
    const item = state.customItems.find((x) => x.id === id);
    if (item) {
      item.checked = Boolean(checked);
      item.updatedBy = state.displayName || "旅伴";
      item.updatedAt = Date.now();
      saveLocalRoom();
      enqueueOrWriteCloud({ kind: "upsert_item", id, payload: item });
    }
    return setCheck(id, checked);
  }

  function deleteCustomItem(id) {
    if (!state.passcodeHash || !id) return;
    state.customItems = state.customItems.filter((x) => x.id !== id);
    delete state.checks[id];
    saveLocalRoom();
    emitChange("local-item-delete");
    enqueueOrWriteCloud({ kind: "delete_item", id });
  }

  function parseCoordsFromUrl(url) {
    const str = String(url || "").trim();
    if (!str) return null;
    // Google Maps @lat,lng or !3dlat!4dlng or q=lat,lng / query=lat,lng / ll=lat,lng
    const patterns = [
      /@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/,
      /!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/,
      /[?&](?:q|query|ll)=(-?\d{1,3}\.\d+)(?:,|%2C)(-?\d{1,3}\.\d+)/i,
      /^\s*(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/
    ];
    for (const re of patterns) {
      const m = str.match(re);
      if (m) {
        const lat = parseFloat(m[1]);
        const lng = parseFloat(m[2]);
        if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
          return { lat, lng };
        }
      }
    }
    return null;
  }

  function formatTimeHHMM(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  function getCheckMeta(itemId) {
    return state.checks[itemId] || null;
  }

  function isAuthenticated() {
    return Boolean(state.passcodeHash && state.displayName);
  }

  function subscribe(fn) {
    if (typeof fn === "function") state.listeners.push(fn);
    return () => {
      state.listeners = state.listeners.filter((f) => f !== fn);
    };
  }

  function init() {
    try {
      const savedHash = localStorage.getItem(HASH_KEY) || "";
      const sessionName = sessionStorage.getItem(SESSION_NAME_KEY) || "";
      const savedName = sessionName || localStorage.getItem(NAME_KEY) || "";
      if (savedHash && savedName) {
        state.passcodeHash = savedHash;
        state.displayName = savedName;
        loadLocalRoom();
        loadQueue();
        connectCloudIfConfigured();
      }
    } catch (_) {}

    // Cross-tab / multi-window real-time sync in local fallback mode
    window.addEventListener("storage", (e) => {
      if (!state.passcodeHash) return;
      if (e.key === roomStorageKey() && e.newValue) {
        loadLocalRoom();
        emitChange("storage-sync");
      }
    });

    window.addEventListener("online", () => {
      flushQueue();
    });
    window.addEventListener("offline", () => {
      if (isValidFirebaseConfig(window.FIREBASE_CONFIG)) {
        state.mode = "offline-queued";
        emitChange("offline");
      }
    });
  }

  init();

  window.SEOUL_COLLAB = {
    HASH_KEY,
    NAME_KEY,
    isAuthenticated,
    login,
    logout,
    updateDisplayName,
    getPasscodeHash: () => state.passcodeHash,
    getDisplayName: () => state.displayName,
    getMode: () => state.mode,
    getQueueLength: () => state.queue.length,
    getChecks: () => state.checks,
    getCheckMeta,
    setCheck,
    clearChecksByPrefix,
    getCustomItems: () => state.customItems.slice(),
    upsertCustomItem,
    toggleCustomItemCheck,
    deleteCustomItem,
    parseCoordsFromUrl,
    formatTimeHHMM,
    subscribe,
    flushQueue
  };
})();
