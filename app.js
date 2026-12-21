// Main Application Controller & Progress Persistence
const App = (() => {
  const STORAGE_KEY = 'thai_dlt_practice_progress_v1';
  const ALL_STAGES = ['color', 'depth', 'peripheral', 'brake', 'drive1', 'drive2', 'drive3'];
  const PHYSICAL_STAGES = ['color', 'depth', 'peripheral', 'brake'];
  const DRIVING_STAGES = ['drive1', 'drive2', 'drive3', 'drive_all'];

  let progress = loadProgress();

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // ignore storage errors
    }
  }

  function showScreen(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    document.getElementById(id).classList.add('active');
  }

  function refreshUI() {
    let physCount = 0;
    let driveCount = 0;

    ALL_STAGES.forEach((id) => {
      const passed = !!progress[id];
      const card = document.getElementById('card-' + id);
      const badge = document.getElementById('badge-' + id);
      if (card) card.classList.toggle('passed', passed);
      if (badge) {
        badge.textContent = passed ? 'ผ่าน' : 'ยังไม่ผ่าน';
        badge.classList.toggle('pass', passed);
      }
      if (passed) {
        if (PHYSICAL_STAGES.includes(id)) physCount++;
        else driveCount++;
      }
    });

    const total = physCount + driveCount;
    document.getElementById('overall-progress').textContent = `${total} / 7 ผ่าน`;
    document.getElementById('stat-physical').textContent = `${physCount}/4`;
    document.getElementById('stat-driving').textContent = `${driveCount}/3`;
  }

  function openStage(stageId) {
    SoundFX.click();
    PhysicalTests.stop();
    DrivingTests.stop();

    if (PHYSICAL_STAGES.includes(stageId)) {
      showScreen('screen-physical');
      PhysicalTests.start(stageId);
    } else if (DRIVING_STAGES.includes(stageId)) {
      showScreen('screen-driving');
      DrivingTests.start(stageId);
    }
  }

  function goHome() {
    SoundFX.click();
    PhysicalTests.stop();
    DrivingTests.stop();
    showScreen('screen-home');
    refreshUI();
  }

  function markPassed(stageId) {
    progress[stageId] = true;
    saveProgress();
    refreshUI();
  }

  function startNextUnfinished() {
    const next = ALL_STAGES.find((id) => !progress[id]) || ALL_STAGES[0];
    openStage(next);
  }

  function showLicenseModal() {
    SoundFX.click();
    const physCount = PHYSICAL_STAGES.filter((id) => progress[id]).length;
    const driveCount = DRIVING_STAGES.filter((id) => progress[id]).length;
    const allDone = physCount === 4 && driveCount === 3;

    document.getElementById('lic-status').textContent = allDone ? 'พร้อมสอบจริง' : 'กำลังฝึก';
    document.getElementById('lic-phys').textContent = `${physCount}/4`;
    document.getElementById('lic-drive').textContent = `${driveCount}/3`;
    document.getElementById('lic-date').textContent = new Date().toLocaleDateString('th-TH', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
    document.getElementById('lic-note').textContent = allDone
      ? 'ผ่านครบทุกด่านแล้ว พร้อมสอบจริง'
      : 'ผ่านครบ 7 ด่านเพื่อปลดล็อกสถานะพร้อมสอบ';

    document.getElementById('license-modal').classList.remove('hidden');
  }

  function closeLicenseModal() {
    document.getElementById('license-modal').classList.add('hidden');
  }

  function resetAllProgress() {
    progress = {};
    saveProgress();
    refreshUI();
    closeLicenseModal();
  }

  // Sound toggle button
  document.getElementById('btn-sound').addEventListener('click', () => {
    const on = SoundFX.toggle();
    document.getElementById('btn-sound').innerHTML = Icons.svg(on ? 'volume' : 'volume-x', 18);
  });

  // Init
  refreshUI();

  return {
    openStage,
    goHome,
    markPassed,
    startNextUnfinished,
    showLicenseModal,
    closeLicenseModal,
    resetAllProgress
  };
})();
