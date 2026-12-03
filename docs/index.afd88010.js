// modules are defined as an array
// [ module function, map of requires ]
//
// map of requires is short require name -> numeric require
//
// anything defined in a previous bundle is accessed via the
// orig method which is the require for previous bundles

(function (modules, entry, mainEntry, parcelRequireName, globalName) {
  /* eslint-disable no-undef */
  var globalObject =
    typeof globalThis !== 'undefined'
      ? globalThis
      : typeof self !== 'undefined'
      ? self
      : typeof window !== 'undefined'
      ? window
      : typeof global !== 'undefined'
      ? global
      : {};
  /* eslint-enable no-undef */

  // Save the require from previous bundle to this closure if any
  var previousRequire =
    typeof globalObject[parcelRequireName] === 'function' &&
    globalObject[parcelRequireName];

  var cache = previousRequire.cache || {};
  // Do not use `require` to prevent Webpack from trying to bundle this call
  var nodeRequire =
    typeof module !== 'undefined' &&
    typeof module.require === 'function' &&
    module.require.bind(module);

  function newRequire(name, jumped) {
    if (!cache[name]) {
      if (!modules[name]) {
        // if we cannot find the module within our internal map or
        // cache jump to the current global require ie. the last bundle
        // that was added to the page.
        var currentRequire =
          typeof globalObject[parcelRequireName] === 'function' &&
          globalObject[parcelRequireName];
        if (!jumped && currentRequire) {
          return currentRequire(name, true);
        }

        // If there are other bundles on this page the require from the
        // previous one is saved to 'previousRequire'. Repeat this as
        // many times as there are bundles until the module is found or
        // we exhaust the require chain.
        if (previousRequire) {
          return previousRequire(name, true);
        }

        // Try the node require function if it exists.
        if (nodeRequire && typeof name === 'string') {
          return nodeRequire(name);
        }

        var err = new Error("Cannot find module '" + name + "'");
        err.code = 'MODULE_NOT_FOUND';
        throw err;
      }

      localRequire.resolve = resolve;
      localRequire.cache = {};

      var module = (cache[name] = new newRequire.Module(name));

      modules[name][0].call(
        module.exports,
        localRequire,
        module,
        module.exports,
        this
      );
    }

    return cache[name].exports;

    function localRequire(x) {
      var res = localRequire.resolve(x);
      return res === false ? {} : newRequire(res);
    }

    function resolve(x) {
      var id = modules[name][1][x];
      return id != null ? id : x;
    }
  }

  function Module(moduleName) {
    this.id = moduleName;
    this.bundle = newRequire;
    this.exports = {};
  }

  newRequire.isParcelRequire = true;
  newRequire.Module = Module;
  newRequire.modules = modules;
  newRequire.cache = cache;
  newRequire.parent = previousRequire;
  newRequire.register = function (id, exports) {
    modules[id] = [
      function (require, module) {
        module.exports = exports;
      },
      {},
    ];
  };

  Object.defineProperty(newRequire, 'root', {
    get: function () {
      return globalObject[parcelRequireName];
    },
  });

  globalObject[parcelRequireName] = newRequire;

  for (var i = 0; i < entry.length; i++) {
    newRequire(entry[i]);
  }

  if (mainEntry) {
    // Expose entry point to Node, AMD or browser globals
    // Based on https://github.com/ForbesLindesay/umd/blob/master/template.js
    var mainExports = newRequire(mainEntry);

    // CommonJS
    if (typeof exports === 'object' && typeof module !== 'undefined') {
      module.exports = mainExports;

      // RequireJS
    } else if (typeof define === 'function' && define.amd) {
      define(function () {
        return mainExports;
      });

      // <script>
    } else if (globalName) {
      this[globalName] = mainExports;
    }
  }
})({"h7u1C":[function(require,module,exports) {
// The station connects the Arduino via Web Serial and relays its output to
// every peer in the room; each peer renders the Arduino's GUI in its own
// sandbox, and actions in any sandbox are written to the Arduino by the
// station. The station and teachers control the connection (a teacher's
// clicks are carried out by the station); students see its state.
var _i18N = require("./i18n");
// message subjects (all peers run this module, so they only need to agree
// with themselves)
const SUBJECT = {
    init: "init",
    update: "update",
    // teacher -> station; the station checks the sender's role
    connect: "connect",
    reload: "reload",
    settings: "settings",
    receiveBuffer: "receive-buffer",
    fromSandbox: "receivedFromSandbox",
    replay: "replay"
};
const BAUD_RATES = [
    "110",
    "300",
    "1200",
    "2400",
    "4800",
    "9600",
    "19200",
    "38400",
    "57600",
    "115200"
];
const DEFAULTS = {
    baudrate: "9600",
    autoconnect: false
};
// most Arduinos reset when the port opens; give the bootloader time before
// asking the sketch for its GUI
const ARDUINO_RESET_DELAY = 2000;
// what the station keeps to replay the GUI to a joining peer: page-building
// frames up to this many characters (more: the station has to Reload),
// the last value of each control, and the last data frames (graphs, and the
// sketch's own runners)
const REPLAY_LIMIT = 262144;
const REPLAY_DATA_FRAMES = 1000;
// teletype framing with escaping (ArduinoView/Frameiterator.h)
const SOF = 0x01;
const EOF = 0x04;
const ESC = 0x10;
const ESCMASK = 0x40;
// the station's state, mirrored on every peer
let state = {
    baudrate: DEFAULTS.baudrate,
    autoconnect: DEFAULTS.autoconnect,
    connected: false,
    status: "idle",
    error: ""
};
let ready = false;
let guiReceived = false;
// the station's GUI was too large to replay to us
let replayMissing = false;
const serial = navigator.serial;
let port = null;
let reader = null;
let writer = null;
let readLoop = null;
let closing = false;
// counts connections: the same port object comes back on every connect, so
// it cannot tell a timer from an earlier connection apart
let connection = 0;
// logging level: how much of the traffic is logged to the console (0 = none)
const logging = 0;
function logger(lvl, msg) {
    if (logging >= lvl) console.log(msg);
}
const $ = (id)=>document.getElementById(id);
const ui = {
    badge: $("badge"),
    message: $("message"),
    stationControls: $("station-controls"),
    autoconnect: $("autoconnect"),
    baudrate: $("baudrate"),
    connect: $("connect"),
    connectLabel: $("connect-label"),
    reload: $("reload"),
    sandbox: $("sandbox"),
    placeholder: $("placeholder")
};
const isStation = ()=>Edrys.role === "station";
const isTeacher = ()=>Edrys.role === "teacher";
// messages are signed, so the sender's role holds
const roleOf = (from)=>Edrys.liveClass?.users?.[from]?.role;
// the id of the station in our room, if there is one
function stationInRoom() {
    const room = Edrys.liveUser?.room;
    const users = Object.entries(Edrys.liveClass?.users || {});
    return users.find(([, user])=>user?.role === "station" && user?.room === room)?.[0];
}
// the station we asked for its state
let askedStation;
// student: ask the station in the room for its state, once per station
function requestState() {
    const station = stationInRoom();
    if (!station || station === askedStation) return;
    askedStation = station;
    send(SUBJECT.init, null, station);
}
function send(subject, body = null, user) {
    if (ready) Edrys.sendMessage(subject, body, user);
}
// ---------------------------------------------------------------------------
// State and rendering
function render() {
    const station = isStation();
    const present = station || stationInRoom();
    const busy = state.status === "connecting";
    // text and edrys-pill kind
    let badge;
    if (!ready) badge = [
        (0, _i18N.t)("loading"),
        ""
    ];
    else if (!present) badge = [
        (0, _i18N.t)("noStation"),
        ""
    ];
    else if (state.connected) badge = [
        (0, _i18N.t)("connected", {
            baud: state.baudrate
        }),
        "ok"
    ];
    else if (state.status === "connecting") badge = [
        (0, _i18N.t)("connecting"),
        "warn"
    ];
    else if (state.status === "lost") badge = [
        (0, _i18N.t)("lost"),
        "error"
    ];
    else badge = [
        (0, _i18N.t)("notConnected"),
        ""
    ];
    ui.badge.textContent = badge[0];
    ui.badge.className = "edrys-pill " + badge[1];
    ui.message.textContent = ready && !present ? (0, _i18N.t)("openAsStation") : state.error;
    // students see the state, the station and teachers control it
    const controls = station || isTeacher();
    ui.stationControls.hidden = !(ready && controls);
    ui.baudrate.value = state.baudrate;
    ui.autoconnect.checked = state.autoconnect;
    ui.connectLabel.textContent = (0, _i18N.t)(state.connected ? "disconnect" : "connect");
    ui.connect.disabled = !present || busy;
    ui.baudrate.disabled = ui.autoconnect.disabled = !present || busy || state.connected;
    ui.reload.disabled = !ready || !present;
    ui.reload.title = (0, _i18N.t)(controls ? "reloadArduino" : "reloadStation");
    ui.placeholder.hidden = guiReceived;
    ui.placeholder.textContent = !ready ? "" : replayMissing ? (0, _i18N.t)("tooLarge") : state.connected ? (0, _i18N.t)("waitingGui") : station ? (0, _i18N.t)("connectToShow") : (0, _i18N.t)("waitingStation");
}
// station: change the state and tell everyone
function setState(patch) {
    state = {
        ...state,
        ...patch
    };
    render();
    if (isStation()) send(SUBJECT.update, state);
}
// station: baud rate and auto-connect from the teacher's config, else the
// station's last choice, else the defaults
function loadSettings() {
    const config = Edrys.module?.stationConfig;
    const cfg = config && typeof config === "object" ? config : {};
    let saved = null;
    try {
        saved = Edrys.getItem("baudrate");
    } catch (e) {}
    const baudrate = [
        String(cfg.baudrate ?? ""),
        saved
    ].find((b)=>b && BAUD_RATES.includes(b));
    let autoconnect = cfg.autoconnect === true;
    try {
        autoconnect ||= Edrys.getItem("autoconnect") === "true";
    } catch (e) {}
    state = {
        ...state,
        baudrate: baudrate || DEFAULTS.baudrate,
        autoconnect
    };
}
function saveSettings() {
    try {
        Edrys.setItem("baudrate", state.baudrate);
        Edrys.setItem("autoconnect", String(state.autoconnect));
    } catch (e) {
        console.warn("could not save the settings:", e);
    }
}
// station: settings from its own controls or from a teacher
function applySettings(body) {
    if (state.connected || state.status === "connecting" || !body) return;
    const baudrate = BAUD_RATES.includes(String(body.baudrate)) ? String(body.baudrate) : state.baudrate;
    setState({
        baudrate,
        autoconnect: body.autoconnect === true
    });
    saveSettings();
}
function onSettingsChanged() {
    const settings = {
        baudrate: ui.baudrate.value,
        autoconnect: ui.autoconnect.checked
    };
    if (isStation()) applySettings(settings);
    else if (isTeacher()) send(SUBJECT.settings, settings, stationInRoom());
}
// ---------------------------------------------------------------------------
// Sandbox
const sandboxWindow = ()=>ui.sandbox.contentWindow;
// While the sandbox loads, messages wait here; it answers our `hello` with
// `ready` when it can take them.
let sandboxReady = false;
let sandboxQueue = [];
function postToSandbox(msg) {
    if (sandboxReady) sandboxWindow()?.postMessage(msg, "*");
    else sandboxQueue.push(msg);
}
// Only after onReady: edrys.js before edrys-Lite d7d17a1 trusted the origin of
// the first message this window got, whoever sent it, so the sandbox's answer
// must not come before edrys-Lite's. Kept for those versions.
function helloSandbox() {
    if (ready) sandboxWindow()?.postMessage({
        type: "hello"
    }, "*");
}
function onSandboxReady() {
    sandboxReady = true;
    const queue = sandboxQueue;
    sandboxQueue = [];
    queue.forEach(postToSandbox);
}
function sendHostInfo(connected) {
    postToSandbox({
        type: "hostinfo",
        data: JSON.stringify({
            connected
        })
    });
}
function sendToSandbox(msg) {
    if (!guiReceived) {
        guiReceived = true;
        replayMissing = false;
        render();
    }
    postToSandbox({
        type: "frame",
        data: msg
    });
    // `!!` reloads the sandbox: hold back what follows until it is ready again
    if (msg.startsWith("!!")) sandboxReady = false;
}
// load the sandbox again, empty
function resetSandbox() {
    guiReceived = false;
    sandboxReady = false;
    sandboxQueue = [];
    // keep the src as built (Parcel makes it absolute)
    ui.sandbox.src = ui.sandbox.src;
    render();
}
// ---------------------------------------------------------------------------
// Replay for joining peers (station)
let recording = {
    frames: [],
    size: 0,
    complete: true,
    values: new Map(),
    data: []
};
function clearRecording() {
    recording = {
        frames: [],
        size: 0,
        complete: true,
        values: new Map(),
        data: []
    };
}
function record(frame) {
    if (!isStation()) return;
    const head = frame.substring(0, 2);
    if (head === "!!") // the Arduino starts its GUI from scratch
    clearRecording();
    else if (head === "!g") recording.values.set(frame.substring(0, 4), frame);
    else if (head === "!d" || head === "!c" || !head.startsWith("!")) {
        // graph data, and frames for the sketch's own runners (`runner['vt']`):
        // usually a stream of values, so only the last ones are kept
        recording.data.push(frame);
        if (recording.data.length > REPLAY_DATA_FRAMES) recording.data.shift();
    } else if (recording.complete) {
        if (recording.size + frame.length > REPLAY_LIMIT) {
            recording.complete = false;
            recording.frames = [];
            recording.size = 0;
        } else {
            recording.frames.push(frame);
            recording.size += frame.length;
        }
    }
}
function replay() {
    const { complete, frames, values, data } = recording;
    return {
        complete,
        frames: complete ? [
            ...frames,
            ...values.values(),
            ...data
        ] : []
    };
}
// joining peer: show the station's GUI so far
function applyReplay(body) {
    resetSandbox();
    if (!body.complete) {
        replayMissing = true;
        render();
    } else body.frames.forEach(sendToSandbox);
}
// an action in a sandbox: our own (publish to the others) or another peer's
function receiveFromSandbox(msg, publish) {
    if (publish) send(SUBJECT.fromSandbox, msg);
    logger(1, JSON.stringify(msg));
    switch(msg?.type){
        case "raw":
            writeSerial(msg.data);
            break;
        case "frame":
            if (typeof msg.data !== "string") break;
            // the sketch may define its own frames, so anything goes to the Arduino …
            sendArrayBuffer(prepareSerialFrame(msg.data));
            // … but only control values (slider position, …) are mirrored to the
            // other sandboxes and kept for the replay: a peer must not be able to
            // put HTML or `!j` code into everyone's GUI
            if (msg.data.startsWith("!g")) {
                record(msg.data);
                if (!publish) sendToSandbox(msg.data);
            }
            break;
        case "resize":
            break;
        default:
            console.warn("unknown message type from the sandbox:", msg);
    }
}
function reloadSandbox() {
    resetSandbox();
    if (isStation()) clearRecording();
    if (port) {
        // the answer waits in the queue until the sandbox is ready
        sendArrayBuffer(prepareSerialFrame("!!"));
        sendHostInfo(true);
    }
}
// ---------------------------------------------------------------------------
// Framing
let receiverstatus = "no";
let stringReceived = "";
// bytes from the Arduino: on the station from the port, elsewhere relayed
function onReceiveCallback(bytes) {
    if (!bytes) return;
    if (isStation()) send(SUBJECT.receiveBuffer, bytes);
    if (logging >= 3) logger(3, new TextDecoder("latin1").decode(bytes));
    for (const c of bytes){
        if (receiverstatus == "in") {
            if (c == SOF) // lost a frame but go on with a new one
            stringReceived = "";
            else if (c == EOF) {
                logger(1, "rx Serial Frame: " + stringReceived);
                record(stringReceived);
                sendToSandbox(stringReceived);
                stringReceived = "";
                receiverstatus = "no";
            } else if (c == ESC) receiverstatus = "esc";
            else stringReceived += String.fromCharCode(c);
        } else if (receiverstatus == "esc") {
            stringReceived += String.fromCharCode(c ^ ESCMASK);
            receiverstatus = "in";
        } else if (c == SOF) {
            receiverstatus = "in";
            stringReceived = "";
        }
    }
}
// a frame for the Arduino
function prepareSerialFrame(str) {
    logger(1, "tx Serial Frame: " + str);
    const bytes = [
        SOF
    ];
    for(let i = 0; i < str.length; i++){
        const c = str.charCodeAt(i) & 0xff;
        if (c == SOF || c == EOF || c == ESC) bytes.push(ESC, c ^ ESCMASK);
        else bytes.push(c);
    }
    bytes.push(EOF);
    return new Uint8Array(bytes);
}
// a string sent byte by byte, without framing
function writeSerial(str) {
    sendArrayBuffer(Uint8Array.from(str, (c)=>c.charCodeAt(0) & 0xff));
}
// ---------------------------------------------------------------------------
// Serial port (station only)
async function sendArrayBuffer(bytes) {
    if (!isStation()) return;
    if (!port?.writable) {
        logger(2, "not sent");
        return;
    }
    try {
        writer ??= port.writable.getWriter();
        await writer.write(bytes);
    } catch (e) {
        console.warn("writing to the serial port failed:", e);
    }
}
async function readFromPort(p) {
    // after a recoverable error (framing, break) the port gets a new readable
    while(p.readable){
        reader = p.readable.getReader();
        let done = false;
        try {
            for(;;){
                const result = await reader.read();
                if (result.done) {
                    done = true;
                    break;
                }
                onReceiveCallback(result.value);
            }
        } catch (e) {
            console.warn("reading from the serial port failed:", e);
        } finally{
            reader.releaseLock();
            reader = null;
        }
        if (closing || port !== p) return;
        if (done) break;
    }
    onDeviceLost(p);
}
async function connect(interactive) {
    if (!serial) {
        setState({
            status: "error",
            error: "Web Serial is not available in this browser. Open the station in Chrome, Edge or Firefox 151+."
        });
        return;
    }
    if (port || state.status === "connecting") return;
    setState({
        status: "connecting",
        error: ""
    });
    try {
        // a port chosen before needs no picker (and the picker needs a click at the station)
        let p = state.autoconnect || !interactive ? (await serial.getPorts())[0] : null;
        if (!p) {
            if (!interactive) // auto-connect: a browser shows the port dialog only after a click
            throw new Error("no port chosen at the station yet. Click Connect at the station once and choose the Arduino");
            p = await serial.requestPort();
        }
        await p.open({
            baudRate: parseInt(state.baudrate)
        });
        port = p;
        const current = ++connection;
        p.addEventListener("disconnect", ()=>onDeviceLost(p));
        readLoop = readFromPort(p);
        setState({
            connected: true,
            status: "connected",
            error: ""
        });
        setTimeout(()=>{
            if (port !== p || connection !== current) return;
            clearRecording();
            sendArrayBuffer(prepareSerialFrame("!!"));
            sendHostInfo(true);
        }, ARDUINO_RESET_DELAY);
    } catch (e) {
        console.warn("could not connect:", e);
        setState({
            connected: false,
            status: "error",
            error: `Could not connect: ${e.message}`
        });
    }
}
async function closePort() {
    const p = port;
    if (!p) return;
    closing = true;
    port = null;
    sendHostInfo(false);
    try {
        await reader?.cancel();
    } catch (e) {}
    await readLoop?.catch(()=>{});
    try {
        writer?.releaseLock();
    } catch (e) {}
    writer = null;
    try {
        await p.close();
    } catch (e) {
        console.warn("closing the serial port failed:", e);
    }
    closing = false;
}
async function disconnect() {
    await closePort();
    setState({
        connected: false,
        status: "idle",
        error: ""
    });
}
async function onDeviceLost(p) {
    if (port !== p) return;
    await closePort();
    setState({
        connected: false,
        status: "lost",
        error: state.autoconnect ? "The Arduino was disconnected. It reconnects when it is plugged in again." : "The Arduino was disconnected."
    });
}
function onConnectClicked() {
    if (isTeacher()) send(SUBJECT.connect, null, stationInRoom());
    else if (!isStation()) return;
    else if (state.connected) disconnect();
    else connect(true);
}
// station (and teachers through it): ask the Arduino for its GUI again, for
// everyone; students: load the station's GUI again, only for themselves
function onReloadClicked() {
    if (isStation()) reloadSandbox();
    else if (isTeacher()) send(SUBJECT.reload, null, stationInRoom());
    else {
        askedStation = undefined;
        requestState();
    }
}
// ---------------------------------------------------------------------------
// Edrys
Edrys.onReady(()=>{
    ready = true;
    (0, _i18N.translatePage)();
    Edrys.onLanguage?.(()=>{
        (0, _i18N.translatePage)();
        render();
    });
    // the sandbox has most likely loaded by now
    helloSandbox();
    if (isStation()) {
        loadSettings();
        setState({});
        if (!serial) connect(true) // reports that Web Serial is missing
        ;
        else {
            if (state.autoconnect) connect(false);
            // auto-connect when the Arduino is plugged in again
            serial.addEventListener("connect", ()=>{
                if (state.autoconnect && !port) connect(false);
            });
        }
    } else {
        render();
        requestState();
    }
});
// the station may join or leave the room; when we see it (again), ask it for
// its state: it may not have been visible yet when we were ready
Edrys.onUpdate(()=>{
    if (!isStation()) {
        if (!stationInRoom()) askedStation = undefined;
        requestState();
    }
    render();
});
// body comes from other peers in several shapes; each branch checks it
Edrys.onMessage(({ from, subject, body })=>{
    // edrys delivers our own messages back to us, we have handled them already
    if (from === Edrys.username) return;
    const fromStation = roleOf(from) === "station";
    if (isStation()) {
        switch(subject){
            case SUBJECT.init:
                send(SUBJECT.update, state, from);
                send(SUBJECT.replay, replay(), from);
                break;
            case SUBJECT.fromSandbox:
                receiveFromSandbox(body, false);
                break;
        }
        // a teacher's clicks, carried out here; anyone else's are ignored
        if (roleOf(from) !== "teacher") return;
        switch(subject){
            case SUBJECT.connect:
                if (state.connected) disconnect();
                else connect(false) // no port dialog: it needs a click at the station
                ;
                break;
            case SUBJECT.reload:
                reloadSandbox();
                break;
            case SUBJECT.settings:
                applySettings(body);
                break;
        }
        return;
    }
    switch(subject){
        case SUBJECT.update:
            if (fromStation && body) {
                state = {
                    ...state,
                    ...body
                };
                render();
            }
            break;
        case SUBJECT.replay:
            if (fromStation && body && Array.isArray(body.frames)) applyReplay(body);
            break;
        case SUBJECT.receiveBuffer:
            // device output runs as HTML/JS in the sandbox: accept it only from the station
            if (fromStation && body instanceof Uint8Array) onReceiveCallback(body);
            break;
        case SUBJECT.fromSandbox:
            receiveFromSandbox(body, false);
            break;
    }
});
// ---------------------------------------------------------------------------
ui.connect.addEventListener("click", onConnectClicked);
ui.reload.addEventListener("click", onReloadClicked);
ui.baudrate.addEventListener("change", onSettingsChanged);
ui.autoconnect.addEventListener("change", onSettingsChanged);
window.addEventListener("message", (event)=>{
    if (event.source !== sandboxWindow()) return;
    if (event.data?.type === "ready") onSandboxReady();
    else receiveFromSandbox(event.data, true);
});
// every (re)load of the sandbox, also its own on `!!`
ui.sandbox.addEventListener("load", helloSandbox);
render();

},{"./i18n":"a6Pm6"}],"a6Pm6":[function(require,module,exports) {
var parcelHelpers = require("@parcel/transformer-js/src/esmodule-helpers.js");
parcelHelpers.defineInteropFlag(exports);
parcelHelpers.export(exports, "t", ()=>t);
// Fills every element marked data-i18n (text) or data-i18n-title (title).
parcelHelpers.export(exports, "translatePage", ()=>translatePage);
// The module's own texts in the classroom's languages; Edrys.language picks
// one, English when it or a text is missing. The station's error (state.error)
// is shared with every peer, so it stays in the station's words.
const TEXTS = {
    en: {
        loading: "loading\u2026",
        noStation: "no station",
        connected: "connected \xb7 {baud} baud",
        connecting: "connecting\u2026",
        lost: "device lost",
        notConnected: "not connected",
        badgeTitle: "State of the Arduino",
        openAsStation: "Open this room as a station to connect an Arduino.",
        autoconnect: "auto-connect",
        baud: "baud",
        connect: "Connect",
        disconnect: "Disconnect",
        reload: "Reload",
        reloadArduino: "Ask the Arduino for its GUI again",
        reloadStation: "Load the GUI again from the station",
        gui: "GUI of the Arduino",
        tooLarge: "The GUI of the Arduino is too large to be sent to you. It shows up when the station reloads it.",
        waitingGui: "Waiting for the GUI of the Arduino\u2026",
        connectToShow: "Connect an Arduino to show its GUI.",
        waitingStation: "Waiting for the station to connect an Arduino\u2026"
    },
    de: {
        loading: "wird geladen\u2026",
        noStation: "keine Station",
        connected: "verbunden \xb7 {baud} Baud",
        connecting: "verbinde\u2026",
        lost: "Ger\xe4t getrennt",
        notConnected: "nicht verbunden",
        badgeTitle: "Zustand des Arduino",
        openAsStation: "\xd6ffne diesen Raum als Station, um einen Arduino zu verbinden.",
        autoconnect: "automatisch verbinden",
        baud: "Baud",
        connect: "Verbinden",
        disconnect: "Trennen",
        reload: "Neu laden",
        reloadArduino: "Den Arduino erneut nach seiner Oberfl\xe4che fragen",
        reloadStation: "Die Oberfl\xe4che erneut von der Station laden",
        gui: "Oberfl\xe4che des Arduino",
        tooLarge: "Die Oberfl\xe4che des Arduino ist zu gro\xdf, um sie dir zu senden. Sie erscheint, wenn die Station sie neu l\xe4dt.",
        waitingGui: "Warte auf die Oberfl\xe4che des Arduino\u2026",
        connectToShow: "Verbinde einen Arduino, um seine Oberfl\xe4che zu zeigen.",
        waitingStation: "Warte, bis die Station einen Arduino verbindet\u2026"
    },
    uk: {
        loading: "\u0437\u0430\u0432\u0430\u043D\u0442\u0430\u0436\u0435\u043D\u043D\u044F\u2026",
        noStation: "\u043D\u0435\u043C\u0430\u0454 \u0441\u0442\u0430\u043D\u0446\u0456\u0457",
        connected: "\u043F\u0456\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u043E \xb7 {baud} \u0431\u043E\u0434",
        connecting: "\u043F\u0456\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u043D\u044F\u2026",
        lost: "\u043F\u0440\u0438\u0441\u0442\u0440\u0456\u0439 \u0432\u0456\u0434\u2019\u0454\u0434\u043D\u0430\u043D\u043E",
        notConnected: "\u043D\u0435 \u043F\u0456\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u043E",
        badgeTitle: "\u0421\u0442\u0430\u043D Arduino",
        openAsStation: "\u0412\u0456\u0434\u043A\u0440\u0438\u0439\u0442\u0435 \u0446\u044E \u043A\u0456\u043C\u043D\u0430\u0442\u0443 \u044F\u043A \u0441\u0442\u0430\u043D\u0446\u0456\u044E, \u0449\u043E\u0431 \u043F\u0456\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u0438 Arduino.",
        autoconnect: "\u0430\u0432\u0442\u043E\u043F\u0456\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u043D\u044F",
        baud: "\u0431\u043E\u0434",
        connect: "\u041F\u0456\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u0438",
        disconnect: "\u0412\u0456\u0434\u2019\u0454\u0434\u043D\u0430\u0442\u0438",
        reload: "\u041F\u0435\u0440\u0435\u0437\u0430\u0432\u0430\u043D\u0442\u0430\u0436\u0438\u0442\u0438",
        reloadArduino: "\u0417\u043D\u043E\u0432\u0443 \u0437\u0430\u043F\u0440\u043E\u0441\u0438\u0442\u0438 \u0456\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441 \u0432 Arduino",
        reloadStation: "\u0417\u043D\u043E\u0432\u0443 \u0437\u0430\u0432\u0430\u043D\u0442\u0430\u0436\u0438\u0442\u0438 \u0456\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441 \u0437\u0456 \u0441\u0442\u0430\u043D\u0446\u0456\u0457",
        gui: "\u0406\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441 Arduino",
        tooLarge: "\u0406\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441 Arduino \u0437\u0430\u0432\u0435\u043B\u0438\u043A\u0438\u0439, \u0449\u043E\u0431 \u043D\u0430\u0434\u0456\u0441\u043B\u0430\u0442\u0438 \u0439\u043E\u0433\u043E \u0432\u0430\u043C. \u0412\u0456\u043D \u0437\u2019\u044F\u0432\u0438\u0442\u044C\u0441\u044F, \u043A\u043E\u043B\u0438 \u0441\u0442\u0430\u043D\u0446\u0456\u044F \u0439\u043E\u0433\u043E \u043F\u0435\u0440\u0435\u0437\u0430\u0432\u0430\u043D\u0442\u0430\u0436\u0438\u0442\u044C.",
        waitingGui: "\u041E\u0447\u0456\u043A\u0443\u0432\u0430\u043D\u043D\u044F \u0456\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u0443 Arduino\u2026",
        connectToShow: "\u041F\u0456\u0434\u043A\u043B\u044E\u0447\u0456\u0442\u044C Arduino, \u0449\u043E\u0431 \u043F\u043E\u043A\u0430\u0437\u0430\u0442\u0438 \u0439\u043E\u0433\u043E \u0456\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441.",
        waitingStation: "\u041E\u0447\u0456\u043A\u0443\u0432\u0430\u043D\u043D\u044F, \u043F\u043E\u043A\u0438 \u0441\u0442\u0430\u043D\u0446\u0456\u044F \u043F\u0456\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u044C Arduino\u2026"
    },
    ar: {
        loading: "\u062C\u0627\u0631\u064D \u0627\u0644\u062A\u062D\u0645\u064A\u0644\u2026",
        noStation: "\u0644\u0627 \u062A\u0648\u062C\u062F \u0645\u062D\u0637\u0629",
        connected: "\u0645\u062A\u0635\u0644 \xb7 {baud} \u0628\u0627\u0648\u062F",
        connecting: "\u062C\u0627\u0631\u064D \u0627\u0644\u0627\u062A\u0635\u0627\u0644\u2026",
        lost: "\u0627\u0646\u0642\u0637\u0639 \u0627\u0644\u062C\u0647\u0627\u0632",
        notConnected: "\u063A\u064A\u0631 \u0645\u062A\u0635\u0644",
        badgeTitle: "\u062D\u0627\u0644\u0629 Arduino",
        openAsStation: "\u0627\u0641\u062A\u062D \u0647\u0630\u0647 \u0627\u0644\u063A\u0631\u0641\u0629 \u0643\u0645\u062D\u0637\u0629 \u0644\u062A\u0648\u0635\u064A\u0644 Arduino.",
        autoconnect: "\u0627\u062A\u0635\u0627\u0644 \u062A\u0644\u0642\u0627\u0626\u064A",
        baud: "\u0628\u0627\u0648\u062F",
        connect: "\u0627\u062A\u0635\u0627\u0644",
        disconnect: "\u0642\u0637\u0639 \u0627\u0644\u0627\u062A\u0635\u0627\u0644",
        reload: "\u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u062A\u062D\u0645\u064A\u0644",
        reloadArduino: "\u0627\u0637\u0644\u0628 \u0648\u0627\u062C\u0647\u0629 Arduino \u0645\u0631\u0629 \u0623\u062E\u0631\u0649",
        reloadStation: "\u062D\u0645\u0651\u0644 \u0627\u0644\u0648\u0627\u062C\u0647\u0629 \u0645\u0646 \u0627\u0644\u0645\u062D\u0637\u0629 \u0645\u0631\u0629 \u0623\u062E\u0631\u0649",
        gui: "\u0648\u0627\u062C\u0647\u0629 Arduino",
        tooLarge: "\u0648\u0627\u062C\u0647\u0629 Arduino \u0623\u0643\u0628\u0631 \u0645\u0646 \u0623\u0646 \u062A\u064F\u0631\u0633\u0644 \u0625\u0644\u064A\u0643. \u0633\u062A\u0638\u0647\u0631 \u0639\u0646\u062F\u0645\u0627 \u062A\u0639\u064A\u062F \u0627\u0644\u0645\u062D\u0637\u0629 \u062A\u062D\u0645\u064A\u0644\u0647\u0627.",
        waitingGui: "\u0641\u064A \u0627\u0646\u062A\u0638\u0627\u0631 \u0648\u0627\u062C\u0647\u0629 Arduino\u2026",
        connectToShow: "\u0648\u0635\u0651\u0644 Arduino \u0644\u0639\u0631\u0636 \u0648\u0627\u062C\u0647\u062A\u0647.",
        waitingStation: "\u0641\u064A \u0627\u0646\u062A\u0638\u0627\u0631 \u0623\u0646 \u062A\u0648\u0635\u0651\u0644 \u0627\u0644\u0645\u062D\u0637\u0629 Arduino\u2026"
    },
    es: {
        loading: "cargando\u2026",
        noStation: "sin estaci\xf3n",
        connected: "conectado \xb7 {baud} baudios",
        connecting: "conectando\u2026",
        lost: "dispositivo perdido",
        notConnected: "no conectado",
        badgeTitle: "Estado del Arduino",
        openAsStation: "Abre esta sala como estaci\xf3n para conectar un Arduino.",
        autoconnect: "conexi\xf3n autom\xe1tica",
        baud: "baudios",
        connect: "Conectar",
        disconnect: "Desconectar",
        reload: "Recargar",
        reloadArduino: "Pedir de nuevo la interfaz al Arduino",
        reloadStation: "Cargar de nuevo la interfaz desde la estaci\xf3n",
        gui: "Interfaz del Arduino",
        tooLarge: "La interfaz del Arduino es demasiado grande para envi\xe1rtela. Aparece cuando la estaci\xf3n la recarga.",
        waitingGui: "Esperando la interfaz del Arduino\u2026",
        connectToShow: "Conecta un Arduino para mostrar su interfaz.",
        waitingStation: "Esperando a que la estaci\xf3n conecte un Arduino\u2026"
    }
};
function t(key, vars = {}) {
    const texts = TEXTS[(Edrys.language || "en").split("-")[0]] || TEXTS.en;
    return (texts[key] || TEXTS.en[key] || key).replace(/\{(\w+)\}/g, (_, name)=>vars[name] ?? "");
}
// every language has every key
for (const lang of Object.keys(TEXTS))for (const key of Object.keys(TEXTS.en))console.assert(!!TEXTS[lang][key], `i18n: ${lang}.${key} missing`);
function translatePage() {
    for (const el of document.querySelectorAll("[data-i18n]"))el.textContent = t(el.dataset.i18n);
    for (const el of document.querySelectorAll("[data-i18n-title]"))el.title = t(el.dataset.i18nTitle);
}

},{"@parcel/transformer-js/src/esmodule-helpers.js":"gkKU3"}],"gkKU3":[function(require,module,exports) {
exports.interopDefault = function(a) {
    return a && a.__esModule ? a : {
        default: a
    };
};
exports.defineInteropFlag = function(a) {
    Object.defineProperty(a, "__esModule", {
        value: true
    });
};
exports.exportAll = function(source, dest) {
    Object.keys(source).forEach(function(key) {
        if (key === "default" || key === "__esModule" || Object.prototype.hasOwnProperty.call(dest, key)) return;
        Object.defineProperty(dest, key, {
            enumerable: true,
            get: function() {
                return source[key];
            }
        });
    });
    return dest;
};
exports.export = function(dest, destName, get) {
    Object.defineProperty(dest, destName, {
        enumerable: true,
        get: get
    });
};

},{}]},["h7u1C"], "h7u1C", "parcelRequire06a4")

//# sourceMappingURL=index.afd88010.js.map
