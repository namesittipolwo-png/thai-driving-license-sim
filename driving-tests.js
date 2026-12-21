// 3 Thai DLT Practical Driving Stations (Canvas 2D Top-Down Simulator)
// Scale: 1 pixel = 2 cm (so 50 px = 1 meter, 12.5 px = 25 cm)
// Car dimensions: length 92 px (~4.6m? Actually at 1px=4cm -> 110px = 4.4m, width 46px = 1.84m)
// Let's use 1 px = 4 cm (25 px = 1 meter, 6.25 px = 25 cm -> let's make curb tolerance 10 px displayed as 25 cm so it's playable & fair!)
// Even better: 1 px = 2.5 cm -> 10 px = 25 cm, 40 px = 100 cm (1m), car length = 110 px, car width = 50 px.

const DrivingTests = (() => {
  const canvas = document.getElementById('driving-canvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;

  const CM_PER_PX = 2.5;
  const CAR_LEN = 108;
  const CAR_WID = 50;
  const WHEELBASE = 72;

  let currentStage = null; // 'drive1' | 'drive2' | 'drive3'
  let continuousMode = false;
  let cameraMode = 'fp'; // 'fp' (3D First-person default) | 'chase' (3D 3rd-person) | 'top' (3D Top-down)
  let animId = null;
  let finished = false;
  let toastText = '';
  let toastTimer = null;

  // Demo & Mistake Replay state
  let playbackMode = null; // null | 'demo' | 'replay'
  let playbackDone = false;
  let demoStep = 0;
  let demoWait = 0;
  let replayFrames = [];
  let replayTick = 0;
  let replayPlayIndex = 0;
  let lastMistake = null;

  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  // Adjustable side mirrors (yaw: -0.25..+0.25 rad, pitch: -25..+35 px)
  const mirrors = {
    active: 'left',
    left: { yaw: 0, pitch: 0 },
    right: { yaw: 0, pitch: 0 }
  };

  // Procedural realistic textures (asphalt, grass, leather dashboard)
  function createNoisePattern(size, baseRgb, variance, speckChance = 0.25) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    const img = g.createImageData(size, size);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      let delta = (Math.random() - 0.5) * variance;
      if (Math.random() < speckChance) delta += (Math.random() < 0.5 ? -18 : 18);
      d[i] = Math.max(0, Math.min(255, baseRgb[0] + delta));
      d[i + 1] = Math.max(0, Math.min(255, baseRgb[1] + delta));
      d[i + 2] = Math.max(0, Math.min(255, baseRgb[2] + delta));
      d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return ctx.createPattern(c, 'repeat');
  }

  const asphaltPattern = createNoisePattern(96, [58, 63, 72], 24, 0.35);
  const grassPattern = createNoisePattern(96, [48, 92, 54], 30, 0.4);
  const leatherPattern = createNoisePattern(64, [24, 28, 36], 14, 0.2);

  const STAGE_GUIDES = {
    drive1: {
      title: 'ด่านที่ 1: วิธีขับเดินหน้า-ถอยหลังในทางตรง',
      methods: [
        {
          name: 'วิธีที่ 1: เล็งกึ่งกลางพวงมาลัยและหน้ารถ (เหมาะตอนเดินหน้า)',
          steps: [
            'ตั้งลำรถให้ตรงกับช่องเสาก่อนเข้าซอง ล้อต้องตรง (พวงมาลัย 0°)',
            'มองไกลไปที่ปลายซอง ไม่ก้มมองใกล้หน้ารถเกินไป จะช่วยให้คุมรถตรงกว่า',
            'ค่อยๆ ปล่อยไหลเดินหน้าช้าๆ ประคองพวงมาลัยนิ่งๆ จนท้ายรถเลยเสาต้นสุดท้าย'
          ]
        },
        {
          name: 'วิธีที่ 2: แบ่งช่องไฟกระจกข้างซ้าย-ขวา (เหมาะตอนถอยหลัง)',
          steps: [
            'เมื่อถึงจุดกลับตัว ให้หยุดรถสนิทแล้วเข้าเกียร์ถอยหลัง (R) โดยยังไม่หมุนพวงมาลัย',
            'มองกระจกข้างซ้ายสลับขวา ให้ระยะห่างระหว่างตัวรถกับแนวเสาทั้งสองฝั่งเท่ากัน',
            'ถ้าท้ายรถเอียงไปทางซ้าย ให้แตะพวงมาลัยขวาเบาๆ แล้วรีบคืนตรง (อย่าหักแรง!)',
            'ถอยช้าๆ จนหน้ารถพ้นเสาต้นแรกกลับเข้าจุดเริ่มต้น'
          ]
        }
      ],
      tip: 'เคล็ดลับสนามจริง: ถอยหลังให้ "ปล่อยเบรคไหลช้าๆ" แทบไม่ต้องเหยียบคันเร่ง และปรับพวงมาลัยทีละนิดเดียว (ไม่เกิน 1/8 รอบ)'
    },
    drive2: {
      title: 'ด่านที่ 2: วิธีจอดรถเทียบทางเท้า (ห่าง ≤ 25 ซม.)',
      methods: [
        {
          name: 'วิธีที่ 1: เล็งแนวขอบฟุตบาทที่กึ่งกลางหน้ารถ (จุดเล็งฝากระโปรง)',
          steps: [
            'ขับเข้าใกล้ทางเท้าด้านซ้ายช้าๆ ในโหมดมุมมองคนขับ (กด C) จะเห็นขอบฝากระโปรงหน้า',
            'เลี้ยงรถให้แนวเส้นขอบฟุตบาทด้านซ้าย วิ่งผ่านบริเวณกึ่งกลางหน้ารถ (หรือก้านที่ปัดน้ำฝนด้านซ้าย)',
            'เมื่อตัวรถขนานฟุตบาทแล้ว ให้ตั้งพวงมาลัยตรงและค่อยๆ ไหลเข้าหาเส้นหยุด'
          ]
        },
        {
          name: 'วิธีที่ 2: กดกระจกมองข้างซ้ายดูล้อและขอบทางเท้า',
          steps: [
            'กดปุ่ม "ดูฟุตบาท" ที่แผงปรับกระจก เพื่อกดกระจกมองข้างซ้ายลงจนเห็นมือจับประตูหลังและขอบฟุตบาท',
            'เลี้ยงรถให้ช่องว่างระหว่างตัวรถกับขอบฟุตบาทในกระจกเหลือประมาณ 1 คืบ (≤ 25 ซม.)',
            'ดูระยะขอบทางแบบเรียลไทม์ที่แถบข้อมูลด้านขวาให้ขึ้น ≤ 25 ซม.'
          ]
        },
        {
          name: 'วิธีหยุดรถให้พอดีเส้นหยุด (ไม่ล้ำ และห่างไม่เกิน 1 เมตร)',
          steps: [
            'สังเกตเส้นหยุดสีแดงด้านหน้า เมื่อเส้นหยุดเริ่มหายไปใต้ฝากระโปรง/เสา A ให้ชะลอ',
            'หยุดรถเมื่อกันชนหน้าอยู่ในโซนสีเขียวก่อนเส้นหยุดสีแดง แล้วกด Space เพื่อตรวจผล'
          ]
        }
      ],
      tip: 'เคล็ดลับสนามจริง: ห้ามปีนฟุตบาทเด็ดขาด! ถ้าชิดเกินไปให้หักขวาออกนิดหนึ่งแล้วค่อยคืนซ้ายตั้งลำใหม่'
    },
    drive3: {
      title: 'ด่านที่ 3: วิธีถอยหลังเข้าจอดเทียบข้าง (ไม่เกิน 7 เกียร์)',
      methods: [
        {
          name: 'วิธีที่ 1: สูตรมาตรฐาน 45 องศา (3 จังหวะ — นิยมสุดในไทย)',
          steps: [
            'จังหวะที่ 1 (ตั้งลำ): ขับเดินหน้าเลยซองจอดไป ให้ตัวรถห่างจากแนวเสาซ้ายประมาณ 50 ซม. และท้ายรถอยู่เสมอกับเสาต้นหน้าของซอง',
            'จังหวะที่ 2 (หักซ้ายสุดถอย 45°): เข้าเกียร์ถอยหลัง (R) หักพวงมาลัยซ้ายสุด ถอยช้าๆ จนตัวรถทำมุมเฉียง ~45° (มองกระจกขวาเห็นเสาต้นหลังในสุดของซอง)',
            'จังหวะที่ 3 (คืนล้อตรงถอยตรง): คืนพวงมาลัยให้ล้อตรง ถอยตรงเข้าไปจนมุมหน้ารถฝั่งซ้ายพ้นเสาต้นหน้าของซอง',
            'จังหวะที่ 4 (หักขวาสุดตั้งลำ): หักพวงมาลัยขวาสุดแล้วถอยช้าๆ หน้ารถจะกวาดเข้ามาขนานกับฟุตบาทพอดี คืนล้อตรงแล้วกด Space ตรวจผล!'
          ]
        },
        {
          name: 'วิธีที่ 2: สูตรแก้งานเมื่อรถชิดหรือห่างเกินไป (คุมไม่ให้เกิน 7 เกียร์)',
          steps: [
            'ถ้าถอยแล้วท้ายรถใกล้ฟุตบาทเกินไปก่อนรถจะขนาน: หยุดรถ เข้าเกียร์ D หักซ้ายเดินหน้าจัดหัวรถเข้าซอง แล้วถอยตั้งลำใหม่',
            'ถ้าถอยแล้วรถยังห่างฟุตบาทเกินไป: เดินหน้าหักซ้ายเล็กน้อยแล้วถอยหักขวาเข้าหาฟุตบาท',
            'จำไว้ว่าเปลี่ยนเกียร์ D <-> R นับ 1 ครั้ง (ได้สูงสุด 7 ครั้ง) ดังนั้นแต่ละเกียร์ควรขยับให้คุ้มที่สุด'
          ]
        }
      ],
      tip: 'เคล็ดลับฝึกในเกม: ลองซ้อมใน "มุมสูง (Top-Down)" ให้เข้าใจจังหวะ 45 องศาก่อน แล้วค่อยกด C สลับเป็น "มุมมองคนขับ (First Person)" เพื่อจำความรู้สึกจริง!'
    }
  };

  const keys = { up: false, down: false, left: false, right: false };

  let car = null;
  let poles = [];
  let curbs = []; // { x, y, w, h, label }
  let zones = {};
  let stageState = {};
  let gearShifts = 0;
  let lastGear = 'N'; // 'D' or 'R'

  function createCar(x, y, angle) {
    return {
      x,
      y,
      angle, // radians, 0 = right, -PI/2 = up
      speed: 0,
      steer: 0, // radians
      maxSteer: 0.62,
      maxFwd: 3.1,
      maxRev: -2.2
    };
  }

  function getCarCorners(c) {
    const cos = Math.cos(c.angle);
    const sin = Math.sin(c.angle);
    const hl = CAR_LEN / 2;
    const hw = CAR_WID / 2;
    // Front-left, front-right, rear-right, rear-left
    const local = [
      { x: hl, y: -hw },
      { x: hl, y: hw },
      { x: -hl, y: hw },
      { x: -hl, y: -hw }
    ];
    return local.map((p) => ({
      x: c.x + p.x * cos - p.y * sin,
      y: c.y + p.x * sin + p.y * cos
    }));
  }

  function pointInCar(px, py, c, pad = 0) {
    const dx = px - c.x;
    const dy = py - c.y;
    const cos = Math.cos(-c.angle);
    const sin = Math.sin(-c.angle);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    return Math.abs(lx) <= CAR_LEN / 2 + pad && Math.abs(ly) <= CAR_WID / 2 + pad;
  }

  function rectHitsCar(rect, c) {
    const corners = getCarCorners(c);
    for (const pt of corners) {
      if (pt.x >= rect.x && pt.x <= rect.x + rect.w && pt.y >= rect.y && pt.y <= rect.y + rect.h) {
        return true;
      }
    }
    // Also check rect corners inside car
    const rPts = [
      { x: rect.x, y: rect.y },
      { x: rect.x + rect.w, y: rect.y },
      { x: rect.x + rect.w, y: rect.y + rect.h },
      { x: rect.x, y: rect.y + rect.h }
    ];
    for (const pt of rPts) {
      if (pointInCar(pt.x, pt.y, c, 0)) return true;
    }
    return false;
  }

  function showToast(msg, ms = 2200) {
    toastText = msg;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastText = ''; }, ms);
  }

  function setupStage(stage) {
    currentStage = stage;
    finished = false;
    playbackMode = null;
    playbackDone = false;
    demoStep = 0;
    demoWait = 0;
    replayFrames = [];
    replayTick = 0;
    lastMistake = null;
    gearShifts = 0;
    lastGear = 'N';
    poles = [];
    curbs = [];
    zones = {};
    stageState = {};

    document.getElementById('drive-overlay').classList.add('hidden');
    const pbBar = document.getElementById('playback-bar');
    if (pbBar) pbBar.classList.add('hidden');
    const btnReplay = document.getElementById('btn-replay');
    if (btnReplay) btnReplay.classList.add('hidden');
    const modePrefix = continuousMode ? '[ต่อเนื่อง] ' : '';

    if (stage === 'drive1') {
      // ด่านที่ 1: เดินหน้า-ถอยหลังในทางตรง (เริ่มหน้ารถเอียง!)
      document.getElementById('drive-title').textContent = modePrefix + 'ด่าน 1: เดินหน้า-ถอยหลังทางตรง';
      document.getElementById('drive-desc').textContent = 'ตั้งลำรถให้ตรง ขับเดินหน้าผ่านซองเสาแล้วถอยหลังกลับ ห้ามชนเสา';
      document.getElementById('drive-objective').textContent = '1) ตั้งลำรถให้ตรงกับซองเสา (หน้ารถเริ่มเอียงอยู่)\n2) ขับเดินหน้าผ่านซองให้เลยเส้นสีเขียวด้านขวา\n3) ถอยหลังตรงกลับเข้าจุดเริ่มต้นสีฟ้า';

      // Start crooked & slightly offset so player must straighten the car first!
      const startAngle = continuousMode ? -0.34 : -0.26;
      const startY = H / 2 + (continuousMode ? 36 : 24);
      car = createCar(92, startY, startAngle);
      const laneTop = H / 2 - 44;
      const laneBot = H / 2 + 44;
      for (let x = 265; x <= 690; x += 70) {
        poles.push({ x, y: laneTop, r: 7 });
        poles.push({ x, y: laneBot, r: 7 });
      }
      zones.start = { x: 40, y: H / 2 - 52, w: 175, h: 104 };
      zones.end = { x: 720, y: H / 2 - 52, w: 145, h: 104 };
      stageState.reachedEnd = false;
    } else if (stage === 'drive2') {
      // ด่านที่ 2: จอดรถเทียบทางเท้า
      document.getElementById('drive-title').textContent = modePrefix + 'ด่าน 2: จอดเทียบทางเท้า';
      document.getElementById('drive-desc').textContent = 'เทียบฟุตบาทซ้ายให้ล้อห่างไม่เกิน 25 ซม. และกันชนหน้าไม่ล้ำเส้นหยุด';
      document.getElementById('drive-objective').textContent = '1) ขับเดินหน้าชิดฟุตบาทด้านซ้าย (ดูจากกระจกข้างซ้ายหรือมุมสูง)\n2) หยุดรถให้กันชนหน้าอยู่ในโซนสีเขียวก่อนเส้นหยุด\n3) กด Space หรือปุ่ม "หยุดรถ / ตรวจผล"';

      car = createCar(130, 310, 0);
      // Left curb (top side of screen when driving right)
      curbs.push({ x: 80, y: 120, w: 740, h: 36, label: 'ทางเท้า (ฟุตบาทด้านซ้าย)' });
      zones.stopLineX = 720;
      zones.stopZone = { x: 680, y: 156, w: 40, h: 90 }; // 1 meter before stop line
    } else if (stage === 'drive3') {
      // ด่านที่ 3: ถอยหลังเข้าจอดเทียบข้าง (Parallel Parking <= 7 gears)
      document.getElementById('drive-title').textContent = modePrefix + 'ด่าน 3: ถอยเข้าซองเทียบข้าง';
      document.getElementById('drive-desc').textContent = 'ถอยเข้าซองด้านซ้ายให้ขนานในกรอบ เปลี่ยนเกียร์ไม่เกิน 7 ครั้ง แล้วกดตรวจผล';
      document.getElementById('drive-objective').textContent = '1) ขับเลยซองจอดด้านซ้ายไปเล็กน้อย\n2) ถอยหลังเข้าซองให้รถขนานอยู่ในกรอบสีเหลือง\n3) เปลี่ยนเกียร์ได้ไม่เกิน 7 ครั้ง ห้ามชนเสาหรือฟุตบาท\n4) กด Space เพื่อส่งงานตรวจผล';

      car = createCar(160, 305, 0);
      // Curb behind the parking bay (top)
      curbs.push({ x: 60, y: 105, w: 780, h: 32, label: 'ขอบทางเท้า' });

      // Parking bay: authentic Thai DLT size (length ~ 205px, depth = car width + 1m = 90px)
      zones.bay = { x: 330, y: 137, w: 205, h: 90 };

      // Poles framing the left and right of the parking bay
      const bayLeft = zones.bay.x;
      const bayRight = zones.bay.x + zones.bay.w;
      const bayTop = zones.bay.y + 6;
      const bayBot = zones.bay.y + zones.bay.h;
      poles.push(
        { x: bayLeft, y: bayTop, r: 7 },
        { x: bayLeft, y: bayBot, r: 7 },
        { x: bayLeft - 55, y: bayBot, r: 7 },
        { x: bayRight, y: bayTop, r: 7 },
        { x: bayRight, y: bayBot, r: 7 },
        { x: bayRight + 55, y: bayBot, r: 7 }
      );
    }

    updateTelemetry();
    if (typeof Yaris3D !== 'undefined' && Yaris3D.available) {
      Yaris3D.rebuildStage(poles, curbs, zones, stage);
    }
    const camBtn = document.getElementById('btn-camera');
    if (camBtn) {
      camBtn.innerHTML =
        cameraMode === 'chase' ? `${Icons.svg('car', 16)} ท้ายรถ (C)` :
        cameraMode === 'fp' ? `${Icons.svg('eye', 16)} คนขับ (C)` :
        `${Icons.svg('camera', 16)} มุมสูง (C)`;
    }
  }

  function endStage(passed, title, msg) {
    if (passed) {
      SoundFX.success();
      App.markPassed(currentStage);

      // Continuous 3-stage progression: drive1 -> drive2 -> drive3
      if (continuousMode && currentStage === 'drive1') {
        finished = true;
        showToast('ผ่านด่าน 1 แล้ว! กำลังขับต่อไปยังด่านที่ 2: จอดเทียบทางเท้า...', 2000);
        setTimeout(() => {
          if (continuousMode) setupStage('drive2');
        }, 1600);
        return;
      }
      if (continuousMode && currentStage === 'drive2') {
        finished = true;
        showToast('ผ่านด่าน 2 แล้ว! กำลังขับต่อไปยังด่านที่ 3: ถอยหลังเข้าจอดเทียบข้าง...', 2000);
        setTimeout(() => {
          if (continuousMode) setupStage('drive3');
        }, 1600);
        return;
      }
      if (continuousMode && currentStage === 'drive3') {
        title = 'ผ่านครบทั้ง 3 ด่านต่อเนื่อง!';
        msg = 'สุดยอดมาก! คุณสอบผ่านภาคปฏิบัติครบทั้ง 3 ด่านรวดเดียวเหมือนสนามสอบจริง!\n' + msg;
      }
    } else {
      SoundFX.crash();
    }

    finished = true;
    const overlay = document.getElementById('drive-overlay');
    const iconBox = document.getElementById('overlay-icon');
    iconBox.innerHTML = Icons.svg(passed ? 'trophy' : 'alert', 34);
    iconBox.style.color = passed ? '#4ade80' : '#f87171';
    iconBox.style.background = passed ? 'rgba(34, 197, 94, 0.16)' : 'rgba(239, 68, 68, 0.16)';
    document.getElementById('overlay-title').textContent = title;
    document.getElementById('overlay-msg').textContent = msg;
    lastMistake = { passed, title, msg };
    const btnReplay = document.getElementById('btn-replay');
    if (btnReplay) {
      btnReplay.classList.toggle('hidden', replayFrames.length <= 5);
      btnReplay.innerHTML = `${Icons.svg('rotate', 15)} ดู Replay`;
    }
    overlay.classList.remove('hidden');
  }

  function updatePhysics() {
    if (playbackMode !== null) {
      updatePlayback();
      return;
    }
    if (finished || !car) return;

    // Record frames every 2nd tick for mistake replay (keep last 450 frames ~ 15s)
    replayTick++;
    if (replayTick % 2 === 0) {
      replayFrames.push({
        x: car.x,
        y: car.y,
        angle: car.angle,
        steer: car.steer,
        speed: car.speed,
        gearShifts
      });
      if (replayFrames.length > 450) replayFrames.shift();
    }

    // Steering
    const steerRate = 0.045;
    if (keys.left) car.steer = Math.max(-car.maxSteer, car.steer - steerRate);
    else if (keys.right) car.steer = Math.min(car.maxSteer, car.steer + steerRate);
    else car.steer *= 0.86; // auto-center gently

    // Acceleration
    const accel = 0.095;
    if (keys.up) {
      car.speed = Math.min(car.maxFwd, car.speed + accel);
    } else if (keys.down) {
      car.speed = Math.max(car.maxRev, car.speed - accel);
    } else {
      car.speed *= 0.92;
      if (Math.abs(car.speed) < 0.03) car.speed = 0;
    }

    // Track gear changes (D <-> R)
    if (car.speed > 0.25 && lastGear !== 'D') {
      if (lastGear === 'R') {
        gearShifts++;
        SoundFX.gear();
      }
      lastGear = 'D';
    } else if (car.speed < -0.25 && lastGear !== 'R') {
      if (lastGear === 'D') {
        gearShifts++;
        SoundFX.gear();
      }
      lastGear = 'R';
    }

    // Bicycle model kinematics
    if (Math.abs(car.speed) > 0.01) {
      const angularVel = (car.speed / WHEELBASE) * Math.tan(car.steer);
      car.angle += angularVel;
      car.x += Math.cos(car.angle) * car.speed;
      car.y += Math.sin(car.angle) * car.speed;
    }

    // Keep within canvas bounds
    car.x = Math.max(40, Math.min(W - 40, car.x));
    car.y = Math.max(40, Math.min(H - 40, car.y));

    // Check pole collisions
    for (const p of poles) {
      if (pointInCar(p.x, p.y, car, p.r - 2)) {
        endStage(false, 'ชนเสา! ไม่ผ่านด่าน', 'รถของคุณเฉี่ยวชนเสาในสนามสอบ\nลองควบคุมพวงมาลัยช้าๆ แล้วเริ่มใหม่อีกครั้ง');
        return;
      }
    }

    // Check curb collisions
    for (const c of curbs) {
      if (rectHitsCar(c, car)) {
        endStage(false, 'ปีนทางเท้า! ไม่ผ่านด่าน', 'ล้อรถชนหรือปีนขึ้นขอบฟุตบาท\nกรุณาระวังระยะด้านซ้ายแล้วลองใหม่');
        return;
      }
    }

    // Stage 1 automatic checkpoint & finish
    if (currentStage === 'drive1') {
      if (!stageState.reachedEnd && car.x > zones.end.x + 25) {
        stageState.reachedEnd = true;
        SoundFX.beep();
        document.getElementById('drive-objective').textContent = '[สำเร็จ] ถึงจุดกลับตัวแล้ว!\nตอนนี้ให้ถอยหลังตรงกลับเข้าจุดเริ่มต้นสีฟ้า';
      } else if (stageState.reachedEnd && car.x < zones.start.x + zones.start.w - 30) {
        endStage(true, 'ผ่านด่านที่ 1!', 'คุณขับเดินหน้าและถอยหลังผ่านช่องเสาตรงได้โดยไม่ชนเสาเลยแม้แต่ต้นเดียว!');
      }
    }

    // Stage 3 gear limit check
    if (currentStage === 'drive3' && gearShifts > 7) {
      endStage(false, 'เปลี่ยนเกียร์เกิน 7 ครั้ง!', `คุณเปลี่ยนเกียร์ไปแล้ว ${gearShifts} ครั้ง (เกณฑ์สูงสุด 7 ครั้ง)\nลองจัดมุมถอยให้แม่นขึ้นแล้วเริ่มใหม่นะ`);
    }
  }

  function checkStop() {
    if (finished || !car) return;
    car.speed = 0;

    if (currentStage === 'drive1') {
      endStage(false, 'ยังไม่ถึงจุดหมาย', 'ด่านที่ 1 ต้องขับเดินหน้าผ่านซองไปให้สุดฝั่งขวา แล้วถอยหลังกลับเข้าจุดเริ่มต้นฝั่งซ้าย');
      return;
    }

    if (currentStage === 'drive2') {
      const curbBottom = curbs[0].y + curbs[0].h;
      const corners = getCarCorners(car);
      // Left side of car when facing right is corners[0] (FL) and corners[3] (RL)
      const flDistPx = corners[0].y - curbBottom;
      const rlDistPx = corners[3].y - curbBottom;
      const maxDistCm = Math.max(flDistPx, rlDistPx) * CM_PER_PX;
      const frontX = Math.max(corners[0].x, corners[1].x);
      const distToStopCm = (zones.stopLineX - frontX) * CM_PER_PX;

      if (frontX > zones.stopLineX) {
        endStage(false, 'ล้ำเส้นหยุด! ไม่ผ่านด่าน', `กันชนหน้าของคุณล้ำเส้นหยุดไป ${Math.abs(distToStopCm).toFixed(0)} ซม.`);
      } else if (distToStopCm > 100) {
        endStage(false, 'หยุดไกลเส้นหยุดเกินไป', `กันชนหน้าห่างเส้นหยุด ${distToStopCm.toFixed(0)} ซม. (เกณฑ์ต้องไม่เกิน 100 ซม.)`);
      } else if (maxDistCm > 25) {
        endStage(false, 'ห่างทางเท้าเกิน 25 ซม.', `ล้อซ้ายห่างขอบฟุตบาท ${maxDistCm.toFixed(1)} ซม. (เกณฑ์ต้อง ≤ 25 ซม.)`);
      } else {
        endStage(
          true,
          'ผ่านด่านที่ 2!',
          `จอดเทียบทางเท้าได้ยอดเยี่ยม!\n• ห่างขอบฟุตบาท: ${maxDistCm.toFixed(1)} ซม. (เกณฑ์ ≤ 25 ซม.)\n• ห่างเส้นหยุด: ${distToStopCm.toFixed(0)} ซม. (เกณฑ์ ≤ 100 ซม.)`
        );
      }
      return;
    }

    if (currentStage === 'drive3') {
      const bay = zones.bay;
      const corners = getCarCorners(car);
      const allInside = corners.every(
        (pt) => pt.x >= bay.x - 4 && pt.x <= bay.x + bay.w + 4 && pt.y >= bay.y - 4 && pt.y <= bay.y + bay.h + 4
      );
      const angleDeg = Math.abs(((car.angle * 180) / Math.PI) % 180);
      const parallelOk = angleDeg < 12 || Math.abs(angleDeg - 180) < 12;

      if (!allInside) {
        endStage(false, 'รถยังไม่อยู่ในซองจอด!', 'ตัวรถบางส่วนยังล้นออกนอกกรอบสีเหลือง\nลองขยับรถให้เข้ามาอยู่ในซองทั้งหมดก่อนกดตรวจผล');
      } else if (!parallelOk) {
        endStage(false, 'รถยังจอดเอียงเกินไป!', 'กรุณาตั้งลำรถให้ขนานกับขอบทางเท้ามากขึ้น');
      } else {
        endStage(
          true,
          'ผ่านด่านที่ 3!',
          `ถอยหลังเข้าจอดเทียบข้างได้สมบูรณ์แบบ!\n• จำนวนเปลี่ยนเกียร์: ${gearShifts} / 7 ครั้ง\n• ไม่ชนเสาและไม่ปีนทางเท้า`
        );
      }
    }
  }

  function updateTelemetry() {
    if (!car) return;
    const gearShort = car.speed > 0.1 ? 'D' : car.speed < -0.1 ? 'R' : 'N';
    const gearText = car.speed > 0.1 ? 'D (เดินหน้า)' : car.speed < -0.1 ? 'R (ถอยหลัง)' : 'N (หยุด)';
    document.getElementById('drive-gears').textContent = `เกียร์ ${gearShort}`;
    document.getElementById('drive-extra').textContent = `${Math.abs(car.speed * 10).toFixed(0)} กม./ชม.`;
    document.getElementById('drive-status').textContent =
      currentStage === 'drive1' && stageState.reachedEnd ? 'ถอยกลับ' : 'กำลังฝึก';

    document.getElementById('tele-gear').textContent = gearText;
    document.getElementById('tele-steer').textContent = `${Math.round((car.steer * 180) / Math.PI)}°`;
    document.getElementById('tele-shifts').textContent = `${gearShifts} / 7`;

    if (curbs.length > 0) {
      const curbBottom = curbs[0].y + curbs[0].h;
      const corners = getCarCorners(car);
      const distCm = Math.max(0, Math.min(corners[0].y, corners[3].y) - curbBottom) * CM_PER_PX;
      document.getElementById('tele-curb').textContent = `${distCm.toFixed(0)} ซม.`;
    } else {
      document.getElementById('tele-curb').textContent = '-';
    }
  }

  function draw() {
    if (typeof Yaris3D !== 'undefined' && Yaris3D.available) {
      Yaris3D.render(car, cameraMode, mirrors);
      // Clear 2D overlay canvas and draw only toast/mirror borders if needed
      ctx.clearRect(0, 0, W, H);
      if (cameraMode === 'fp') {
        // Draw crisp frame border only around the top-center rearview mirror (side mirrors are outside the main screen!)
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 5;
        ctx.strokeRect((W - 280) / 2, 14, 280, 74);
      }
    } else if (cameraMode === 'fp') {
      drawFirstPerson();
    } else {
      drawTopDown();
    }

    if (toastText) {
      ctx.save();
      ctx.fillStyle = 'rgba(22, 163, 74, 0.92)';
      ctx.strokeStyle = '#86efac';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(W / 2 - 270, H / 2 - 32, 540, 64, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 18px Kanit, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(toastText, W / 2, H / 2 + 6);
      ctx.restore();
    }
  }

  function drawTopDown() {
    // Asphalt background
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, W, H);

    // Subtle road grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 40) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y < H; y += 40) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    // Stage-specific markings
    if (currentStage === 'drive1') {
      // Start zone
      ctx.fillStyle = 'rgba(59, 130, 246, 0.18)';
      ctx.fillRect(zones.start.x, zones.start.y, zones.start.w, zones.start.h);
      ctx.strokeStyle = '#3b82f6';
      ctx.setLineDash([6, 6]);
      ctx.strokeRect(zones.start.x, zones.start.y, zones.start.w, zones.start.h);

      // End zone
      ctx.fillStyle = stageState.reachedEnd ? 'rgba(34, 197, 94, 0.28)' : 'rgba(34, 197, 94, 0.14)';
      ctx.fillRect(zones.end.x, zones.end.y, zones.end.w, zones.end.h);
      ctx.strokeStyle = '#22c55e';
      ctx.strokeRect(zones.end.x, zones.end.y, zones.end.w, zones.end.h);
      ctx.setLineDash([]);

      ctx.fillStyle = '#93c5fd';
      ctx.font = '500 14px Kanit, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('จุดเริ่มต้น / จุดถอยกลับ', zones.start.x + zones.start.w / 2, zones.start.y - 10);
      ctx.fillStyle = '#4ade80';
      ctx.fillText('ขับให้เลยจุดนี้แล้วถอยกลับ', zones.end.x + zones.end.w / 2, zones.end.y - 10);
    }

    if (currentStage === 'drive2') {
      // 25 cm guide strip
      const curbBottom = curbs[0].y + curbs[0].h;
      ctx.fillStyle = 'rgba(34, 197, 94, 0.12)';
      ctx.fillRect(curbs[0].x, curbBottom, curbs[0].w, 10); // 10px = 25cm

      // Stop zone (1m before stop line)
      ctx.fillStyle = 'rgba(34, 197, 94, 0.2)';
      ctx.fillRect(zones.stopZone.x, zones.stopZone.y, zones.stopZone.w, zones.stopZone.h);

      // Stop line
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(zones.stopLineX, curbBottom);
      ctx.lineTo(zones.stopLineX, curbBottom + 110);
      ctx.stroke();

      ctx.fillStyle = '#fca5a5';
      ctx.font = '600 14px Kanit, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('เส้นหยุด (ห้ามล้ำ)', zones.stopLineX, curbBottom + 128);
    }

    if (currentStage === 'drive3') {
      const b = zones.bay;
      ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.setLineDash([]);

      ctx.fillStyle = '#fde047';
      ctx.font = '500 14px Kanit, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ซองจอดเทียบข้าง (ถอยเข้าตรงนี้)', b.x + b.w / 2, b.y + b.h / 2 + 5);
    }

    // Draw curbs
    for (const c of curbs) {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(c.x, c.y, c.w, c.h);
      // Red/white curb stripes along bottom edge
      const stripeW = 24;
      for (let sx = c.x; sx < c.x + c.w; sx += stripeW) {
        ctx.fillStyle = Math.floor((sx - c.x) / stripeW) % 2 === 0 ? '#ef4444' : '#f8fafc';
        ctx.fillRect(sx, c.y + c.h - 6, Math.min(stripeW, c.x + c.w - sx), 6);
      }
      ctx.fillStyle = '#f8fafc';
      ctx.font = '500 13px Kanit, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(c.label || 'ทางเท้า', c.x + c.w / 2, c.y + 19);
    }

    // Draw poles
    for (const p of poles) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.arc(p.x + 2, p.y + 3, p.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw car
    if (car) {
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.rotate(car.angle);

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.roundRect(-CAR_LEN / 2 + 4, -CAR_WID / 2 + 5, CAR_LEN, CAR_WID, 10);
      ctx.fill();

      // Front wheels (turn with steer)
      const wheelOffsets = [
        { x: CAR_LEN / 2 - 20, y: -CAR_WID / 2 - 2, front: true },
        { x: CAR_LEN / 2 - 20, y: CAR_WID / 2 - 4, front: true },
        { x: -CAR_LEN / 2 + 16, y: -CAR_WID / 2 - 2, front: false },
        { x: -CAR_LEN / 2 + 16, y: CAR_WID / 2 - 4, front: false }
      ];
      for (const w of wheelOffsets) {
        ctx.save();
        ctx.translate(w.x, w.y + 3);
        if (w.front) ctx.rotate(car.steer);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-9, -3, 18, 6);
        ctx.restore();
      }

      // Car body
      ctx.fillStyle = '#3b82f6';
      ctx.beginPath();
      ctx.roundRect(-CAR_LEN / 2, -CAR_WID / 2, CAR_LEN, CAR_WID, 10);
      ctx.fill();
      ctx.strokeStyle = '#93c5fd';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Windshield & rear window
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(10, -CAR_WID / 2 + 6, 20, CAR_WID - 12, 4);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(-34, -CAR_WID / 2 + 7, 14, CAR_WID - 14, 4);
      ctx.fill();

      // Headlights
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(CAR_LEN / 2 - 5, -CAR_WID / 2 + 5, 5, 9);
      ctx.fillRect(CAR_LEN / 2 - 5, CAR_WID / 2 - 14, 5, 9);

      // Tail lights (brighter when reversing)
      ctx.fillStyle = car.speed < -0.1 ? '#ffffff' : '#ef4444';
      ctx.fillRect(-CAR_LEN / 2, -CAR_WID / 2 + 5, 4, 9);
      ctx.fillRect(-CAR_LEN / 2, CAR_WID / 2 - 14, 4, 9);

      ctx.restore();
    }
  }

  // ==================== FIRST-PERSON COCKPIT VIEW ====================
  function drawFirstPerson() {
    if (!car) return;

    const horizonY = Math.round(H * 0.40);
    const fov = 460;
    const camHeight = 42;

    // Driver seat offset (Right-Hand Drive — พวงมาลัยขวาแบบประเทศไทย)
    const cos = Math.cos(car.angle);
    const sin = Math.sin(car.angle);
    const seatFwd = 10;
    const seatRight = 10;
    const camX = car.x + seatFwd * cos - seatRight * sin;
    const camY = car.y + seatFwd * sin + seatRight * cos;

    // Helper: project world (wx, wy, wz) into screen coords relative to a camera
    function projectPoint(wx, wy, wz, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip = false, cHeight = camHeight) {
      const dx = wx - cX;
      const dy = wy - cY;
      const cc = Math.cos(-cAng);
      const ss = Math.sin(-cAng);
      const fwd = dx * cc - dy * ss;
      const right = dx * ss + dy * cc;
      if (fwd < 6) return null;
      const sx = vpX + ((mirrorFlip ? -right : right) / fwd) * vpFov;
      const sy = vpY + ((cHeight - wz) / fwd) * vpFov;
      return { x: sx, y: sy, depth: fwd };
    }

    function drawProjectedQuad(pts, fillStyle, strokeStyle, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip = false, cHeight = camHeight) {
      const proj = pts.map((p) => projectPoint(p.x, p.y, p.z || 0, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight));
      if (proj.some((p) => !p)) return;
      ctx.beginPath();
      ctx.moveTo(proj[0].x, proj[0].y);
      for (let i = 1; i < proj.length; i++) ctx.lineTo(proj[i].x, proj[i].y);
      ctx.closePath();
      if (fillStyle) {
        ctx.fillStyle = fillStyle;
        ctx.fill();
      }
      if (strokeStyle) {
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    function drawProjectedLine(x1, y1, x2, y2, color, width, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip = false, cHeight = camHeight) {
      const p1 = projectPoint(x1, y1, 0, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight);
      const p2 = projectPoint(x2, y2, 0, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight);
      if (!p1 || !p2) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    // Reusable daytime backdrop (sky + clouds + distant DLT building/trees + grass)
    function drawBackdrop(rx, ry, rw, rh, hY) {
      const sky = ctx.createLinearGradient(0, ry, 0, hY);
      sky.addColorStop(0, '#0284c7');
      sky.addColorStop(0.65, '#38bdf8');
      sky.addColorStop(1, '#e0f2fe');
      ctx.fillStyle = sky;
      ctx.fillRect(rx, ry, rw, hY - ry);

      // Soft clouds
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.ellipse(rx + rw * 0.22, ry + (hY - ry) * 0.35, rw * 0.08, 12, 0, 0, Math.PI * 2);
      ctx.ellipse(rx + rw * 0.68, ry + (hY - ry) * 0.28, rw * 0.1, 14, 0, 0, Math.PI * 2);
      ctx.fill();

      // Distant treeline & DLT test-ground perimeter wall
      ctx.fillStyle = '#3f6a4c';
      ctx.fillRect(rx, hY - 16, rw, 16);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(rx, hY - 6, rw, 6);

      // Textured grass/ground outside the asphalt
      ctx.fillStyle = grassPattern || '#2d5a3c';
      ctx.fillRect(rx, hY, rw, ry + rh - hY);
      const grassShade = ctx.createLinearGradient(0, hY, 0, ry + rh);
      grassShade.addColorStop(0, 'rgba(15, 40, 22, 0.35)');
      grassShade.addColorStop(1, 'rgba(10, 25, 14, 0.1)');
      ctx.fillStyle = grassShade;
      ctx.fillRect(rx, hY, rw, ry + rh - hY);
    }

    // 2. Render 3D world from any camera (main windshield, rearview, side mirrors)
    function renderWorldFrom(cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip = false, cHeight = camHeight) {
      // Textured Asphalt road surface (segmented so perspective never clips out)
      const roadTop = 95;
      const roadBot = H - 60;
      const segW = 60;
      for (let sx = 0; sx < W; sx += segW) {
        const ex = Math.min(sx + segW, W);
        drawProjectedQuad(
          [
            { x: sx, y: roadTop }, { x: ex, y: roadTop },
            { x: ex, y: roadBot }, { x: sx, y: roadBot }
          ],
          asphaltPattern || '#3b4252', null, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight
        );
        // White road edge lines
        drawProjectedLine(sx, roadTop + 4, ex, roadTop + 4, '#e2e8f0', 2, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight);
        drawProjectedLine(sx, roadBot - 4, ex, roadBot - 4, '#e2e8f0', 2, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight);
        // Dashed yellow center line (gives strong speed & direction depth cues!)
        if (Math.floor(sx / segW) % 2 === 0) {
          drawProjectedLine(sx + 8, H / 2, ex - 8, H / 2, '#facc15', 3, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight);
        }
      }

      // Stage zones
      if (currentStage === 'drive1') {
        // White alley guide lines on asphalt
        const laneTop = H / 2 - 44;
        const laneBot = H / 2 + 44;
        for (let sx = 240; sx < 700; sx += 45) {
          drawProjectedLine(sx, laneTop, sx + 45, laneTop, '#ffffff', 3, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight);
          drawProjectedLine(sx, laneBot, sx + 45, laneBot, '#ffffff', 3, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight);
        }
        const zs = zones.start;
        drawProjectedQuad(
          [
            { x: zs.x, y: zs.y }, { x: zs.x + zs.w, y: zs.y },
            { x: zs.x + zs.w, y: zs.y + zs.h }, { x: zs.x, y: zs.y + zs.h }
          ],
          'rgba(59,130,246,0.32)', '#60a5fa', cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight
        );
        const ze = zones.end;
        drawProjectedQuad(
          [
            { x: ze.x, y: ze.y }, { x: ze.x + ze.w, y: ze.y },
            { x: ze.x + ze.w, y: ze.y + ze.h }, { x: ze.x, y: ze.y + ze.h }
          ],
          'rgba(34,197,94,0.35)', '#4ade80', cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight
        );
      }

      if (currentStage === 'drive2') {
        const cb = curbs[0].y + curbs[0].h;
        // 25 cm painted green guide strip along curb
        for (let sx = curbs[0].x; sx < curbs[0].x + curbs[0].w; sx += 50) {
          const ex = Math.min(sx + 50, curbs[0].x + curbs[0].w);
          drawProjectedQuad(
            [
              { x: sx, y: cb }, { x: ex, y: cb },
              { x: ex, y: cb + 10 }, { x: sx, y: cb + 10 }
            ],
            'rgba(74,222,128,0.35)', null, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight
          );
        }
        const z = zones.stopZone;
        drawProjectedQuad(
          [
            { x: z.x, y: z.y }, { x: z.x + z.w, y: z.y },
            { x: z.x + z.w, y: z.y + z.h }, { x: z.x, y: z.y + z.h }
          ],
          'rgba(34,197,94,0.42)', '#4ade80', cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight
        );
        drawProjectedLine(zones.stopLineX, cb, zones.stopLineX, cb + 120, '#ef4444', 5, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight);
      }

      if (currentStage === 'drive3') {
        const b = zones.bay;
        drawProjectedQuad(
          [
            { x: b.x, y: b.y }, { x: b.x + b.w, y: b.y },
            { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }
          ],
          'rgba(250,204,21,0.35)', '#fde047', cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight
        );
      }

      // Curbs (concrete top + bold red/white striped side face)
      for (const c of curbs) {
        const cSeg = 36;
        for (let sx = c.x; sx < c.x + c.w; sx += cSeg) {
          const ex = Math.min(sx + cSeg, c.x + c.w);
          const isRed = Math.floor((sx - c.x) / cSeg) % 2 === 0;
          drawProjectedQuad(
            [
              { x: sx, y: c.y, z: 9 }, { x: ex, y: c.y, z: 9 },
              { x: ex, y: c.y + c.h, z: 9 }, { x: sx, y: c.y + c.h, z: 9 }
            ],
            '#cbd5e1', '#94a3b8', cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight
          );
          drawProjectedQuad(
            [
              { x: sx, y: c.y + c.h, z: 9 }, { x: ex, y: c.y + c.h, z: 9 },
              { x: ex, y: c.y + c.h, z: 0 }, { x: sx, y: c.y + c.h, z: 0 }
            ],
            isRed ? '#dc2626' : '#f8fafc', null, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight
          );
        }
      }

      // 3D Poles with rubber base & ground shadow (sorted far -> near)
      const visiblePoles = [];
      for (const p of poles) {
        const base = projectPoint(p.x, p.y, 0, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight);
        const top = projectPoint(p.x, p.y, 56, cX, cY, cAng, vpX, vpY, vpFov, mirrorFlip, cHeight);
        if (base && top) visiblePoles.push({ base, top, depth: base.depth });
      }
      visiblePoles.sort((a, b) => b.depth - a.depth);
      for (const vp of visiblePoles) {
        const w = Math.max(4, (9 / vp.depth) * vpFov);
        const h = vp.base.y - vp.top.y;
        const leftX = vp.base.x - w / 2;
        // Ground shadow & heavy black rubber base
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(vp.base.x + w * 0.25, vp.base.y + 1, w * 1.25, Math.max(2, w * 0.38), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#111827';
        ctx.fillRect(vp.base.x - w * 0.75, vp.base.y - Math.max(3, h * 0.06), w * 1.5, Math.max(3, h * 0.06));
        // Cylindrical 3D shaded orange pole body
        const pGrad = ctx.createLinearGradient(leftX, 0, leftX + w, 0);
        pGrad.addColorStop(0, '#c2410c');
        pGrad.addColorStop(0.32, '#fb923c');
        pGrad.addColorStop(0.65, '#f97316');
        pGrad.addColorStop(1, '#9a3412');
        ctx.fillStyle = pGrad;
        ctx.fillRect(leftX, vp.top.y, w, h);
        // Two cylindrical white reflective bands
        const wGrad = ctx.createLinearGradient(leftX, 0, leftX + w, 0);
        wGrad.addColorStop(0, '#cbd5e1');
        wGrad.addColorStop(0.35, '#ffffff');
        wGrad.addColorStop(1, '#94a3b8');
        ctx.fillStyle = wGrad;
        ctx.fillRect(leftX, vp.top.y + h * 0.14, w, h * 0.14);
        ctx.fillRect(leftX, vp.top.y + h * 0.42, w, h * 0.14);
      }
    }

    // 1. Main Windshield View
    drawBackdrop(0, 0, W, H, horizonY);
    renderWorldFrom(camX, camY, car.angle, W / 2, horizonY, fov, false, camHeight);

    // 3. Car Hood (ฝากระโปรงหน้า) + Windshield Wipers + Center Alignment Dot
    const hoodGrad = ctx.createLinearGradient(0, H - 118, 0, H);
    hoodGrad.addColorStop(0, '#60a5fa');
    hoodGrad.addColorStop(0.25, '#2563eb');
    hoodGrad.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = hoodGrad;
    ctx.beginPath();
    ctx.moveTo(W * 0.11, H);
    ctx.lineTo(W * 0.25, H - 114);
    ctx.lineTo(W * 0.75, H - 114);
    ctx.lineTo(W * 0.89, H);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Windshield wipers (ก้านที่ปัดน้ำฝน — ใช้เล็งขอบฟุตบาทได้เหมือนรถจริง!)
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(W * 0.26, H - 86); ctx.lineTo(W * 0.48, H - 96);
    ctx.moveTo(W * 0.52, H - 86); ctx.lineTo(W * 0.74, H - 94);
    ctx.stroke();

    // Center hood alignment marker (helps in Stage 2!)
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(W * 0.45, H - 108, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // 4. Roof Headliner & Slanted A-Pillars (เสา A ซ้าย-ขวา เหมือนนั่งในรถจริง)
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, W, 14);
    // Left A-pillar
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(44, 0); ctx.lineTo(18, H - 84); ctx.lineTo(0, H - 84);
    ctx.closePath(); ctx.fill();
    // Right A-pillar
    ctx.beginPath();
    ctx.moveTo(W, 0); ctx.lineTo(W - 44, 0); ctx.lineTo(W - 18, H - 84); ctx.lineTo(W, H - 84);
    ctx.closePath(); ctx.fill();

    // 5. Textured Leather Dashboard + Live Speedometer/Gear Cluster + Right-Hand Drive Steering Wheel
    ctx.fillStyle = leatherPattern || '#1e293b';
    ctx.beginPath();
    ctx.moveTo(0, H - 82);
    ctx.quadraticCurveTo(W * 0.68, H - 102, W, H - 82);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Instrument Cluster (เรือนไมล์หลังพวงมาลัยฝั่งขวา)
    const swX = W * 0.68;
    const swY = H - 24;
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.roundRect(swX - 66, H - 82, 132, 44, 12);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const kmh = Math.abs(car.speed * 10).toFixed(0);
    const gearChar = car.speed > 0.1 ? 'D' : car.speed < -0.1 ? 'R' : 'N';
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 18px Kanit, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${kmh} km/h`, swX - 18, H - 54);
    ctx.fillStyle = gearChar === 'R' ? '#ef4444' : gearChar === 'D' ? '#22c55e' : '#facc15';
    ctx.font = '700 20px Kanit, sans-serif';
    ctx.fillText(gearChar, swX + 42, H - 54);

    // Steering Wheel (พวงมาลัยขวา 3 ก้าน)
    const swR = 74;
    ctx.save();
    ctx.translate(swX, swY);
    ctx.rotate(car.steer * 3.2);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 15;
    ctx.beginPath(); ctx.arc(0, 0, swR, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, swR, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(-swR + 6, 0); ctx.lineTo(swR - 6, 0);
    ctx.moveTo(0, 0); ctx.lineTo(0, swR - 6);
    ctx.stroke();
    // Center horn pad
    ctx.fillStyle = '#1e293b';
    ctx.beginPath(); ctx.arc(0, 0, 22, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.5; ctx.stroke();
    // Top red center marker
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-4, -swR - 7, 8, 14);
    ctx.restore();

    // 6. Slanted Rearview Mirror (กระจกมองหลังทรงสี่เหลี่ยมคางหมูเฉียงๆ พร้อมก้านยึดจากหลังคา)
    const mirW = 290;
    const mirH = 78;
    const mirX = W / 2 - mirW / 2;
    const mirY = 20;
    const mirHorizon = mirY + Math.round(mirH * 0.34);
    const rearCamX = car.x - 28 * cos;
    const rearCamY = car.y - 28 * sin;

    // Top mount stalk
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(W / 2 - 7, 0, 14, mirY + 4);

    function traceRearviewPath() {
      ctx.beginPath();
      ctx.moveTo(mirX + 14, mirY);
      ctx.lineTo(mirX + mirW - 14, mirY);
      ctx.quadraticCurveTo(mirX + mirW, mirY, mirX + mirW - 4, mirY + 14);
      ctx.lineTo(mirX + mirW - 14, mirY + mirH - 6);
      ctx.quadraticCurveTo(mirX + mirW - 18, mirY + mirH, mirX + mirW - 30, mirY + mirH);
      ctx.lineTo(mirX + 30, mirY + mirH);
      ctx.quadraticCurveTo(mirX + 18, mirY + mirH, mirX + 14, mirY + mirH - 6);
      ctx.lineTo(mirX + 4, mirY + 14);
      ctx.quadraticCurveTo(mirX, mirY, mirX + 14, mirY);
      ctx.closePath();
    }

    ctx.save();
    traceRearviewPath();
    ctx.clip();
    drawBackdrop(mirX, mirY, mirW, mirH, mirHorizon);
    renderWorldFrom(rearCamX, rearCamY, car.angle + Math.PI, mirX + mirW / 2, mirHorizon, 210, true, 48);
    // Subtle reverse guide lines
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(mirX + 75, mirY + mirH); ctx.lineTo(mirX + 112, mirY + mirH - 34);
    ctx.moveTo(mirX + mirW - 75, mirY + mirH); ctx.lineTo(mirX + mirW - 112, mirY + mirH - 34);
    ctx.stroke();
    ctx.restore();
    // Housing bezel
    traceRearviewPath();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 7. Slanted Adjustable Side Wing Mirrors (กระจกมองข้างเฉียงๆ มองตรงไปด้านหลังขนานตัวรถ + เห็นข้างรถและมือจับประตู!)
    function drawSideMirror(sideSign) {
      const isLeft = sideSign < 0;
      const cfg = isLeft ? mirrors.left : mirrors.right;
      const mFwd = 18;
      const mSide = sideSign * (CAR_WID / 2 + 10);
      const mCamX = car.x + mFwd * cos - mSide * sin;
      const mCamY = car.y + mFwd * sin + mSide * cos;
      // Correct direction: look straight back along this flank (tiny outward angle -sideSign*0.03)
      // Left mirror (sideSign=-1): +0.03 looks slightly outward to the left; Right mirror (sideSign=+1): -0.03 looks slightly outward to the right
      const mAngle = car.angle + Math.PI - sideSign * (0.03 + cfg.yaw);

      const w = 184;
      const h = 106;
      const x = isLeft ? 18 : W - w - 18;
      const y = H - 226;
      const mHorizon = y + Math.round(h * 0.30) - cfg.pitch;

      // Mirror stalk connecting to A-pillar / door
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      if (isLeft) {
        ctx.moveTo(0, y + h - 8);
        ctx.lineTo(x + 28, y + h - 18);
        ctx.lineTo(x + 28, y + h + 4);
        ctx.lineTo(0, y + h + 16);
      } else {
        ctx.moveTo(W, y + h - 8);
        ctx.lineTo(x + w - 28, y + h - 18);
        ctx.lineTo(x + w - 28, y + h + 4);
        ctx.lineTo(W, y + h + 16);
      }
      ctx.closePath();
      ctx.fill();

      // Aerodynamic slanted car wing-mirror shape (เฉียงตามทรงกระจกรถจริง)
      function traceWingMirror() {
        ctx.beginPath();
        if (isLeft) {
          ctx.moveTo(x + 28, y + 12);
          ctx.lineTo(x + w - 12, y);
          ctx.quadraticCurveTo(x + w, y, x + w, y + 14);
          ctx.lineTo(x + w - 8, y + h - 10);
          ctx.quadraticCurveTo(x + w - 10, y + h, x + w - 24, y + h);
          ctx.lineTo(x + 18, y + h - 10);
          ctx.quadraticCurveTo(x, y + h - 14, x + 4, y + h - 32);
          ctx.lineTo(x + 14, y + 26);
          ctx.quadraticCurveTo(x + 18, y + 14, x + 28, y + 12);
        } else {
          ctx.moveTo(x + 12, y);
          ctx.lineTo(x + w - 28, y + 12);
          ctx.quadraticCurveTo(x + w - 18, y + 14, x + w - 14, y + 26);
          ctx.lineTo(x + w - 4, y + h - 32);
          ctx.quadraticCurveTo(x + w, y + h - 14, x + w - 18, y + h - 10);
          ctx.lineTo(x + 24, y + h);
          ctx.quadraticCurveTo(x + 10, y + h, x + 8, y + h - 10);
          ctx.lineTo(x, y + 14);
          ctx.quadraticCurveTo(x, y, x + 12, y);
        }
        ctx.closePath();
      }

      ctx.save();
      traceWingMirror();
      ctx.clip();
      drawBackdrop(x, y, w, h, mHorizon);
      renderWorldFrom(mCamX, mCamY, mAngle, x + w / 2, mHorizon, 160, true, 46 + cfg.pitch * 0.45);

      // True 3D-projected car side body & rear door handle (moves realistically when adjusting mirror!)
      function carLocalToWorld(lx, ly, lz) {
        return {
          x: car.x + lx * cos - ly * sin,
          y: car.y + lx * sin + ly * cos,
          z: lz
        };
      }
      const flankY = sideSign * (CAR_WID / 2);
      const mCamH = 46 + cfg.pitch * 0.45;
      // Car side panel (from behind mirror to rear bumper)
      drawProjectedQuad(
        [
          carLocalToWorld(-4, flankY, 34),
          carLocalToWorld(-CAR_LEN / 2, flankY, 32),
          carLocalToWorld(-CAR_LEN / 2, flankY, 8),
          carLocalToWorld(-4, flankY, 8)
        ],
        '#2563eb', '#1e3a8a', mCamX, mCamY, mAngle, x + w / 2, mHorizon, 160, true, mCamH
      );
      // Rear window dark strip above side panel
      drawProjectedQuad(
        [
          carLocalToWorld(-8, flankY * 0.92, 46),
          carLocalToWorld(-CAR_LEN / 2 + 12, flankY * 0.92, 44),
          carLocalToWorld(-CAR_LEN / 2 + 6, flankY, 33),
          carLocalToWorld(-4, flankY, 34)
        ],
        '#0f172a', '#334155', mCamX, mCamY, mAngle, x + w / 2, mHorizon, 160, true, mCamH
      );
      // Rear door handle in 3D
      drawProjectedQuad(
        [
          carLocalToWorld(-22, flankY + sideSign * 0.8, 28),
          carLocalToWorld(-32, flankY + sideSign * 0.8, 28),
          carLocalToWorld(-32, flankY + sideSign * 0.8, 25),
          carLocalToWorld(-22, flankY + sideSign * 0.8, 25)
        ],
        '#0f172a', null, mCamX, mCamY, mAngle, x + w / 2, mHorizon, 160, true, mCamH
      );

      // Subtle diagonal glass glare
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.beginPath();
      ctx.moveTo(x + 20, y); ctx.lineTo(x + 65, y); ctx.lineTo(x + 25, y + h); ctx.lineTo(x, y + h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Thick realistic black mirror housing + active highlight if selected
      traceWingMirror();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 8;
      ctx.stroke();
      const isSelected = (isLeft && mirrors.active === 'left') || (!isLeft && mirrors.active === 'right');
      ctx.strokeStyle = isSelected ? '#38bdf8' : '#64748b';
      ctx.lineWidth = isSelected ? 2.2 : 1.5;
      ctx.stroke();
    }

    drawSideMirror(-1);
    drawSideMirror(1);

    // 8. Mini-map Radar (Top-Right corner)
    const mmW = 180;
    const mmH = 108;
    const mmX = W - mmW - 14;
    const mmY = 14;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(mmX, mmY, mmW, mmH, 10);
    ctx.fill();
    ctx.stroke();
    ctx.clip();
    ctx.translate(mmX, mmY);
    ctx.scale(mmW / W, mmH / H);
    drawTopDown();
    ctx.restore();
  }

  function toggleCamera() {
    const order = ['chase', 'fp', 'top'];
    cameraMode = order[(order.indexOf(cameraMode) + 1) % order.length];
    const btn = document.getElementById('btn-camera');
    if (btn) {
      btn.innerHTML =
        cameraMode === 'chase' ? `${Icons.svg('car', 16)} ท้ายรถ (C)` :
        cameraMode === 'fp' ? `${Icons.svg('eye', 16)} คนขับ (C)` :
        `${Icons.svg('camera', 16)} มุมสูง (C)`;
    }
    SoundFX.click();
  }

  function openGuide() {
    if (!currentStage || !STAGE_GUIDES[currentStage]) return;
    SoundFX.click();
    const g = STAGE_GUIDES[currentStage];
    document.getElementById('guide-modal-title').innerHTML = `${Icons.svg('book', 18)} ${g.title}`;
    const body = document.getElementById('guide-modal-body');
    body.innerHTML =
      g.methods
        .map(
          (m) => `
        <div class="guide-method">
          <h4>${m.name}</h4>
          <ol>${m.steps.map((s) => `<li>${s}</li>`).join('')}</ol>
        </div>`
        )
        .join('') + `<div class="guide-tip">${Icons.svg('info', 16)} ${g.tip}</div>`;
    document.getElementById('guide-modal').classList.remove('hidden');
  }

  function closeGuide() {
    document.getElementById('guide-modal').classList.add('hidden');
  }

  function selectMirror(side) {
    mirrors.active = side;
    document.getElementById('btn-mir-left').classList.toggle('active-mirror', side === 'left');
    document.getElementById('btn-mir-right').classList.toggle('active-mirror', side === 'right');
    const pLeft = document.getElementById('panel-mirror-left');
    const pRight = document.getElementById('panel-mirror-right');
    if (pLeft) pLeft.classList.toggle('active-mirror-panel', side === 'left');
    if (pRight) pRight.classList.toggle('active-mirror-panel', side === 'right');
    SoundFX.click();
  }

  function adjustMirror(dyaw, dpitch) {
    const m = mirrors[mirrors.active];
    m.yaw = Math.max(-0.26, Math.min(0.26, m.yaw + dyaw * 0.04));
    m.pitch = Math.max(-24, Math.min(34, m.pitch + dpitch * 5));
    SoundFX.click();
  }

  function presetMirrorCurb() {
    mirrors.active = 'left';
    mirrors.left.yaw = -0.06;
    mirrors.left.pitch = 16;
    selectMirror('left');
  }

  function resetMirrors() {
    mirrors.left = { yaw: 0, pitch: 0 };
    mirrors.right = { yaw: 0, pitch: 0 };
    SoundFX.click();
  }

  function startDemo() {
    if (!currentStage) return;
    const stageToDemo = currentStage;
    setupStage(stageToDemo);
    playbackMode = 'demo';
    playbackDone = false;
    demoStep = 0;
    demoWait = 0;
    document.getElementById('playback-bar').classList.remove('hidden');
    document.getElementById('playback-caption').textContent = 'กำลังเริ่มตัวอย่างการขับที่ถูกต้อง...';
    SoundFX.click();
  }

  function driveKinematic(targetSpeed, targetSteer) {
    const ds = Math.max(-0.06, Math.min(0.06, targetSteer - car.steer));
    car.steer = Math.max(-car.maxSteer, Math.min(car.maxSteer, car.steer + ds));
    const dv = Math.max(-0.10, Math.min(0.10, targetSpeed - car.speed));
    car.speed = Math.max(car.maxRev, Math.min(car.maxFwd, car.speed + dv));

    if (car.speed > 0.25 && lastGear !== 'D') {
      if (lastGear === 'R') {
        gearShifts++;
        SoundFX.gear();
      }
      lastGear = 'D';
    } else if (car.speed < -0.25 && lastGear !== 'R') {
      if (lastGear === 'D') {
        gearShifts++;
        SoundFX.gear();
      }
      lastGear = 'R';
    }

    if (Math.abs(car.speed) > 0.01) {
      const angularVel = (car.speed / WHEELBASE) * Math.tan(car.steer);
      car.angle += angularVel;
      car.x += Math.cos(car.angle) * car.speed;
      car.y += Math.sin(car.angle) * car.speed;
    }
  }

  function runDemoAI() {
    const cap = document.getElementById('playback-caption');

    if (currentStage === 'drive1') {
      if (demoStep === 0) {
        const da = Math.max(-0.35, Math.min(0.35, (270 - car.y) * 0.016));
        const st = Math.max(-car.maxSteer, Math.min(car.maxSteer, wrapAngle(da - car.angle) * 2.6));
        driveKinematic(car.x > 710 ? 1.2 : 2.2, st);
        cap.textContent = car.x < 220
          ? 'ตัวอย่างด่าน 1 (1/4): หน้ารถเริ่มเอียง ให้หักขวาตั้งลำให้ตรงช่องเสาก่อนเข้าซอง'
          : 'ตัวอย่างด่าน 1 (2/4): เลี้ยงพวงมาลัยตรงขับเดินหน้าผ่านซองเสา ห้ามชนเสา';
        if (car.x >= 755) { demoStep = 1; demoWait = 0; }
      } else if (demoStep === 1) {
        driveKinematic(0, 0);
        demoWait++;
        cap.textContent = 'ตัวอย่างด่าน 1 (3/4): เลยเสาต้นสุดท้ายแล้ว หยุดรถสนิทแล้วเข้าเกียร์ถอยหลัง (R)';
        if (Math.abs(car.speed) < 0.04 && demoWait > 20) demoStep = 2;
      } else if (demoStep === 2) {
        const da = Math.max(-0.25, Math.min(0.25, -(270 - car.y) * 0.018));
        const st = Math.max(-car.maxSteer, Math.min(car.maxSteer, -wrapAngle(da - car.angle) * 2.8));
        driveKinematic(car.x < 210 ? -1.1 : -1.9, st);
        cap.textContent = 'ตัวอย่างด่าน 1 (4/4): มองกระจกข้างซ้าย-ขวา ประคองรถถอยหลังตรงกลับเข้าจุดเริ่มต้น';
        if (car.x <= 165) demoStep = 3;
      } else if (demoStep === 3) {
        driveKinematic(0, 0);
        if (Math.abs(car.speed) < 0.04) {
          playbackDone = true;
          cap.textContent = 'จบตัวอย่างด่านที่ 1 (ไม่ชนเสาเลย) — กด "หยุด / กลับไปขับเอง" เพื่อลองขับ';
        }
      }
      return;
    }

    if (currentStage === 'drive2') {
      if (demoStep === 0) {
        const da = Math.max(-0.32, Math.min(0.32, (186 - car.y) * 0.012));
        const st = Math.max(-car.maxSteer, Math.min(car.maxSteer, wrapAngle(da - car.angle) * 2.4));
        driveKinematic(car.x > 580 ? 1.1 : 2.1, st);
        cap.textContent = car.x < 340
          ? 'ตัวอย่างด่าน 2 (1/3): ค่อยๆ เฉียงซ้ายเข้าหาขอบทางเท้าด้านซ้าย'
          : 'ตัวอย่างด่าน 2 (2/3): คืนพวงมาลัยตั้งลำให้ล้อซ้ายขนานขอบฟุตบาท (ระยะ ≤ 25 ซม.)';
        if (car.x >= 650) demoStep = 1;
      } else if (demoStep === 1) {
        driveKinematic(0, 0);
        if (Math.abs(car.speed) < 0.04) {
          playbackDone = true;
          const cb = curbs[0].y + curbs[0].h;
          const corners = getCarCorners(car);
          const distCurb = (Math.max(corners[0].y - cb, corners[3].y - cb) * CM_PER_PX).toFixed(1);
          const distStop = ((zones.stopLineX - Math.max(corners[0].x, corners[1].x)) * CM_PER_PX).toFixed(0);
          cap.textContent = `ตัวอย่างด่าน 2 (3/3): หยุดรถพอดี! (ห่างขอบ ${distCurb} ซม., ห่างเส้นหยุด ${distStop} ซม.) — กด "หยุด / กลับไปขับเอง"`;
        }
      }
      return;
    }

    if (currentStage === 'drive3') {
      if (demoStep === 0) {
        const da = Math.max(-0.25, Math.min(0.25, (300 - car.y) * 0.015));
        const st = Math.max(-car.maxSteer, Math.min(car.maxSteer, wrapAngle(da - car.angle) * 2.5));
        driveKinematic(car.x > 545 ? 1.2 : 2.3, st);
        cap.textContent = 'ตัวอย่างด่าน 3 (1/4): ขับเลยซองจอดด้านซ้ายไปตั้งลำขนานช่อง';
        if (car.x >= 595) { demoStep = 1; demoWait = 0; }
      } else if (demoStep === 1) {
        driveKinematic(0, -car.maxSteer);
        demoWait++;
        cap.textContent = 'ตัวอย่างด่าน 3 (2/4): หยุดรถ เข้าเกียร์ถอยหลัง (R) แล้วหักพวงมาลัยซ้ายสุด';
        if (Math.abs(car.speed) < 0.05 && demoWait > 15) demoStep = 2;
      } else if (demoStep === 2) {
        driveKinematic(-1.6, -car.maxSteer);
        cap.textContent = 'ตัวอย่างด่าน 3 (2/4): ชับที่ 1 — ถอยช้าๆ ให้ท้ายรถเฉียงเข้าซอง (~43 องศา)';
        if (car.angle >= 0.75) demoStep = 3;
      } else if (demoStep === 3) {
        driveKinematic(-1.5, 0);
        cap.textContent = 'ตัวอย่างด่าน 3 (3/4): คืนพวงมาลัยตรง แล้วถอยตรงเข้าไปจนหน้ารถพ้นเสาหน้า';
        if (car.y <= 220) demoStep = 4;
      } else if (demoStep === 4) {
        driveKinematic(-1.45, car.maxSteer);
        cap.textContent = 'ตัวอย่างด่าน 3 (4/4): ชับที่ 2 — หักขวาสุดดึงหน้ารถเข้าขนานขอบฟุตบาท';
        if (car.angle <= 0.02) demoStep = 5;
      } else if (demoStep === 5) {
        driveKinematic(0, 0);
        if (Math.abs(car.speed) < 0.04) {
          playbackDone = true;
          cap.textContent = `เข้าซองทีเดียวจบ! (เปลี่ยนเกียร์ ${gearShifts} / 7 ครั้ง, ไม่ชนเสาเลย) — กด "หยุด / กลับไปขับเอง"`;
        }
      }
    }
  }

  function startReplay() {
    if (replayFrames.length === 0) return;
    document.getElementById('drive-overlay').classList.add('hidden');
    playbackMode = 'replay';
    playbackDone = false;
    replayPlayIndex = Math.max(0, replayFrames.length - 180);
    document.getElementById('playback-bar').classList.remove('hidden');
    const label = lastMistake && !lastMistake.passed ? `Replay จุดที่พลาด: ${lastMistake.title}` : 'Replay การขับล่าสุด';
    document.getElementById('playback-caption').textContent = label;
    SoundFX.click();
  }

  function stopPlayback() {
    if (!currentStage) return;
    SoundFX.click();
    setupStage(currentStage);
  }

  function updatePlayback() {
    if (playbackDone || !car) return;

    if (playbackMode === 'demo') {
      runDemoAI();
      return;
    }

    if (playbackMode === 'replay') {
      replayPlayIndex += 0.75; // slow-motion replay
      const fi = Math.min(replayFrames.length - 1, Math.floor(replayPlayIndex));
      const f = replayFrames[fi];
      car.x = f.x;
      car.y = f.y;
      car.angle = f.angle;
      car.steer = f.steer;
      car.speed = f.speed;
      gearShifts = f.gearShifts;
      if (fi >= replayFrames.length - 1) {
        playbackDone = true;
        const msg = lastMistake ? `${lastMistake.title} — ${lastMistake.msg.replace(/\n/g, ' ')}` : 'จบ Replay';
        document.getElementById('playback-caption').textContent = msg;
      }
    }
  }

  function loop() {
    updatePhysics();
    updateTelemetry();
    draw();
    animId = requestAnimationFrame(loop);
  }

  function onKeyDown(e) {
    if (!currentStage) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
      e.preventDefault();
    }
    if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') keys.up = true;
    if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') keys.down = true;
    if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') keys.left = true;
    if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') keys.right = true;
    if (e.key === ' ') {
      if (playbackMode === null) checkStop();
    }
    if (e.key === 'r' || e.key === 'R') setupStage(currentStage);
    if (e.key === 'c' || e.key === 'C') toggleCamera();
  }

  function onKeyUp(e) {
    if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') keys.up = false;
    if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') keys.down = false;
    if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') keys.left = false;
    if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') keys.right = false;
  }

  // Bind touch/mouse buttons once
  document.querySelectorAll('.ctrl-btn').forEach((btn) => {
    const k = btn.dataset.key;
    btn.addEventListener('pointerdown', () => { keys[k] = true; });
    btn.addEventListener('pointerup', () => { keys[k] = false; });
    btn.addEventListener('pointerleave', () => { keys[k] = false; });
  });

  return {
    start(stage) {
      this.stop();
      continuousMode = stage === 'drive_all';
      setupStage(continuousMode ? 'drive1' : stage);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      loop();
    },
    restart() {
      if (continuousMode) setupStage('drive1');
      else if (currentStage) setupStage(currentStage);
    },
    toggleCamera,
    openGuide,
    closeGuide,
    selectMirror,
    adjustMirror,
    presetMirrorCurb,
    resetMirrors,
    startDemo,
    startReplay,
    stopPlayback,
    checkStop,
    stop() {
      if (animId) {
        cancelAnimationFrame(animId);
        animId = null;
      }
      if (toastTimer) {
        clearTimeout(toastTimer);
        toastTimer = null;
      }
      toastText = '';
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      keys.up = keys.down = keys.left = keys.right = false;
      currentStage = null;
      continuousMode = false;
    }
  };
})();
