// PEER TO PEER: Phase 1 prototype (tap version, real video)
// Flow: tap to begin -> tap to record your starting clip (4 sec) ->
// tap whenever someone looks in. The phone plays the previous clip while
// recording the new viewer, then the new clip replaces the old one.
//
// This version records REAL VIDEO (not a pile of copied pictures), so the
// quality is the camera's own and the playback is the right way up.

let cam;
let state = 'start'; // start | firstClip | recordingFirst | ready | viewing
let clipURL = '';    // the previous viewer's clip
let player;          // the video that plays the previous viewer
let recordStartMs = 0;
let message = '';

const CLIP_SECONDS = 5;

// MIRROR: true = video looks like a mirror, which is what people are used to
const MIRROR_VIDEO = true;

// Only if the playback looks wrong on your phone:
// 'none' = leave as is, 'rotate' = turn upside down, 'flipV' = flip top to bottom
const PLAYBACK_FIX = 'none';

const mime = pickMime();



function setup() {
  createCanvas(windowWidth, windowHeight);
  frameRate(30);
  textAlign(CENTER, CENTER);
  makePlayer();
}

function startCamera() {
  cam = createCapture({
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false
  });
  cam.elt.setAttribute('playsinline', ''); // needed on iPhone
  cam.hide();
}

function draw() {
  background(0);
  fill(255);

  if (state === 'start') {
    textSize(26);
    text('Peer to Peer\n\ntap to begin', width / 2, height / 2);
    return;
  }

  // wait until the camera has actually started
  if (!cam || !cam.elt.videoWidth) {
    textSize(18);
    text('starting camera...', width / 2, height / 2);
    return;
  }

  if (state === 'firstClip') {
    drawLive();
    textSize(18);
    text('tap to record your starting clip', width / 2, height - 40);
  } else if (state === 'recordingFirst') {
    drawLive();
    const left = Math.max(0, Math.ceil(CLIP_SECONDS - (millis() - recordStartMs) / 1000));
    textSize(18);
    text('recording... ' + left, width / 2, height - 40);
  } else if (state === 'ready') {
  fill(255);
  textSize(26);
  text('Peer to Peer', width / 2, height / 2 - 20);

  fill(170);
  textSize(18);
  text('tap to simulate', width / 2, height / 2 + 20);
}
  // while 'viewing', the video player covers the screen

  if (message) {
    fill(255, 120, 120);
    textSize(14);
    text(message, width / 2, 30);
  }
}

function mousePressed() {
  if (state === 'start') {
    startCamera();
    state = 'firstClip';
  } else if (state === 'firstClip') {
    state = 'recordingFirst';
    startRecording(function (url) {
      clipURL = url;
      state = 'ready';
    });
  } else if (state === 'ready') {
    state = 'viewing';
    showClip(clipURL);                  // the previous viewer plays...
    startRecording(function (url) {     // ...while this viewer is recorded
      hideClip();
      URL.revokeObjectURL(clipURL);
      clipURL = url;
      state = 'ready';
    });
  }
  return false;
}

// records CLIP_SECONDS of the camera as a real video, then calls onDone(url)
function startRecording(onDone) {
  if (!window.MediaRecorder || !cam || !cam.elt.srcObject) {
    message = 'this browser cannot record video';
    state = 'ready';
    return;
  }
  const chunks = [];
  let rec;
  try {
    const options = { videoBitsPerSecond: 5000000 };
    if (mime) options.mimeType = mime;
    rec = new MediaRecorder(cam.elt.srcObject, options);
  } catch (e) {
    message = 'recording failed: ' + e.message;
    state = 'ready';
    return;
  }
  rec.ondataavailable = function (e) {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };
  rec.onstop = function () {
    const blob = new Blob(chunks, { type: rec.mimeType || mime || 'video/mp4' });

    // Send the recorded video blob to your laptop via socket
    socket.emit('video-clip', {
  data: blob,
  mimeType: blob.type
});
    
    onDone(URL.createObjectURL(blob));
  };
  rec.start();
  recordStartMs = millis();
  setTimeout(function () {
    if (rec.state !== 'inactive') rec.stop();
  }, CLIP_SECONDS * 1000);
}

// the video that fills the screen and plays the previous viewer
function makePlayer() {
  player = document.createElement('video');
  player.setAttribute('playsinline', '');
  player.muted = true;
  player.loop = true;
  const parts = [];
  if (MIRROR_VIDEO) parts.push('scaleX(-1)');
  if (PLAYBACK_FIX === 'rotate') parts.push('rotate(180deg)');
  if (PLAYBACK_FIX === 'flipV') parts.push('scaleY(-1)');
  player.style.cssText =
    'position:fixed;left:0;top:0;width:100%;height:100%;object-fit:cover;' +
    'background:#000;display:none;z-index:10;transform:' + (parts.join(' ') || 'none') + ';';
  player.style.opacity = '0';
player.style.transition = 'opacity 0.5s ease-in-out';
  document.body.appendChild(player);
}

 function showClip(url) {
  player.src = url;
  player.style.opacity = '0';
  player.style.display = 'block';

  const p = player.play();

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      player.style.opacity = '1';
    });
  });

  if (p && p.catch) {
    p.catch(function (e) {
      console.log('playback blocked', e);
    });
  }
}
function hideClip() {
  player.pause();
  player.style.opacity = '0';

  setTimeout(() => {
    if (state !== 'ready') return;

    player.style.display = 'none';
    player.removeAttribute('src');
    player.load();
  }, 500);
}
// draws the live camera so it fills the screen without stretching
function drawLive() {
  const iw = cam.elt.videoWidth;
  const ih = cam.elt.videoHeight;
  const s = Math.max(width / iw, height / ih);
  const w = iw * s;
  const h = ih * s;
  push();
  translate(width / 2, height / 2);
  if (MIRROR_VIDEO) {
    scale(-1, 1); // flips left and right
  }
  image(cam, -w / 2, -h / 2, w, h);
  pop();
}

// picks a video format this browser can record
function pickMime() {
  if (!window.MediaRecorder) return '';
  const options = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  for (const m of options) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return '';
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
