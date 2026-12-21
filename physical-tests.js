// 4 Thai DLT Physical Fitness Tests:
// 1. color: ทดสอบตาบอดสี (Traffic Light Colors)
// 2. depth: ทดสอบสายตาทางลึก (Moving Pole Alignment - ขยับเสา)
// 3. peripheral: ทดสอบสายตาทางกว้าง (Peripheral Vision - หางตา)
// 4. brake: ทดสอบปฏิกิริยาตอบสนอง (Brake Reaction <= 0.75s - เหยียบเบรค)

const PhysicalTests = (() => {
  let currentType = null;
  let round = 1;
  let totalRounds = 5;
  let passCount = 0;
  let requiredPass = 4;
  let locked = false;
  let timers = [];
  let intervals = [];
  let colorSeq = [];
  let sideSeq = [];
  let keyHandler = null;
  let keyUpHandler = null;
  let animFrame = null;

  const COLORS = [
    { id: 'red', label: 'สีแดง' },
    { id: 'yellow', label: 'สีเหลือง' },
    { id: 'green', label: 'สีเขียว' }
  ];

  function buildColorSequence(count) {
    // Ensure all 3 colors appear and no two consecutive rounds share the same color
    const seq = [...COLORS];
    while (seq.length < count) {
      seq.push(COLORS[Math.floor(Math.random() * COLORS.length)]);
    }
    for (let attempt = 0; attempt < 40; attempt++) {
      const copy = [...seq].sort(() => Math.random() - 0.5);
      let ok = true;
      for (let i = 1; i < copy.length; i++) {
        if (copy[i].id === copy[i - 1].id) {
          ok = false;
          break;
        }
      }
      if (ok) return copy;
    }
    // Deterministic fallback with zero consecutive duplicates
    const out = [COLORS[Math.floor(Math.random() * COLORS.length)]];
    while (out.length < count) {
      const prev = out[out.length - 1];
      const choices = COLORS.filter((c) => c.id !== prev.id);
      out.push(choices[Math.floor(Math.random() * choices.length)]);
    }
    return out;
  }

  function buildSideSequence(count) {
    const sides = [];
    for (let i = 0; i < count; i++) sides.push(i % 2 === 0 ? 'left' : 'right');
    return sides.sort(() => Math.random() - 0.5);
  }

  function removeEdgeFlashes() {
    document.querySelectorAll('.edge-flash').forEach((el) => el.remove());
  }

  function clearTimers() {
    timers.forEach((t) => clearTimeout(t));
    timers = [];
    intervals.forEach((iv) => clearInterval(iv));
    intervals = [];
    removeEdgeFlashes();
    if (animFrame) {
      cancelAnimationFrame(animFrame);
      animFrame = null;
    }
    if (keyHandler) {
      window.removeEventListener('keydown', keyHandler);
      keyHandler = null;
    }
    if (keyUpHandler) {
      window.removeEventListener('keyup', keyUpHandler);
      keyUpHandler = null;
    }
  }

  function setFeedback(text, state = '') {
    const el = document.getElementById('phys-feedback');
    el.textContent = text;
    el.className = 'feedback-bar' + (state ? ' ' + state : '');
  }

  function updateHUD() {
    document.getElementById('phys-round').textContent = `รอบ ${Math.min(round, totalRounds)}/${totalRounds}`;
    document.getElementById('phys-score').textContent = `ผ่าน ${passCount}/${requiredPass}`;
  }

  function finishTest() {
    clearTimers();
    const passed = passCount >= requiredPass;
    const arena = document.getElementById('physical-arena');
    if (passed) {
      SoundFX.success();
      App.markPassed(currentType);
    } else {
      SoundFX.fail();
    }

    arena.innerHTML = `
      <div style="text-align:center; max-width:440px;">
        <div class="overlay-icon" style="color:${passed ? '#4ade80' : '#f87171'}; background:${passed ? 'rgba(34,197,94,0.16)' : 'rgba(239,68,68,0.16)'};">
          ${Icons.svg(passed ? 'trophy' : 'alert', 34)}
        </div>
        <h3 style="font-size:1.5rem; margin-bottom:8px;">${passed ? 'ผ่านการทดสอบ!' : 'ยังไม่ผ่านเกณฑ์'}</h3>
        <p style="color:#cbd5e1; margin-bottom:20px;">
          คุณทำได้ <strong>${passCount} / ${totalRounds}</strong> รอบ (เกณฑ์ผ่านคือ ${requiredPass} รอบ)
        </p>
        <div style="display:flex; gap:12px; justify-content:center; flex-wrap:wrap;">
          <button class="btn-outline" onclick="PhysicalTests.restart()">${Icons.svg('refresh', 15)} ฝึกอีกครั้ง</button>
          <button class="btn-primary" onclick="App.goHome()">${Icons.svg('home', 16)} หน้าแรก</button>
        </div>
      </div>
    `;
    setFeedback(
      passed ? 'ยอดเยี่ยม! บันทึกผลผ่านด่านนี้เรียบร้อยแล้ว' : 'ลองใหม่อีกครั้งนะ สู้ๆ!',
      passed ? 'ok' : 'fail'
    );
  }

  // ==================== 1. COLOR BLINDNESS ====================
  function startColor() {
    totalRounds = 5;
    requiredPass = 4;
    colorSeq = buildColorSequence(totalRounds);
    document.getElementById('phys-title').textContent = '1. ตาบอดสี';
    document.getElementById('phys-desc').textContent = 'ระบุสีสัญญาณไฟจราจรให้ถูกต้อง';
    nextColorRound();
  }

  function nextColorRound() {
    updateHUD();
    locked = false;
    const target = colorSeq[round - 1] || COLORS[0];
    const arena = document.getElementById('physical-arena');
    arena.innerHTML = `
      <div class="traffic-box">
        <div class="color-lamp ${target.id}" id="color-lamp"></div>
        <div style="font-size:0.85rem; color:#94a3b8;">นี่คือสีอะไร?</div>
      </div>
      <div class="choice-row">
        <button class="choice-btn red" data-ans="red">สีแดง</button>
        <button class="choice-btn yellow" data-ans="yellow">สีเหลือง</button>
        <button class="choice-btn green" data-ans="green">สีเขียว</button>
      </div>
    `;
    setFeedback('เลือกสีที่ตรงกับสัญญาณไฟด้านบน');

    arena.querySelectorAll('.choice-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (locked) return;
        locked = true;
        const ans = btn.dataset.ans;
        if (ans === target.id) {
          passCount++;
          SoundFX.success();
          setFeedback(`ถูกต้อง! นั่นคือ ${target.label}`, 'ok');
        } else {
          SoundFX.fail();
          setFeedback(`ผิด! สีที่ถูกต้องคือ ${target.label}`, 'fail');
        }
        round++;
        timers.push(setTimeout(() => {
          if (round > totalRounds) finishTest();
          else nextColorRound();
        }, 900));
      });
    });
  }

  // ==================== 2. DEPTH PERCEPTION (MOVING POLE) ====================
  function startDepth() {
    totalRounds = 3;
    requiredPass = 2;
    document.getElementById('phys-title').textContent = '2. สายตาทางลึก (ขยับเสา)';
    document.getElementById('phys-desc').textContent = 'เลื่อนเสาขวาให้ขนานเสาซ้าย (ลูกศรขึ้น/ลง) แล้วกดยืนยัน';
    nextDepthRound();
  }

  function nextDepthRound() {
    updateHUD();
    locked = false;
    // Depth z from -100 (far) to +100 (near). Fixed pole is at 0.
    // 1 inch tolerance ~ 12 units
    const fixedZ = 0;
    let movableZ = (Math.random() < 0.5 ? -1 : 1) * (45 + Math.random() * 45);
    let moveDir = 0; // -1 away, +1 closer

    const arena = document.getElementById('physical-arena');
    arena.innerHTML = `
      <canvas class="depth-canvas" id="depth-canvas" width="660" height="280"></canvas>
      <div class="pole-controls">
        <button class="pole-btn" id="btn-pole-back">${Icons.svg('arrow-up', 16)} ออก</button>
        <button class="pole-btn" id="btn-pole-fwd">${Icons.svg('arrow-down', 16)} เข้า</button>
        <button class="btn-primary" id="btn-pole-confirm">${Icons.svg('check', 16)} ยืนยัน</button>
      </div>
      <div style="font-size:0.84rem; color:#94a3b8;">เคล็ดลับ: สังเกตความหนา ความสูง และเงาของเสาขวาให้เท่ากับเสาซ้ายพอดี</div>
    `;
    setFeedback('เลื่อนเสาด้านขวาให้มาอยู่ในแนวขนานเดียวกับเสาด้านซ้าย');

    const canvas = document.getElementById('depth-canvas');
    const ctx = canvas.getContext('2d');

    function drawDepthScene(reveal = false) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Perspective box interior (like the real DLT box)
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Back wall
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(110, 35, 440, 210);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.strokeRect(110, 35, 440, 210);

      // Subtle floor perspective lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.beginPath();
      ctx.moveTo(110, 245); ctx.lineTo(0, 280);
      ctx.moveTo(550, 245); ctx.lineTo(660, 280);
      ctx.stroke();

      // Draw a pole given x and z (-100 far .. +100 near)
      function drawPole(x, z, color, label) {
        const scale = 1 + (z / 100) * 0.24; // subtle perspective cue
        const w = 18 * scale;
        const h = 150 * scale;
        const yBottom = 235 + (z / 100) * 18;
        const yTop = yBottom - h;

        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(x, yBottom + 2, w * 0.9, 5 * scale, 0, 0, Math.PI * 2);
        ctx.fill();

        // Pole body
        const grad = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
        grad.addColorStop(0, '#cbd5e1');
        grad.addColorStop(0.5, color);
        grad.addColorStop(1, '#64748b');
        ctx.fillStyle = grad;
        ctx.fillRect(x - w / 2, yTop, w, h);

        // Top cap
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(x - w / 2 - 1, yTop - 3, w + 2, 5);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '13px Kanit, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, x, 24);
      }

      drawPole(245, fixedZ, '#f8fafc', 'เสาซ้าย (อยู่กับที่)');
      drawPole(415, movableZ, '#f8fafc', 'เสาขวา (ขยับได้)');

      if (reveal) {
        // Side-view mini indicator showing exact error
        const diffInch = Math.abs(movableZ - fixedZ) / 12;
        ctx.fillStyle = 'rgba(15,23,42,0.88)';
        ctx.fillRect(200, 110, 260, 62);
        ctx.strokeStyle = diffInch <= 1 ? '#22c55e' : '#ef4444';
        ctx.strokeRect(200, 110, 260, 62);
        ctx.fillStyle = '#fff';
        ctx.font = '600 16px Kanit, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`คลาดเคลื่อน ${diffInch.toFixed(2)} นิ้ว`, 330, 146);
      }
    }

    function loop() {
      if (!locked && moveDir !== 0) {
        movableZ = Math.max(-100, Math.min(100, movableZ + moveDir * 1.15));
      }
      drawDepthScene(false);
      animFrame = requestAnimationFrame(loop);
    }
    loop();

    const btnBack = document.getElementById('btn-pole-back');
    const btnFwd = document.getElementById('btn-pole-fwd');
    const btnConfirm = document.getElementById('btn-pole-confirm');

    const bindHold = (el, dir) => {
      el.addEventListener('pointerdown', () => { moveDir = dir; });
      el.addEventListener('pointerup', () => { moveDir = 0; });
      el.addEventListener('pointerleave', () => { moveDir = 0; });
    };
    bindHold(btnBack, -1);
    bindHold(btnFwd, 1);

    function confirm() {
      if (locked) return;
      locked = true;
      moveDir = 0;
      cancelAnimationFrame(animFrame);
      drawDepthScene(true);
      const diffInch = Math.abs(movableZ - fixedZ) / 12;
      if (diffInch <= 1.0) {
        passCount++;
        SoundFX.success();
        setFeedback(`ผ่าน! คลาดเคลื่อนเพียง ${diffInch.toFixed(2)} นิ้ว (เกณฑ์ ≤ 1.00 นิ้ว)`, 'ok');
      } else {
        SoundFX.fail();
        setFeedback(`ยังไม่ตรง! คลาดเคลื่อน ${diffInch.toFixed(2)} นิ้ว (เกณฑ์ ≤ 1.00 นิ้ว)`, 'fail');
      }
      round++;
      timers.push(setTimeout(() => {
        if (round > totalRounds) finishTest();
        else nextDepthRound();
      }, 1300));
    }

    btnConfirm.addEventListener('click', confirm);

    keyHandler = (e) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { e.preventDefault(); moveDir = -1; }
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { e.preventDefault(); moveDir = 1; }
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); confirm(); }
    };
    keyUpHandler = (e) => {
      if (['ArrowUp', 'ArrowDown', 'w', 'W', 's', 'S'].includes(e.key)) moveDir = 0;
    };
    window.addEventListener('keydown', keyHandler);
    window.addEventListener('keyup', keyUpHandler);
  }

  // ==================== 3. PERIPHERAL VISION ====================
  function startPeripheral() {
    totalRounds = 5;
    requiredPass = 4;
    colorSeq = buildColorSequence(totalRounds);
    sideSeq = buildSideSequence(totalRounds);
    document.getElementById('phys-title').textContent = '3. สายตาทางกว้าง (หางตา)';
    document.getElementById('phys-desc').textContent = 'จ้องตัวเลขตรงกลาง แล้วตอบสีแสงที่แวบขอบจอซ้าย/ขวา (0.28 วิ)';
    nextPeripheralRound();
  }

  function nextPeripheralRound() {
    clearTimers();
    updateHUD();
    locked = true;
    const side = sideSeq[round - 1] || (Math.random() < 0.5 ? 'left' : 'right');
    const target = colorSeq[round - 1] || COLORS[0];

    const flashLeft = document.createElement('div');
    flashLeft.className = 'edge-flash left';
    const flashRight = document.createElement('div');
    flashRight.className = 'edge-flash right';
    document.body.appendChild(flashLeft);
    document.body.appendChild(flashRight);

    const arena = document.getElementById('physical-arena');
    arena.innerHTML = `
      <div class="peripheral-stage">
        <div class="focus-center">
          <div class="focus-digit" id="focus-digit">${Math.floor(1 + Math.random() * 9)}</div>
          <div class="focus-dot"></div>
          <span>จ้องตัวเลขตรงกลางไว้ — แสงจะแวบที่ขอบจอสุดซ้าย/ขวา</span>
        </div>
      </div>
      <div class="choice-row">
        <button class="choice-btn red" data-ans="red">สีแดง</button>
        <button class="choice-btn yellow" data-ans="yellow">สีเหลือง</button>
        <button class="choice-btn green" data-ans="green">สีเขียว</button>
      </div>
    `;
    setFeedback('จ้องตัวเลขสีฟ้าตรงกลางไว้... รอแสงแวบที่ขอบหน้าจอซ้ายหรือขวา');

    intervals.push(setInterval(() => {
      const fd = document.getElementById('focus-digit');
      if (fd) fd.textContent = String(Math.floor(1 + Math.random() * 9));
    }, 500));

    const delay = 1300 + Math.random() * 1500;
    timers.push(setTimeout(() => {
      const edgeEl = side === 'left' ? flashLeft : flashRight;
      edgeEl.classList.add(target.id, 'active');
      SoundFX.beep();
      locked = false;
      setFeedback('แสงแวบแล้ว! ตอบสีที่เห็นจากหางตาเลย');

      timers.push(setTimeout(() => {
        edgeEl.classList.remove('active');
      }, 280));
    }, delay));

    arena.querySelectorAll('.choice-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (locked) return;
        locked = true;
        clearTimers();
        if (btn.dataset.ans === target.id) {
          passCount++;
          SoundFX.success();
          setFeedback(`ถูกต้อง! ด้าน${side === 'left' ? 'ซ้าย' : 'ขวา'}คือ ${target.label}`, 'ok');
        } else {
          SoundFX.fail();
          setFeedback(`ผิด! ด้าน${side === 'left' ? 'ซ้าย' : 'ขวา'}คือ ${target.label}`, 'fail');
        }
        round++;
        timers.push(setTimeout(() => {
          if (round > totalRounds) finishTest();
          else nextPeripheralRound();
        }, 950));
      });
    });
  }

  // ==================== 4. BRAKE REACTION TEST ====================
  function startBrake() {
    totalRounds = 3;
    requiredPass = 2;
    document.getElementById('phys-title').textContent = '4. เหยียบเบรค';
    document.getElementById('phys-desc').textContent = 'กดคันเร่งค้าง (D/ขวา) พอไฟแดงติดให้รีบกดเบรค (A/ซ้าย/Space) ภายใน 0.75 วิ';
    nextBrakeRound();
  }

  function nextBrakeRound() {
    updateHUD();
    locked = false;
    let state = 'idle'; // idle -> holding_gas -> red_lit -> done
    let redTime = 0;

    const arena = document.getElementById('physical-arena');
    arena.innerHTML = `
      <div class="brake-stage">
        <div class="signal-bar">
          <div class="sig-light" id="sig-green"></div>
          <div class="sig-light" id="sig-red"></div>
        </div>
        <div class="reaction-readout" id="reaction-readout">0.00 วินาที</div>
        <div class="pedal-row">
          <button class="pedal brake" id="pedal-brake">
            ${Icons.svg('octagon', 30)}
            <span>เบรค</span>
            <small style="color:#94a3b8;">A / Space</small>
          </button>
          <button class="pedal gas" id="pedal-gas">
            ${Icons.svg('bolt', 30)}
            <span>คันเร่ง</span>
            <small style="color:#94a3b8;">กดค้าง D</small>
          </button>
        </div>
      </div>
    `;
    setFeedback('เหยียบ "คันเร่ง" ค้างไว้เพื่อให้ไฟเขียวติด');

    const sigGreen = document.getElementById('sig-green');
    const sigRed = document.getElementById('sig-red');
    const readout = document.getElementById('reaction-readout');
    const pedalGas = document.getElementById('pedal-gas');
    const pedalBrake = document.getElementById('pedal-brake');

    function pressGas() {
      if (state !== 'idle') return;
      state = 'holding_gas';
      pedalGas.classList.add('pressed');
      sigGreen.classList.add('green-on');
      setFeedback('ไฟเขียวติดแล้ว! เหยียบคันเร่งค้างไว้... เตรียมพร้อมเมื่อไฟแดงขึ้น');

      const waitMs = 1300 + Math.random() * 2200;
      timers.push(setTimeout(() => {
        if (state !== 'holding_gas') return;
        state = 'red_lit';
        sigGreen.classList.remove('green-on');
        sigRed.classList.add('red-on');
        redTime = performance.now();
        SoundFX.beep();
        setFeedback('ไฟแดงแล้ว!! รีบเหยียบเบรคทันที!', 'fail');
      }, waitMs));
    }

    function releaseGas() {
      pedalGas.classList.remove('pressed');
      if (state === 'holding_gas') {
        // Released too early before red light
        clearTimers();
        state = 'idle';
        sigGreen.classList.remove('green-on');
        setFeedback('ปล่อยคันเร่งก่อนไฟแดง! กรุณาเหยียบคันเร่งค้างไว้ใหม่อีกครั้ง', 'fail');
      }
    }

    function pressBrake() {
      pedalBrake.classList.add('pressed');
      setTimeout(() => pedalBrake.classList.remove('pressed'), 180);

      if (state === 'red_lit') {
        state = 'done';
        const sec = (performance.now() - redTime) / 1000;
        readout.textContent = `${sec.toFixed(2)} วินาที`;
        if (sec <= 0.75) {
          passCount++;
          SoundFX.success();
          setFeedback(`ผ่าน! ตอบสนองใน ${sec.toFixed(2)} วินาที (เกณฑ์ ≤ 0.75 วินาที)`, 'ok');
        } else {
          SoundFX.fail();
          setFeedback(`ช้าเกินไป! ใช้เวลา ${sec.toFixed(2)} วินาที (เกณฑ์ ≤ 0.75 วินาที)`, 'fail');
        }
        round++;
        timers.push(setTimeout(() => {
          if (round > totalRounds) finishTest();
          else nextBrakeRound();
        }, 1400));
      }
    }

    pedalGas.addEventListener('pointerdown', pressGas);
    pedalGas.addEventListener('pointerup', releaseGas);
    pedalGas.addEventListener('pointerleave', () => {
      if (state === 'holding_gas') releaseGas();
    });
    pedalBrake.addEventListener('pointerdown', pressBrake);

    keyHandler = (e) => {
      if (e.repeat) return;
      if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') {
        e.preventDefault();
        pressGas();
      }
      if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft' || e.key === ' ') {
        e.preventDefault();
        pressBrake();
      }
    };
    keyUpHandler = (e) => {
      if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') {
        releaseGas();
      }
    };
    window.addEventListener('keydown', keyHandler);
    window.addEventListener('keyup', keyUpHandler);
  }

  return {
    start(type) {
      clearTimers();
      currentType = type;
      round = 1;
      passCount = 0;
      if (type === 'color') startColor();
      else if (type === 'depth') startDepth();
      else if (type === 'peripheral') startPeripheral();
      else if (type === 'brake') startBrake();
    },
    restart() {
      if (currentType) this.start(currentType);
    },
    stop() {
      clearTimers();
    }
  };
})();
