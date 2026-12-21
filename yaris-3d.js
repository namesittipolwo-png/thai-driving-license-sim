// Real 3D WebGL Renderer (Three.js) featuring a 3D Toyota Yaris "หน้าหนวด" (2014-2017 XP150)
// Supports 3 Camera Modes: 'fp' (First-Person with live 3D mirrors), 'chase' (3rd-Person 3D), 'top' (Top-Down 3D)

const Yaris3D = (() => {
  if (typeof THREE === 'undefined') {
    return { available: false };
  }

  const W = 900;
  const H = 540;
  // World scale: 10 game pixels = 1 Three.js meter (so 900x540 px = 90m x 54m)
  const S = 0.1;

  let renderer = null;
  let scene = null;
  let mainCam = null;
  let stageGroup = null;
  let carGroup = null;
  let fpInteriorGroup = null;
  let windshieldMesh = null;
  let rearGlassMesh = null;
  let wheelMeshes = [];
  let steeringWheelMesh = null;

  // Live 3D Mirror cameras (rearview via RenderTarget; left/right blitted to external canvases)
  let camRear = null;
  let camLeftMirror = null;
  let camRightMirror = null;
  let rtRear = null;
  let hudScene = null;
  let hudCam = null;

  function makeNoiseTex(size, baseRgb, variance, repeatX = 12, repeatY = 12) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    const img = g.createImageData(size, size);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = (Math.random() - 0.5) * variance;
      d[i] = Math.max(0, Math.min(255, baseRgb[0] + v));
      d[i + 1] = Math.max(0, Math.min(255, baseRgb[1] + v));
      d[i + 2] = Math.max(0, Math.min(255, baseRgb[2] + v));
      d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    return tex;
  }

  function buildYarisModel() {
    const group = new THREE.Group();
    wheelMeshes = [];

    // Fast glossy pearl-white paint & metallic trim (high FPS, bright & crisp)
    const bodyMat = new THREE.MeshPhongMaterial({
      color: 0xf8fafc,
      specular: 0xffffff,
      shininess: 90
    });
    const darkTrimMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
    const matteBlackMat = new THREE.MeshLambertMaterial({ color: 0x18181b });
    const chromeMat = new THREE.MeshPhongMaterial({ color: 0xe2e8f0, specular: 0xffffff, shininess: 110 });
    const silverWhiskerMat = new THREE.MeshPhongMaterial({ color: 0xd1d5db, specular: 0xffffff, shininess: 95 });
    const glassMat = new THREE.MeshPhongMaterial({
      color: 0x0f172a,
      specular: 0x94a3b8,
      shininess: 100,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide
    });
    const headLightLensMat = new THREE.MeshPhongMaterial({
      color: 0xfefce8,
      emissive: 0xfef08a,
      emissiveIntensity: 0.55,
      shininess: 90
    });
    const tailLightMat = new THREE.MeshPhongMaterial({
      color: 0xdc2626,
      emissive: 0xb91c1c,
      emissiveIntensity: 0.5,
      shininess: 85
    });

    const Wc = 4.8;

    // Lightweight underbody contact shadow (replaces expensive shadow maps)
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 64;
    shadowCanvas.height = 32;
    const sctx = shadowCanvas.getContext('2d');
    const sgrad = sctx.createRadialGradient(32, 16, 4, 32, 16, 30);
    sgrad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
    sgrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    sctx.fillStyle = sgrad;
    sctx.fillRect(0, 0, 64, 32);
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(11.6, 5.8),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.03;
    group.add(contactShadow);

    // 1. Sculpted 3D Hatchback Side-Profile Body via ExtrudeGeometry (curved Yaris XP150 silhouette!)
    const sideShape = new THREE.Shape();
    sideShape.moveTo(-5.15, 0.52);
    sideShape.lineTo(5.1, 0.52);
    sideShape.quadraticCurveTo(5.32, 0.72, 5.25, 1.38);
    sideShape.quadraticCurveTo(4.65, 1.82, 2.55, 2.02);
    sideShape.lineTo(0.85, 3.35);
    sideShape.quadraticCurveTo(-1.3, 3.55, -3.55, 3.32);
    sideShape.lineTo(-4.85, 2.12);
    sideShape.quadraticCurveTo(-5.32, 1.45, -5.15, 0.52);

    const bodyGeo = new THREE.ExtrudeGeometry(sideShape, {
      depth: Wc - 0.36,
      bevelEnabled: true,
      bevelThickness: 0.22,
      bevelSize: 0.18,
      bevelSegments: 2
    });
    bodyGeo.translate(0, 0, -(Wc - 0.36) / 2);
    const mainBody = new THREE.Mesh(bodyGeo, bodyMat);
    group.add(mainBody);

    // Side rocker panel trim along both flanks
    [-Wc / 2 - 0.01, Wc / 2 + 0.01].forEach((zSide) => {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.22, 0.12), matteBlackMat);
      skirt.position.set(0.05, 0.58, zSide);
      group.add(skirt);
    });

    // 2. Windows (Flush curved windshield, side glass, rear hatch glass, roof spoiler)
    windshieldMesh = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.08, Wc * 0.84), glassMat);
    windshieldMesh.position.set(1.75, 2.72, 0);
    windshieldMesh.rotation.z = -0.66;
    group.add(windshieldMesh);

    const winShape = new THREE.Shape();
    winShape.moveTo(1.75, 2.08);
    winShape.lineTo(0.72, 3.18);
    winShape.lineTo(-3.45, 3.14);
    winShape.lineTo(-4.15, 2.22);
    winShape.closePath();
    const sideWinGeo = new THREE.ShapeGeometry(winShape);
    const sideWinL = new THREE.Mesh(sideWinGeo, glassMat);
    sideWinL.position.z = -(Wc / 2 + 0.02);
    group.add(sideWinL);

    const sideWinR = new THREE.Mesh(sideWinGeo, glassMat);
    sideWinR.position.z = Wc / 2 + 0.02;
    group.add(sideWinR);

    rearGlassMesh = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.08, Wc * 0.78), glassMat);
    rearGlassMesh.position.set(-4.22, 2.75, 0);
    rearGlassMesh.rotation.z = 0.74;
    group.add(rearGlassMesh);

    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, Wc * 0.86), darkTrimMat);
    spoiler.position.set(-4.0, 3.36, 0);
    spoiler.rotation.z = 0.12;
    group.add(spoiler);

    // 3. ICONIC TOYOTA YARIS "หน้าหนวด" FRONT FASCIA (2014-2017 XP150)
    const mouthShape = new THREE.Shape();
    mouthShape.moveTo(-1.85, 0.62);
    mouthShape.lineTo(1.85, 0.62);
    mouthShape.lineTo(1.38, 1.56);
    mouthShape.lineTo(-1.38, 1.56);
    mouthShape.closePath();
    const mouthGeo = new THREE.ExtrudeGeometry(mouthShape, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04 });
    const mouthMesh = new THREE.Mesh(mouthGeo, matteBlackMat);
    mouthMesh.rotation.y = Math.PI / 2;
    mouthMesh.position.set(5.26, 0, 0);
    group.add(mouthMesh);

    for (let gy = 0.78; gy <= 1.42; gy += 0.16) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 3.0 - (gy - 0.78) * 0.8), darkTrimMat);
      slat.position.set(5.42, gy, 0);
      group.add(slat);
    }

    [-1, 1].forEach((side) => {
      const upperWhisker = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 1.65), silverWhiskerMat);
      upperWhisker.position.set(5.32, 1.62, side * 0.92);
      upperWhisker.rotation.x = side * -0.14;
      upperWhisker.rotation.y = side * -0.12;
      group.add(upperWhisker);

      const lowerWhisker = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.96, 0.16), silverWhiskerMat);
      lowerWhisker.position.set(5.32, 1.08, side * 1.62);
      lowerWhisker.rotation.x = side * 0.36;
      group.add(lowerWhisker);

      const fogBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.18, 12), matteBlackMat);
      fogBezel.rotation.z = Math.PI / 2;
      fogBezel.position.set(5.26, 0.92, side * 2.02);
      group.add(fogBezel);
      const fogBulb = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.2, 10), headLightLensMat);
      fogBulb.rotation.z = Math.PI / 2;
      fogBulb.position.set(5.28, 0.92, side * 2.02);
      group.add(fogBulb);
    });

    const emblemRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 8, 16), chromeMat);
    emblemRing.rotation.y = Math.PI / 2;
    emblemRing.scale.set(1.3, 0.85, 1);
    emblemRing.position.set(5.44, 1.68, 0);
    group.add(emblemRing);

    [-1, 1].forEach((side) => {
      const hlHousing = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.42, 1.12), headLightLensMat);
      hlHousing.position.set(4.85, 1.72, side * 1.76);
      hlHousing.rotation.y = side * -0.22;
      hlHousing.rotation.z = -0.12;
      group.add(hlHousing);
    });

    const plateMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const plateFront = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 1.05), plateMat);
    plateFront.position.set(5.46, 0.92, 0);
    group.add(plateFront);
    const plateRear = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 1.05), plateMat);
    plateRear.position.set(-5.34, 1.25, 0);
    group.add(plateRear);

    [-1, 1].forEach((side) => {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.56, 1.15), tailLightMat);
      tl.position.set(-5.05, 1.85, side * 1.75);
      tl.rotation.y = side * 0.16;
      group.add(tl);
    });
    const rearChrome = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2.2), chromeMat);
    rearChrome.position.set(-5.26, 1.65, 0);
    group.add(rearChrome);

    // 4. Sculpted Side Mirrors on Stalks + Door Handles
    [-1, 1].forEach((side) => {
      const zFlank = side * (Wc / 2 + 0.04);
      const hFront = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.11, 0.12), bodyMat);
      hFront.position.set(0.35, 1.85, zFlank);
      group.add(hFront);
      const hRear = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.11, 0.12), bodyMat);
      hRear.position.set(-1.95, 1.88, zFlank);
      group.add(hRear);

      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.35), matteBlackMat);
      stalk.position.set(1.65, 2.08, side * (Wc / 2 + 0.18));
      group.add(stalk);
      const housing = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 8), bodyMat);
      housing.scale.set(0.85, 0.72, 1.15);
      housing.position.set(1.62, 2.18, side * (Wc / 2 + 0.44));
      group.add(housing);
    });

    // 5. Interior Cockpit (Opaque cabin shell + Dashboard + A-Pillars + Roof Header + Wipers + RHD Steering Wheel)
    fpInteriorGroup = new THREE.Group();
    const cabinShellMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    const headlinerMat = new THREE.MeshLambertMaterial({ color: 0x334155 });

    // Opaque interior floor (prevents grass/asphalt leaking through!)
    const floorPanel = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.2, 4.7), cabinShellMat);
    floorPanel.position.set(-0.2, 0.85, 0);
    fpInteriorGroup.add(floorPanel);

    // Opaque left & right inner door cards
    [-1, 1].forEach((side) => {
      const doorCard = new THREE.Mesh(new THREE.BoxGeometry(4.5, 1.35, 0.14), cabinShellMat);
      doorCard.position.set(0.2, 1.48, side * 2.24);
      fpInteriorGroup.add(doorCard);
    });

    // Opaque roof headliner extending back from windshield header (prevents sky leaking!)
    const headliner = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.14, 4.4), headlinerMat);
    headliner.position.set(-1.6, 3.38, 0);
    fpInteriorGroup.add(headliner);

    // Opaque full-width lower dashboard & firewall
    const firewall = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.35, 4.55), cabinShellMat);
    firewall.position.set(2.05, 1.42, 0);
    fpInteriorGroup.add(firewall);

    // Opaque glossy white Toyota Yaris hood top panel visible from driver seat
    const fpHood = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.14, 4.25), bodyMat);
    fpHood.position.set(3.75, 1.78, 0);
    fpHood.rotation.z = -0.14;
    fpInteriorGroup.add(fpHood);

    group.add(fpInteriorGroup);

    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.48, Wc * 0.88), matteBlackMat);
    dash.position.set(2.10, 1.85, 0);
    group.add(dash);

    const pillarMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    // Left & Right A-Pillars (เสา A ซ้าย-ขวา)
    [-1, 1].forEach((side) => {
      const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.95, 0.14), pillarMat);
      aPillar.position.set(1.72, 2.68, side * 1.98);
      aPillar.rotation.z = 0.82;
      group.add(aPillar);
    });

    // Roof Header Bar connecting both A-pillars
    const roofHeader = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 4.10), pillarMat);
    roofHeader.position.set(0.95, 3.32, 0);
    group.add(roofHeader);

    // Two Windshield Wipers resting at the base of the windshield
    [-0.75, 0.85].forEach((zWiper) => {
      const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 1.55), matteBlackMat);
      wiper.position.set(2.48, 2.06, zWiper);
      wiper.rotation.y = 0.12;
      group.add(wiper);
    });

    const swGroup = new THREE.Group();
    swGroup.position.set(1.12, 2.05, 0.96); // Right-hand drive cleanly in front of dash
    swGroup.rotation.z = -0.30;
    const swRim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.045, 8, 20), matteBlackMat);
    swRim.rotation.y = Math.PI / 2;
    swGroup.add(swRim);
    const swHub = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.08, 12), darkTrimMat);
    swHub.rotation.z = Math.PI / 2;
    swGroup.add(swHub);
    const spokeH = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.60), chromeMat);
    swGroup.add(spokeH);
    const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.30, 0.06), chromeMat);
    spokeV.position.y = -0.15;
    swGroup.add(spokeV);
    group.add(swGroup);
    steeringWheelMesh = swGroup;

    // 6. Detailed 5-Spoke Alloy Wheels with Brake Discs
    const tireMat = new THREE.MeshLambertMaterial({ color: 0x18181b });
    const alloyMat = new THREE.MeshPhongMaterial({ color: 0xe2e8f0, specular: 0xffffff, shininess: 80 });
    const discMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });

    const wheelPositions = [
      { x: 3.25, z: -Wc / 2 - 0.04, front: true },
      { x: 3.25, z: Wc / 2 + 0.04, front: true },
      { x: -3.15, z: -Wc / 2 - 0.04, front: false },
      { x: -3.15, z: Wc / 2 + 0.04, front: false }
    ];
    for (const wp of wheelPositions) {
      const pivot = new THREE.Group();
      pivot.position.set(wp.x, 0.76, wp.z);

      const wheelSpin = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.54, 18), tireMat);
      tire.rotation.x = Math.PI / 2;
      wheelSpin.add(tire);

      const rimBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.50, 0.56, 16), darkTrimMat);
      rimBarrel.rotation.x = Math.PI / 2;
      wheelSpin.add(rimBarrel);

      const brakeDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.57, 12), discMat);
      brakeDisc.rotation.x = Math.PI / 2;
      wheelSpin.add(brakeDisc);

      for (let s = 0; s < 5; s++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.92, 0.58), alloyMat);
        spoke.rotation.z = (s * Math.PI) / 5;
        wheelSpin.add(spoke);
      }

      const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.60, 12), chromeMat);
      hubCap.rotation.x = Math.PI / 2;
      wheelSpin.add(hubCap);

      pivot.add(wheelSpin);
      group.add(pivot);
      wheelMeshes.push({ pivot, tire: wheelSpin, front: wp.front });
    }

    return group;
  }

  function init() {
    if (renderer) return;
    const container = document.getElementById('webgl-container');
    if (!container) return;

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    renderer.setSize(W, H);
    renderer.setPixelRatio(1);
    renderer.shadowMap.enabled = false;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x7dd3fc);
    scene.fog = new THREE.Fog(0xbae6fd, 70, 210);

    // Bright daytime Thai DLT ground lighting (fast & crisp)
    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x3f6212, 1.15);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffffff, 1.1);
    sun.position.set(45, 65, 35);
    scene.add(sun);

    // Grass Ground
    const grassTex = makeNoiseTex(128, [52, 104, 58], 34, 30, 30);
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(300, 300),
      new THREE.MeshLambertMaterial({ map: grassTex })
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(45, -0.05, 27);
    scene.add(grass);

    // Asphalt Test Track
    const asphaltTex = makeNoiseTex(128, [58, 63, 72], 26, 20, 10);
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(92, 42),
      new THREE.MeshLambertMaterial({ map: asphaltTex })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(45, 0.01, 27);
    scene.add(road);

    // Dashed yellow center line
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    for (let x = 4; x < 88; x += 6) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.28), lineMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(x, 0.025, 27);
      scene.add(dash);
    }

    stageGroup = new THREE.Group();
    scene.add(stageGroup);

    carGroup = buildYarisModel();
    scene.add(carGroup);

    mainCam = new THREE.PerspectiveCamera(58, W / H, 0.2, 260);
    camRear = new THREE.PerspectiveCamera(54, 280 / 74, 0.2, 180);
    camLeftMirror = new THREE.PerspectiveCamera(50, 220 / 140, 0.2, 160);
    camRightMirror = new THREE.PerspectiveCamera(50, 220 / 140, 0.2, 160);

    // Lightweight RenderTarget + Orthographic HUD scene for top-center rearview mirror
    rtRear = new THREE.WebGLRenderTarget(320, 84);

    hudScene = new THREE.Scene();
    hudCam = new THREE.OrthographicCamera(0, W, H, 0, -10, 10);

    const rearMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(280, 74),
      new THREE.MeshBasicMaterial({ map: rtRear.texture })
    );
    rearMesh.scale.x = -1;
    rearMesh.position.set(W / 2, H - 74 / 2 - 14, 0);
    hudScene.add(rearMesh);
  }

  function rebuildStage(poles, curbs, zones, stageName) {
    init();
    if (!stageGroup) return;
    while (stageGroup.children.length > 0) {
      stageGroup.remove(stageGroup.children[0]);
    }

    // 3D Curbs (concrete + red/white stripes)
    for (const c of curbs) {
      const cw = c.w * S;
      const ch = c.h * S;
      const cx = (c.x + c.w / 2) * S;
      const cz = (c.y + c.h / 2) * S;
      const curbMesh = new THREE.Mesh(
        new THREE.BoxGeometry(cw, 0.75, ch),
        new THREE.MeshLambertMaterial({ color: 0xcbd5e1 })
      );
      curbMesh.position.set(cx, 0.375, cz);
      stageGroup.add(curbMesh);

      // Red/white curb stripes along bottom edge
      const stripeLen = 2.4;
      for (let sx = c.x * S; sx < (c.x + c.w) * S; sx += stripeLen) {
        const segL = Math.min(stripeLen, (c.x + c.w) * S - sx);
        const isRed = Math.floor((sx - c.x * S) / stripeLen) % 2 === 0;
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(segL, 0.42, 0.14),
          new THREE.MeshLambertMaterial({ color: isRed ? 0xdc2626 : 0xffffff })
        );
        stripe.position.set(sx + segL / 2, 0.35, (c.y + c.h) * S + 0.05);
        stageGroup.add(stripe);
      }
    }

    // 3D Orange/White Reflective Poles with Black Rubber Bases
    const baseMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
    const orangeMat = new THREE.MeshLambertMaterial({ color: 0xf97316 });
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xffffff });

    for (const p of poles) {
      const pg = new THREE.Group();
      pg.position.set(p.x * S, 0, p.y * S);
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 1.1), baseMat);
      base.position.y = 0.11;
      pg.add(base);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.6, 10), orangeMat);
      pole.position.y = 2.3;
      pg.add(pole);
      const band1 = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.265, 0.55, 10), whiteMat);
      band1.position.y = 3.7;
      pg.add(band1);
      const band2 = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.275, 0.55, 10), whiteMat);
      band2.position.y = 2.5;
      pg.add(band2);
      stageGroup.add(pg);
    }

    // Painted Ground Zones
    function addZone(rect, color) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(rect.w * S, rect.h * S),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35 })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set((rect.x + rect.w / 2) * S, 0.03, (rect.y + rect.h / 2) * S);
      stageGroup.add(m);
    }

    if (stageName === 'drive1') {
      if (zones.start) addZone(zones.start, 0x3b82f6);
      if (zones.end) addZone(zones.end, 0x22c55e);
    } else if (stageName === 'drive2') {
      if (zones.stopZone) addZone(zones.stopZone, 0x22c55e);
      if (zones.stopLineX) {
        const sl = new THREE.Mesh(
          new THREE.PlaneGeometry(0.45, 12),
          new THREE.MeshBasicMaterial({ color: 0xef4444 })
        );
        sl.rotation.x = -Math.PI / 2;
        sl.position.set(zones.stopLineX * S, 0.04, 21.6);
        stageGroup.add(sl);
      }
    } else if (stageName === 'drive3') {
      if (zones.bay) addZone(zones.bay, 0xfacc15);
    }
  }

  function render(car, cameraMode, mirrors) {
    init();
    if (!renderer || !car) return;

    // Sync Yaris 3D position & rotation
    // Game: x right, y down, angle 0 = +X, angle +PI/2 = +Y (down)
    // Three.js: x right, z down, so rotation.y = -car.angle!
    carGroup.position.set(car.x * S, 0, car.y * S);
    carGroup.rotation.y = -car.angle;

    // Animate wheels & steering wheel
    for (const w of wheelMeshes) {
      if (w.front) w.pivot.rotation.y = -car.steer;
      w.tire.rotation.z -= car.speed * 0.14;
    }
    if (steeringWheelMesh) {
      steeringWheelMesh.rotation.x = car.steer * 2.5;
    }

    const cos = Math.cos(car.angle);
    const sin = Math.sin(car.angle);
    const cx = car.x * S;
    const cz = car.y * S;

    // Hide tinted windshield & rear glass in First-Person so view & rearview mirror are bright and clear
    const isFP = cameraMode === 'fp';
    if (windshieldMesh) windshieldMesh.visible = !isFP;
    if (rearGlassMesh) rearGlassMesh.visible = !isFP;
    if (fpInteriorGroup) fpInteriorGroup.visible = isFP;

    // Render External Left & Right Side Mirror Canvases (always live, outside main viewport!)
    function blitMirrorToCanvas(canvasId, cam) {
      const targetCanvas = document.getElementById(canvasId);
      if (!targetCanvas) return;
      const mw = targetCanvas.width;
      const mh = targetCanvas.height;
      renderer.setScissorTest(true);
      renderer.setViewport(0, 0, mw, mh);
      renderer.setScissor(0, 0, mw, mh);
      renderer.render(scene, cam);
      const c2d = targetCanvas.getContext('2d');
      c2d.save();
      c2d.scale(-1, 1);
      c2d.drawImage(renderer.domElement, 0, H - mh, mw, mh, -mw, 0, mw, mh);
      c2d.restore();
    }

    // Left Side Mirror Camera
    const lm = mirrors.left;
    const lmPosX = cx + 1.6 * cos - (-2.75) * sin;
    const lmPosZ = cz + 1.6 * sin + (-2.75) * cos;
    const lmAng = car.angle + Math.PI + 0.04 + lm.yaw;
    camLeftMirror.position.set(lmPosX, 2.15, lmPosZ);
    camLeftMirror.lookAt(
      lmPosX + Math.cos(lmAng) * 18,
      2.12 - lm.pitch * 0.055,
      lmPosZ + Math.sin(lmAng) * 18
    );
    blitMirrorToCanvas('mirror-left-canvas', camLeftMirror);

    // Right Side Mirror Camera
    const rm = mirrors.right;
    const rmPosX = cx + 1.6 * cos - 2.75 * sin;
    const rmPosZ = cz + 1.6 * sin + 2.75 * cos;
    const rmAng = car.angle + Math.PI - 0.04 - rm.yaw;
    camRightMirror.position.set(rmPosX, 2.15, rmPosZ);
    camRightMirror.lookAt(
      rmPosX + Math.cos(rmAng) * 18,
      2.12 - rm.pitch * 0.055,
      rmPosZ + Math.sin(rmAng) * 18
    );
    blitMirrorToCanvas('mirror-right-canvas', camRightMirror);

    // Wide-angle lens (84 deg) in First-Person so both A-pillars, wipers, hood & steering wheel are clearly visible
    const targetFov = isFP ? 84 : 58;
    if (mainCam.fov !== targetFov) {
      mainCam.fov = targetFov;
      mainCam.updateProjectionMatrix();
    }

    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, W, H);

    if (cameraMode === 'top') {
      mainCam.position.set(45, 62, 27.01);
      mainCam.lookAt(45, 0, 27);
      renderer.render(scene, mainCam);
      return;
    }

    if (cameraMode === 'chase') {
      mainCam.position.set(cx - cos * 16, 7.5, cz - sin * 16);
      mainCam.lookAt(cx + cos * 6, 1.8, cz + sin * 6);
      renderer.render(scene, mainCam);
      return;
    }

    // FIRST-PERSON COCKPIT MODE (Wide-Angle 84 deg inside 3D Yaris หน้าหนวด + A-Pillars + Rearview Mirror)
    const seatFwd = -0.20;
    const seatRight = 0.98;
    const camX = cx + seatFwd * cos - seatRight * sin;
    const camZ = cz + seatFwd * sin + seatRight * cos;
    mainCam.position.set(camX, 2.74, camZ);
    mainCam.lookAt(camX + cos * 25, 2.38, camZ + sin * 25);
    renderer.render(scene, mainCam);

    // Top-center Rearview Mirror via RenderTarget
    camRear.position.set(cx - cos * 3.8, 2.6, cz - sin * 3.8);
    camRear.lookAt(cx - cos * 25, 1.8, cz - sin * 25);
    renderer.setRenderTarget(rtRear);
    renderer.render(scene, camRear);

    renderer.setRenderTarget(null);
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(hudScene, hudCam);
    renderer.autoClear = true;
  }

  return {
    available: true,
    rebuildStage,
    render
  };
})();
