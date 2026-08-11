(function () {
  'use strict';

  /* ========================================================================
     Storage helper — localStorage entries that expire after 12 months
     ======================================================================== */
  var TWELVE_MONTHS_MS = 365 * 24 * 60 * 60 * 1000;

  var Store = {
    set: function (key, value) {
      var record = { value: value, expires: Date.now() + TWELVE_MONTHS_MS };
      try { localStorage.setItem(key, JSON.stringify(record)); } catch (e) { /* storage full or unavailable */ }
    },
    get: function (key, fallback) {
      try {
        var raw = localStorage.getItem(key);
        if (!raw) return fallback;
        var record = JSON.parse(raw);
        if (!record || typeof record.expires !== 'number' || record.expires < Date.now()) {
          localStorage.removeItem(key);
          return fallback;
        }
        return record.value;
      } catch (e) {
        return fallback;
      }
    },
    remove: function (key) { try { localStorage.removeItem(key); } catch (e) {} },
    clearAppKeys: function () {
      ['salon.name', 'salon.theme', 'salon.carouselEnabled', 'salon.musicCategory'].forEach(Store.remove);
    }
  };

  /* ========================================================================
     IndexedDB helper — stores photos and music tracks as Blobs
     ======================================================================== */
  var DB_NAME = 'salonSiteDB';
  var DB_VERSION = 1;
  var dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains('photos')) {
          db.createObjectStore('photos', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('tracks')) {
          var store = db.createObjectStore('tracks', { keyPath: 'id' });
          store.createIndex('category', 'category', { unique: false });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbPromise;
  }

  function idbAll(storeName) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(storeName, 'readonly');
        var req = tx.objectStore(storeName).getAll();
        req.onsuccess = function () {
          var rows = req.result || [];
          rows.sort(function (a, b) { return a.addedAt - b.addedAt; });
          resolve(rows);
        };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function idbPut(storeName, record) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(record);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function idbDelete(storeName, id) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(id);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function idbClear(storeName) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).clear();
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function uid() { return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9); }

  /* Media stored longer than 12 months is quietly pruned, matching the
     12-month retention used for the lightweight preference data. */
  function pruneOld(rows) {
    var cutoff = Date.now() - TWELVE_MONTHS_MS;
    return rows.filter(function (r) { return r.addedAt >= cutoff; });
  }

  /* ========================================================================
     Toast
     ======================================================================== */
  var toastEl = document.getElementById('toast');
  var toastTimer = null;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2200);
  }

  /* ========================================================================
     Theme
     ======================================================================== */
  var themeButtons = document.querySelectorAll('#themeSwitch [data-theme-choice]');
  var mql = window.matchMedia('(prefers-color-scheme: dark)');

  function resolveTheme(choice) {
    if (choice === 'system') return mql.matches ? 'dark' : 'light';
    return choice;
  }

  function applyTheme(choice) {
    document.documentElement.setAttribute('data-theme', resolveTheme(choice));
    document.documentElement.setAttribute('data-theme-choice', choice);
    themeButtons.forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.themeChoice === choice);
    });
  }

  function initTheme() {
    var saved = Store.get('salon.theme', document.documentElement.getAttribute('data-theme-choice') || 'system');
    applyTheme(saved);
    themeButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        Store.set('salon.theme', btn.dataset.themeChoice);
        applyTheme(btn.dataset.themeChoice);
      });
    });
    mql.addEventListener('change', function () {
      var current = Store.get('salon.theme', 'system');
      if (current === 'system') applyTheme('system');
    });
  }

  /* ========================================================================
     Salon name
     ======================================================================== */
  var DEFAULT_NAME = "Sonu's Style Studio";
  var navName = document.getElementById('navSalonName');
  var heroName = document.getElementById('heroSalonName');
  var footerName = document.getElementById('footerSalonName');
  var nameInput = document.getElementById('salonNameInput');
  var uploadCatLabel = document.getElementById('uploadCatLabel');

  function applySalonName(name) {
    var clean = (name || '').trim() || DEFAULT_NAME;
    navName.textContent = clean;
    heroName.textContent = clean;
    footerName.textContent = clean;
    nameInput.value = clean;
    document.title = clean + ' — Salon';
  }

  function initSalonName() {
    applySalonName(Store.get('salon.name', DEFAULT_NAME));

    function save() {
      var val = nameInput.value.trim();
      if (!val) { toast('Salon name can\u2019t be empty'); return; }
      Store.set('salon.name', val);
      applySalonName(val);
      toast('Salon name saved');
    }

    document.getElementById('saveSalonName').addEventListener('click', save);
    nameInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') save();
    });
    document.getElementById('renameBtn').addEventListener('click', function () {
      openDrawer();
      nameInput.focus();
      nameInput.select();
    });
  }

  /* ========================================================================
     Settings drawer open/close
     ======================================================================== */
  var drawer = document.getElementById('settingsDrawer');
  var overlay = document.getElementById('drawerOverlay');

  function openDrawer() {
    drawer.hidden = false;
    overlay.hidden = false;
    requestAnimationFrame(function () {
      drawer.classList.add('open');
      overlay.classList.add('open');
    });
    drawer.setAttribute('aria-hidden', 'false');
  }
  function closeDrawer() {
    drawer.classList.remove('open');
    overlay.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    setTimeout(function () { drawer.hidden = true; overlay.hidden = true; }, 320);
  }
  document.getElementById('openSettings').addEventListener('click', openDrawer);
  document.getElementById('closeSettings').addEventListener('click', closeDrawer);
  overlay.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeDrawer();
  });

  /* ========================================================================
     Gallery: photos + carousel / grid
     ======================================================================== */
  var galleryEmpty = document.getElementById('galleryEmpty');
  var carouselWrap = document.getElementById('carouselWrap');
  var gridWrap = document.getElementById('gridWrap');
  var carouselTrack = document.getElementById('carouselTrack');
  var carouselDots = document.getElementById('carouselDots');
  var carouselToggle = document.getElementById('carouselToggle');
  var carouselToggleDrawer = document.getElementById('carouselToggleDrawer');
  var photoCountHint = document.getElementById('photoCountHint');

  var photos = [];        // [{id, addedAt, url}]
  var carouselIndex = 0;
  var carouselTimer = null;
  var objectUrls = [];

  function revokeObjectUrls() {
    objectUrls.forEach(function (u) { URL.revokeObjectURL(u); });
    objectUrls = [];
  }

  function loadPhotos() {
    return idbAll('photos').then(function (rows) {
      var kept = pruneOld(rows);
      if (kept.length !== rows.length) {
        rows.filter(function (r) { return kept.indexOf(r) === -1; })
          .forEach(function (r) { idbDelete('photos', r.id); });
      }
      revokeObjectUrls();
      photos = kept.map(function (r) {
        var url = URL.createObjectURL(r.blob);
        objectUrls.push(url);
        return { id: r.id, url: url };
      });
      renderGallery();
    });
  }

  function renderGallery() {
    photoCountHint.textContent = photos.length + (photos.length === 1 ? ' photo stored' : ' photos stored');

    if (photos.length === 0) {
      galleryEmpty.hidden = false;
      carouselWrap.hidden = true;
      gridWrap.hidden = true;
      stopAutoplay();
      return;
    }
    galleryEmpty.hidden = true;

    var useCarousel = Store.get('salon.carouselEnabled', true);
    carouselToggle.checked = useCarousel;
    carouselToggleDrawer.checked = useCarousel;

    if (useCarousel) {
      gridWrap.hidden = true;
      carouselWrap.hidden = false;
      renderCarousel();
    } else {
      carouselWrap.hidden = true;
      stopAutoplay();
      gridWrap.hidden = false;
      renderGrid();
    }
  }

  function renderCarousel() {
    carouselTrack.innerHTML = '';
    carouselDots.innerHTML = '';
    photos.forEach(function (p, i) {
      var slide = document.createElement('div');
      slide.className = 'slide';
      var img = document.createElement('img');
      img.src = p.url;
      img.alt = 'Salon photo ' + (i + 1);
      img.loading = 'lazy';
      var remove = document.createElement('button');
      remove.className = 'remove-photo';
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Remove this photo');
      remove.textContent = '\u2715';
      remove.addEventListener('click', function () { removePhoto(p.id); });
      slide.appendChild(img);
      slide.appendChild(remove);
      carouselTrack.appendChild(slide);

      var dot = document.createElement('button');
      dot.type = 'button';
      dot.setAttribute('aria-label', 'Go to photo ' + (i + 1));
      if (i === carouselIndex) dot.classList.add('active');
      dot.addEventListener('click', function () { goToSlide(i); });
      carouselDots.appendChild(dot);
    });
    if (carouselIndex >= photos.length) carouselIndex = 0;
    updateCarouselPosition();
    startAutoplay();
  }

  function updateCarouselPosition() {
    carouselTrack.style.transform = 'translateX(-' + (carouselIndex * 100) + '%)';
    Array.prototype.forEach.call(carouselDots.children, function (dot, i) {
      dot.classList.toggle('active', i === carouselIndex);
    });
  }

  function goToSlide(i) {
    if (!photos.length) return;
    carouselIndex = (i + photos.length) % photos.length;
    updateCarouselPosition();
  }

  function startAutoplay() {
    stopAutoplay();
    if (photos.length < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    carouselTimer = setInterval(function () { goToSlide(carouselIndex + 1); }, 4200);
  }
  function stopAutoplay() { clearInterval(carouselTimer); carouselTimer = null; }

  document.getElementById('carPrev').addEventListener('click', function () { goToSlide(carouselIndex - 1); startAutoplay(); });
  document.getElementById('carNext').addEventListener('click', function () { goToSlide(carouselIndex + 1); startAutoplay(); });
  carouselWrap.addEventListener('mouseenter', stopAutoplay);
  carouselWrap.addEventListener('mouseleave', startAutoplay);

  // basic touch swipe
  (function () {
    var startX = null;
    carouselTrack.addEventListener('touchstart', function (e) { startX = e.touches[0].clientX; }, { passive: true });
    carouselTrack.addEventListener('touchend', function (e) {
      if (startX === null) return;
      var dx = e.changedTouches[0].clientX - startX;
      if (Math.abs(dx) > 40) goToSlide(carouselIndex + (dx < 0 ? 1 : -1));
      startX = null;
    });
  })();

  function renderGrid() {
    gridWrap.innerHTML = '';
    photos.forEach(function (p, i) {
      var item = document.createElement('div');
      item.className = 'grid-item';
      var img = document.createElement('img');
      img.src = p.url;
      img.alt = 'Salon photo ' + (i + 1);
      img.loading = 'lazy';
      var remove = document.createElement('button');
      remove.className = 'remove-photo';
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Remove this photo');
      remove.textContent = '\u2715';
      remove.addEventListener('click', function () { removePhoto(p.id); });
      item.appendChild(img);
      item.appendChild(remove);
      gridWrap.appendChild(item);
    });
  }

  function removePhoto(id) {
    idbDelete('photos', id).then(loadPhotos);
  }

  function handlePhotoFiles(fileList) {
    var files = Array.prototype.filter.call(fileList, function (f) { return f.type.indexOf('image/') === 0; });
    if (!files.length) return;
    Promise.all(files.map(function (file) {
      return idbPut('photos', { id: uid(), blob: file, addedAt: Date.now() });
    })).then(function () {
      toast(files.length + (files.length === 1 ? ' photo added' : ' photos added'));
      loadPhotos();
    });
  }

  document.getElementById('photoInput').addEventListener('change', function (e) { handlePhotoFiles(e.target.files); e.target.value = ''; });
  document.getElementById('photoInputDrawer').addEventListener('change', function (e) { handlePhotoFiles(e.target.files); e.target.value = ''; });

  function setCarouselEnabled(enabled) {
    Store.set('salon.carouselEnabled', enabled);
    carouselToggle.checked = enabled;
    carouselToggleDrawer.checked = enabled;
    renderGallery();
  }
  carouselToggle.addEventListener('change', function () { setCarouselEnabled(carouselToggle.checked); });
  carouselToggleDrawer.addEventListener('change', function () { setCarouselEnabled(carouselToggleDrawer.checked); });

  document.getElementById('clearPhotos').addEventListener('click', function () {
    if (!confirm('Remove all uploaded photos from this device?')) return;
    idbClear('photos').then(function () { toast('Photos cleared'); loadPhotos(); });
  });

  /* ========================================================================
     Music player
     ======================================================================== */
  var CATEGORIES = ['all', 'punjabi', 'bollywood', 'marwadi', 'bhajan'];
  var CATEGORY_LABELS = { all: 'All', punjabi: 'Punjabi', bollywood: 'Bollywood', marwadi: 'Marwadi', bhajan: 'Bhajan' };

  var catButtons = document.querySelectorAll('#musicCategorySwitch [data-cat]');
  var trackListEl = document.getElementById('trackList');
  var musicInput = document.getElementById('musicInput');
  var audioEl = document.getElementById('audioEl');
  var playerEl = document.getElementById('musicPlayer');
  var playerToggle = document.getElementById('playerToggle');
  var playerTrackName = document.getElementById('playerTrackName');
  var playerCatName = document.getElementById('playerCatName');
  var playerPlayPause = document.getElementById('playerPlayPause');

  var allTracks = [];      // raw rows from IndexedDB: {id, category, blob, name, addedAt}
  var selectedCategory = 'punjabi'; // which category new uploads go to / drawer is browsing
  var playQueue = [];       // tracks available to the player for the current playback category
  var queueIndex = -1;
  var currentTrackUrl = null;

  function loadTracks() {
    return idbAll('tracks').then(function (rows) {
      var kept = pruneOld(rows);
      if (kept.length !== rows.length) {
        rows.filter(function (r) { return kept.indexOf(r) === -1; })
          .forEach(function (r) { idbDelete('tracks', r.id); });
      }
      allTracks = kept;
      renderTrackList();
    });
  }

  function tracksForCategory(cat) {
    if (cat === 'all') return allTracks;
    return allTracks.filter(function (t) { return t.category === cat; });
  }

  function renderTrackList() {
    trackListEl.innerHTML = '';
    var rows = tracksForCategory(selectedCategory);
    if (!rows.length) {
      var li = document.createElement('li');
      li.className = 'empty-hint';
      li.textContent = 'No tracks yet in ' + CATEGORY_LABELS[selectedCategory] + '. Upload some below.';
      trackListEl.appendChild(li);
      return;
    }
    rows.forEach(function (t) {
      var li = document.createElement('li');
      var name = document.createElement('span');
      name.className = 'tname';
      name.textContent = t.name + (selectedCategory === 'all' ? ' \u2022 ' + CATEGORY_LABELS[t.category] : '');
      var del = document.createElement('button');
      del.type = 'button';
      del.setAttribute('aria-label', 'Delete track');
      del.textContent = '\u2715';
      del.addEventListener('click', function () {
        idbDelete('tracks', t.id).then(loadTracks);
      });
      li.appendChild(name);
      li.appendChild(del);
      trackListEl.appendChild(li);
    });
  }

  function setSelectedCategory(cat, opts) {
    selectedCategory = cat;
    Store.set('salon.musicCategory', cat);
    catButtons.forEach(function (btn) { btn.classList.toggle('active', btn.dataset.cat === cat); });
    uploadCatLabel.textContent = cat === 'all' ? 'All' : CATEGORY_LABELS[cat];
    document.getElementById('musicUploadLabel').style.display = cat === 'all' ? 'none' : 'inline-flex';
    renderTrackList();
    if (!opts || opts.loadQueue !== false) loadQueueForPlayback(cat);
  }

  function loadQueueForPlayback(cat) {
    playQueue = tracksForCategory(cat);
    queueIndex = -1;
    playerCatName.textContent = CATEGORY_LABELS[cat];
    if (!playQueue.length) {
      playerTrackName.textContent = 'No tracks in this category';
      stopPlayback();
    }
  }

  catButtons.forEach(function (btn) {
    btn.addEventListener('click', function () { setSelectedCategory(btn.dataset.cat); });
  });

  musicInput.addEventListener('change', function (e) {
    var files = Array.prototype.filter.call(e.target.files, function (f) { return f.type.indexOf('audio/') === 0; });
    if (!files.length) { e.target.value = ''; return; }
    Promise.all(files.map(function (file) {
      return idbPut('tracks', { id: uid(), category: selectedCategory, blob: file, name: file.name.replace(/\.[a-z0-9]+$/i, ''), addedAt: Date.now() });
    })).then(function () {
      toast(files.length + (files.length === 1 ? ' track added' : ' tracks added'));
      e.target.value = '';
      loadTracks();
    });
  });

  function playTrackAt(index) {
    if (!playQueue.length) return;
    queueIndex = (index + playQueue.length) % playQueue.length;
    var track = playQueue[queueIndex];
    if (currentTrackUrl) URL.revokeObjectURL(currentTrackUrl);
    currentTrackUrl = URL.createObjectURL(track.blob);
    audioEl.src = currentTrackUrl;
    audioEl.play().catch(function () { /* autoplay may be blocked until user gesture; play/pause button still works */ });
    playerTrackName.textContent = track.name;
    playerCatName.textContent = CATEGORY_LABELS[track.category] || CATEGORY_LABELS[selectedCategory];
  }

  function stopPlayback() {
    audioEl.pause();
    audioEl.removeAttribute('src');
    playerEl.classList.remove('playing');
    playerPlayPause.textContent = '\u25B6\uFE0F';
    playerPlayPause.setAttribute('aria-label', 'Play');
  }

  document.getElementById('playerPrev').addEventListener('click', function () {
    if (queueIndex === -1) { playTrackAt(0); return; }
    playTrackAt(queueIndex - 1);
  });
  document.getElementById('playerNext').addEventListener('click', function () {
    if (queueIndex === -1) { playTrackAt(0); return; }
    playTrackAt(queueIndex + 1);
  });
  playerPlayPause.addEventListener('click', function () {
    if (!playQueue.length) { toast('Upload some tracks first \u266A'); return; }
    if (audioEl.paused) {
      if (!audioEl.src) { playTrackAt(0); }
      else audioEl.play();
    } else {
      audioEl.pause();
    }
  });
  audioEl.addEventListener('play', function () {
    playerEl.classList.add('playing');
    playerPlayPause.textContent = '\u23F8';
    playerPlayPause.setAttribute('aria-label', 'Pause');
  });
  audioEl.addEventListener('pause', function () {
    playerEl.classList.remove('playing');
    playerPlayPause.textContent = '\u25B6\uFE0F';
    playerPlayPause.setAttribute('aria-label', 'Play');
  });
  audioEl.addEventListener('ended', function () { playTrackAt(queueIndex + 1); });

  playerToggle.addEventListener('click', function () {
    var collapsed = playerEl.classList.toggle('collapsed');
    playerToggle.setAttribute('aria-expanded', String(!collapsed));
  });
  document.getElementById('openMusicFromHero').addEventListener('click', function () {
    playerEl.classList.remove('collapsed');
    playerToggle.setAttribute('aria-expanded', 'true');
    playerEl.scrollIntoView({ block: 'nearest' });
  });

  /* ========================================================================
     Reset all
     ======================================================================== */
  document.getElementById('resetAll').addEventListener('click', function () {
    if (!confirm('This clears the salon name, theme, photos and music from this device. Continue?')) return;
    Store.clearAppKeys();
    Promise.all([idbClear('photos'), idbClear('tracks')]).then(function () {
      location.reload();
    });
  });

  /* ========================================================================
     Init
     ======================================================================== */
  function init() {
    initTheme();
    initSalonName();
    setSelectedCategory(Store.get('salon.musicCategory', 'punjabi'), { loadQueue: false });
    loadPhotos();
    loadTracks().then(function () { loadQueueForPlayback(selectedCategory); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
