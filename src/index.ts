// The station connects the Arduino via Web Serial and relays its output to
// every peer in the room; each peer renders the Arduino's GUI in its own
// sandbox, and actions in any sandbox are written to the Arduino by the
// station. The station and teachers control the connection (a teacher's
// clicks are carried out by the station); students see its state.

declare const Edrys: any

// message subjects (all peers run this module, so they only need to agree
// with themselves)
const SUBJECT = {
  init: 'init', // a peer wants the station's state and GUI
  update: 'update', // station -> all: its state
  // teacher -> station; the station checks the sender's role
  connect: 'connect', // connect or disconnect
  reload: 'reload', // ask the Arduino for its GUI again
  settings: 'settings', // { baudrate, autoconnect }
  receiveBuffer: 'receive-buffer', // station -> all: bytes from the Arduino
  fromSandbox: 'receivedFromSandbox', // an action in a peer's sandbox
  replay: 'replay', // station -> a joining peer: the GUI frames so far
}

const BAUD_RATES = ['110', '300', '1200', '2400', '4800', '9600', '19200', '38400', '57600', '115200']
const DEFAULTS = { baudrate: '9600', autoconnect: false }

// most Arduinos reset when the port opens; give the bootloader time before
// asking the sketch for its GUI
const ARDUINO_RESET_DELAY = 2000
// what the station keeps to replay the GUI to a joining peer: page-building
// frames up to this many characters (more: the station has to Reload),
// the last value of each control, and the last data frames (graphs, and the
// sketch's own runners)
const REPLAY_LIMIT = 256 * 1024
const REPLAY_DATA_FRAMES = 1000

// teletype framing with escaping (ArduinoView/Frameiterator.h)
const SOF = 0x01
const EOF = 0x04
const ESC = 0x10
const ESCMASK = 0x40

type Status = 'idle' | 'connecting' | 'connected' | 'lost' | 'error'

// the station's state, mirrored on every peer
let state = {
  baudrate: DEFAULTS.baudrate,
  autoconnect: DEFAULTS.autoconnect,
  connected: false,
  status: 'idle' as Status,
  error: '',
}

let ready = false
let guiReceived = false
// the station's GUI was too large to replay to us
let replayMissing = false

const serial = (navigator as Navigator & { serial?: any }).serial
let port: any = null
let reader: any = null
let writer: any = null
let readLoop: Promise<void> | null = null
let closing = false
// counts connections: the same port object comes back on every connect, so
// it cannot tell a timer from an earlier connection apart
let connection = 0

// logging level: how much of the traffic is logged to the console (0 = none)
const logging = 0
function logger(lvl: number, msg: string) {
  if (logging >= lvl) console.log(msg)
}

// ---------------------------------------------------------------------------
// The module's own texts in the classroom's languages; Edrys.language picks
// one, English when it or a text is missing. The station's error (state.error)
// is shared with every peer, so it stays in the station's words.

const TEXTS: Record<string, Record<string, string>> = {
  en: {
    loading: 'loading…',
    noStation: 'no station',
    connected: 'connected · {baud} baud',
    connecting: 'connecting…',
    lost: 'device lost',
    notConnected: 'not connected',
    badgeTitle: 'State of the Arduino',
    openAsStation: 'Open this room as a station to connect an Arduino.',
    autoconnect: 'auto-connect',
    baud: 'baud',
    connect: 'Connect',
    disconnect: 'Disconnect',
    reload: 'Reload',
    reloadArduino: 'Ask the Arduino for its GUI again',
    reloadStation: 'Load the GUI again from the station',
    gui: 'GUI of the Arduino',
    tooLarge: 'The GUI of the Arduino is too large to be sent to you. It shows up when the station reloads it.',
    waitingGui: 'Waiting for the GUI of the Arduino…',
    connectToShow: 'Connect an Arduino to show its GUI.',
    waitingStation: 'Waiting for the station to connect an Arduino…',
  },
  de: {
    loading: 'wird geladen…',
    noStation: 'keine Station',
    connected: 'verbunden · {baud} Baud',
    connecting: 'verbinde…',
    lost: 'Gerät getrennt',
    notConnected: 'nicht verbunden',
    badgeTitle: 'Zustand des Arduino',
    openAsStation: 'Öffne diesen Raum als Station, um einen Arduino zu verbinden.',
    autoconnect: 'automatisch verbinden',
    baud: 'Baud',
    connect: 'Verbinden',
    disconnect: 'Trennen',
    reload: 'Neu laden',
    reloadArduino: 'Den Arduino erneut nach seiner Oberfläche fragen',
    reloadStation: 'Die Oberfläche erneut von der Station laden',
    gui: 'Oberfläche des Arduino',
    tooLarge: 'Die Oberfläche des Arduino ist zu groß, um sie dir zu senden. Sie erscheint, wenn die Station sie neu lädt.',
    waitingGui: 'Warte auf die Oberfläche des Arduino…',
    connectToShow: 'Verbinde einen Arduino, um seine Oberfläche zu zeigen.',
    waitingStation: 'Warte, bis die Station einen Arduino verbindet…',
  },
  uk: {
    loading: 'завантаження…',
    noStation: 'немає станції',
    connected: 'підключено · {baud} бод',
    connecting: 'підключення…',
    lost: 'пристрій від’єднано',
    notConnected: 'не підключено',
    badgeTitle: 'Стан Arduino',
    openAsStation: 'Відкрийте цю кімнату як станцію, щоб підключити Arduino.',
    autoconnect: 'автопідключення',
    baud: 'бод',
    connect: 'Підключити',
    disconnect: 'Від’єднати',
    reload: 'Перезавантажити',
    reloadArduino: 'Знову запросити інтерфейс в Arduino',
    reloadStation: 'Знову завантажити інтерфейс зі станції',
    gui: 'Інтерфейс Arduino',
    tooLarge: 'Інтерфейс Arduino завеликий, щоб надіслати його вам. Він з’явиться, коли станція його перезавантажить.',
    waitingGui: 'Очікування інтерфейсу Arduino…',
    connectToShow: 'Підключіть Arduino, щоб показати його інтерфейс.',
    waitingStation: 'Очікування, поки станція підключить Arduino…',
  },
  ar: {
    loading: 'جارٍ التحميل…',
    noStation: 'لا توجد محطة',
    connected: 'متصل · {baud} باود',
    connecting: 'جارٍ الاتصال…',
    lost: 'انقطع الجهاز',
    notConnected: 'غير متصل',
    badgeTitle: 'حالة Arduino',
    openAsStation: 'افتح هذه الغرفة كمحطة لتوصيل Arduino.',
    autoconnect: 'اتصال تلقائي',
    baud: 'باود',
    connect: 'اتصال',
    disconnect: 'قطع الاتصال',
    reload: 'إعادة التحميل',
    reloadArduino: 'اطلب واجهة Arduino مرة أخرى',
    reloadStation: 'حمّل الواجهة من المحطة مرة أخرى',
    gui: 'واجهة Arduino',
    tooLarge: 'واجهة Arduino أكبر من أن تُرسل إليك. ستظهر عندما تعيد المحطة تحميلها.',
    waitingGui: 'في انتظار واجهة Arduino…',
    connectToShow: 'وصّل Arduino لعرض واجهته.',
    waitingStation: 'في انتظار أن توصّل المحطة Arduino…',
  },
  es: {
    loading: 'cargando…',
    noStation: 'sin estación',
    connected: 'conectado · {baud} baudios',
    connecting: 'conectando…',
    lost: 'dispositivo perdido',
    notConnected: 'no conectado',
    badgeTitle: 'Estado del Arduino',
    openAsStation: 'Abre esta sala como estación para conectar un Arduino.',
    autoconnect: 'conexión automática',
    baud: 'baudios',
    connect: 'Conectar',
    disconnect: 'Desconectar',
    reload: 'Recargar',
    reloadArduino: 'Pedir de nuevo la interfaz al Arduino',
    reloadStation: 'Cargar de nuevo la interfaz desde la estación',
    gui: 'Interfaz del Arduino',
    tooLarge: 'La interfaz del Arduino es demasiado grande para enviártela. Aparece cuando la estación la recarga.',
    waitingGui: 'Esperando la interfaz del Arduino…',
    connectToShow: 'Conecta un Arduino para mostrar su interfaz.',
    waitingStation: 'Esperando a que la estación conecte un Arduino…',
  },
}

function t(key: string, vars: Record<string, string> = {}) {
  const texts = TEXTS[(Edrys.language || 'en').split('-')[0]] || TEXTS.en
  return (texts[key] || TEXTS.en[key]).replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? '')
}

// every language has every key
for (const lang of Object.keys(TEXTS)) {
  for (const key of Object.keys(TEXTS.en)) console.assert(!!TEXTS[lang][key], `i18n: ${lang}.${key} missing`)
}

// Fills every element marked data-i18n (text) or data-i18n-title (title).
function translatePage() {
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = t(el.dataset.i18n!)
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle!)
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const ui = {
  badge: $('badge'),
  message: $('message'),
  stationControls: $('station-controls'),
  autoconnect: $<HTMLInputElement>('autoconnect'),
  baudrate: $<HTMLSelectElement>('baudrate'),
  connect: $<HTMLButtonElement>('connect'),
  connectLabel: $('connect-label'),
  reload: $<HTMLButtonElement>('reload'),
  sandbox: $<HTMLIFrameElement>('sandbox'),
  placeholder: $('placeholder'),
}

const isStation = () => Edrys.role === 'station'
const isTeacher = () => Edrys.role === 'teacher'
// messages are signed, so the sender's role holds
const roleOf = (from: string) => Edrys.liveClass?.users?.[from]?.role

// the id of the station in our room, if there is one
function stationInRoom(): string | undefined {
  const room = Edrys.liveUser?.room
  const users = Object.entries(Edrys.liveClass?.users || {})
  return users.find(([, user]: [string, any]) => user?.role === 'station' && user?.room === room)?.[0]
}
// the station we asked for its state
let askedStation: string | undefined

// student: ask the station in the room for its state, once per station
function requestState() {
  const station = stationInRoom()
  if (!station || station === askedStation) return
  askedStation = station
  send(SUBJECT.init, null, station)
}

function send(subject: string, body: any = null, user?: string) {
  if (ready) Edrys.sendMessage(subject, body, user)
}

// ---------------------------------------------------------------------------
// State and rendering

function render() {
  const station = isStation()
  const present = station || stationInRoom()
  const busy = state.status === 'connecting'

  // text and edrys-pill kind
  let badge: [string, string]
  if (!ready) badge = [t('loading'), '']
  else if (!present) badge = [t('noStation'), '']
  else if (state.connected) badge = [t('connected', { baud: state.baudrate }), 'ok']
  else if (state.status === 'connecting') badge = [t('connecting'), 'warn']
  else if (state.status === 'lost') badge = [t('lost'), 'error']
  else badge = [t('notConnected'), '']
  ui.badge.textContent = badge[0]
  ui.badge.className = 'edrys-pill ' + badge[1]

  ui.message.textContent = ready && !present ? t('openAsStation') : state.error

  // students see the state, the station and teachers control it
  const controls = station || isTeacher()
  ui.stationControls.hidden = !(ready && controls)
  ui.baudrate.value = state.baudrate
  ui.autoconnect.checked = state.autoconnect
  ui.connectLabel.textContent = t(state.connected ? 'disconnect' : 'connect')
  ui.connect.disabled = !present || busy
  ui.baudrate.disabled = ui.autoconnect.disabled = !present || busy || state.connected

  ui.reload.disabled = !ready || !present
  ui.reload.title = t(controls ? 'reloadArduino' : 'reloadStation')

  ui.placeholder.hidden = guiReceived
  ui.placeholder.textContent = !ready
    ? ''
    : replayMissing
      ? t('tooLarge')
      : state.connected
      ? t('waitingGui')
      : station
        ? t('connectToShow')
        : t('waitingStation')
}

// station: change the state and tell everyone
function setState(patch: Partial<typeof state>) {
  state = { ...state, ...patch }
  render()
  if (isStation()) send(SUBJECT.update, state)
}

// station: baud rate and auto-connect from the teacher's config, else the
// station's last choice, else the defaults
function loadSettings() {
  const config = Edrys.module?.stationConfig
  const cfg = config && typeof config === 'object' ? config : {}

  let saved: string | null = null
  try {
    saved = Edrys.getItem('baudrate')
  } catch (e) {}

  const baudrate = [String(cfg.baudrate ?? ''), saved].find((b) => b && BAUD_RATES.includes(b))
  let autoconnect = cfg.autoconnect === true
  try {
    autoconnect ||= Edrys.getItem('autoconnect') === 'true'
  } catch (e) {}

  state = { ...state, baudrate: baudrate || DEFAULTS.baudrate, autoconnect }
}

function saveSettings() {
  try {
    Edrys.setItem('baudrate', state.baudrate)
    Edrys.setItem('autoconnect', String(state.autoconnect))
  } catch (e) {
    console.warn('could not save the settings:', e)
  }
}

// station: settings from its own controls or from a teacher
function applySettings(body: any) {
  if (state.connected || state.status === 'connecting' || !body) return
  const baudrate = BAUD_RATES.includes(String(body.baudrate)) ? String(body.baudrate) : state.baudrate
  setState({ baudrate, autoconnect: body.autoconnect === true })
  saveSettings()
}

function onSettingsChanged() {
  const settings = { baudrate: ui.baudrate.value, autoconnect: ui.autoconnect.checked }
  if (isStation()) applySettings(settings)
  else if (isTeacher()) send(SUBJECT.settings, settings, stationInRoom())
}

// ---------------------------------------------------------------------------
// Sandbox

const sandboxWindow = () => ui.sandbox.contentWindow

// While the sandbox loads, messages wait here; it answers our `hello` with
// `ready` when it can take them.
let sandboxReady = false
let sandboxQueue: object[] = []

function postToSandbox(msg: object) {
  if (sandboxReady) sandboxWindow()?.postMessage(msg, '*')
  else sandboxQueue.push(msg)
}

// Only after onReady: edrys.js before edrys-Lite d7d17a1 trusted the origin of
// the first message this window got, whoever sent it, so the sandbox's answer
// must not come before edrys-Lite's. Kept for those versions.
function helloSandbox() {
  if (ready) sandboxWindow()?.postMessage({ type: 'hello' }, '*')
}

function onSandboxReady() {
  sandboxReady = true
  const queue = sandboxQueue
  sandboxQueue = []
  queue.forEach(postToSandbox)
}

function sendHostInfo(connected: boolean) {
  postToSandbox({ type: 'hostinfo', data: JSON.stringify({ connected }) })
}

function sendToSandbox(msg: string) {
  if (!guiReceived) {
    guiReceived = true
    replayMissing = false
    render()
  }
  postToSandbox({ type: 'frame', data: msg })
  // `!!` reloads the sandbox: hold back what follows until it is ready again
  if (msg.startsWith('!!')) sandboxReady = false
}

// load the sandbox again, empty
function resetSandbox() {
  guiReceived = false
  sandboxReady = false
  sandboxQueue = []
  // keep the src as built (Parcel makes it absolute)
  ui.sandbox.src = ui.sandbox.src
  render()
}

// ---------------------------------------------------------------------------
// Replay for joining peers (station)

let recording = {
  frames: [] as string[], // page-building frames, in order
  size: 0,
  complete: true,
  values: new Map<string, string>(), // last `!g` frame per control
  data: [] as string[], // last data frames (graphs, the sketch's own runners)
}

function clearRecording() {
  recording = { frames: [], size: 0, complete: true, values: new Map(), data: [] }
}

function record(frame: string) {
  if (!isStation()) return
  const head = frame.substring(0, 2)
  if (head === '!!') {
    // the Arduino starts its GUI from scratch
    clearRecording()
  } else if (head === '!g') {
    recording.values.set(frame.substring(0, 4), frame)
  } else if (head === '!d' || head === '!c' || !head.startsWith('!')) {
    // graph data, and frames for the sketch's own runners (`runner['vt']`):
    // usually a stream of values, so only the last ones are kept
    recording.data.push(frame)
    if (recording.data.length > REPLAY_DATA_FRAMES) recording.data.shift()
  } else if (recording.complete) {
    if (recording.size + frame.length > REPLAY_LIMIT) {
      recording.complete = false
      recording.frames = []
      recording.size = 0
    } else {
      recording.frames.push(frame)
      recording.size += frame.length
    }
  }
}

function replay() {
  const { complete, frames, values, data } = recording
  return { complete, frames: complete ? [...frames, ...values.values(), ...data] : [] }
}

// joining peer: show the station's GUI so far
function applyReplay(body: { complete: boolean; frames: string[] }) {
  resetSandbox()
  if (!body.complete) {
    replayMissing = true
    render()
  } else {
    body.frames.forEach(sendToSandbox)
  }
}

// an action in a sandbox: our own (publish to the others) or another peer's
function receiveFromSandbox(msg: { type: string; data: any }, publish: boolean) {
  if (publish) send(SUBJECT.fromSandbox, msg)

  logger(1, JSON.stringify(msg))

  switch (msg?.type) {
    case 'raw':
      writeSerial(msg.data)
      break
    case 'frame': {
      if (typeof msg.data !== 'string') break
      // the sketch may define its own frames, so anything goes to the Arduino …
      sendArrayBuffer(prepareSerialFrame(msg.data))
      // … but only control values (slider position, …) are mirrored to the
      // other sandboxes and kept for the replay: a peer must not be able to
      // put HTML or `!j` code into everyone's GUI
      if (msg.data.startsWith('!g')) {
        record(msg.data)
        if (!publish) sendToSandbox(msg.data)
      }
      break
    }
    case 'resize':
      // `sendresize()` from the desktop Arduinoview: an iframe cannot resize
      // itself, the GUI scrolls instead
      break
    default:
      console.warn('unknown message type from the sandbox:', msg)
  }
}

function reloadSandbox() {
  resetSandbox()
  if (isStation()) clearRecording()

  if (port) {
    // the answer waits in the queue until the sandbox is ready
    sendArrayBuffer(prepareSerialFrame('!!'))
    sendHostInfo(true)
  }
}

// ---------------------------------------------------------------------------
// Framing

let receiverstatus: 'no' | 'in' | 'esc' = 'no'
let stringReceived = ''

// bytes from the Arduino: on the station from the port, elsewhere relayed
function onReceiveCallback(bytes: Uint8Array) {
  if (!bytes) return

  if (isStation()) send(SUBJECT.receiveBuffer, bytes)

  if (logging >= 3) logger(3, new TextDecoder('latin1').decode(bytes))

  for (const c of bytes) {
    if (receiverstatus == 'in') {
      if (c == SOF) {
        // lost a frame but go on with a new one
        stringReceived = ''
      } else if (c == EOF) {
        logger(1, 'rx Serial Frame: ' + stringReceived)
        record(stringReceived)
        sendToSandbox(stringReceived)
        stringReceived = ''
        receiverstatus = 'no'
      } else if (c == ESC) {
        receiverstatus = 'esc'
      } else {
        stringReceived += String.fromCharCode(c)
      }
    } else if (receiverstatus == 'esc') {
      stringReceived += String.fromCharCode(c ^ ESCMASK)
      receiverstatus = 'in'
    } else if (c == SOF) {
      receiverstatus = 'in'
      stringReceived = ''
    }
  }
}

// a frame for the Arduino
function prepareSerialFrame(str: string) {
  logger(1, 'tx Serial Frame: ' + str)
  const bytes = [SOF]
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i) & 0xff
    if (c == SOF || c == EOF || c == ESC) {
      bytes.push(ESC, c ^ ESCMASK)
    } else {
      bytes.push(c)
    }
  }
  bytes.push(EOF)
  return new Uint8Array(bytes)
}

// a string sent byte by byte, without framing
function writeSerial(str: string) {
  sendArrayBuffer(Uint8Array.from(str, (c) => c.charCodeAt(0) & 0xff))
}

// ---------------------------------------------------------------------------
// Serial port (station only)

async function sendArrayBuffer(bytes: Uint8Array) {
  if (!isStation()) return
  if (!port?.writable) {
    logger(2, 'not sent')
    return
  }
  try {
    writer ??= port.writable.getWriter()
    await writer.write(bytes)
  } catch (e) {
    console.warn('writing to the serial port failed:', e)
  }
}

async function readFromPort(p: any) {
  // after a recoverable error (framing, break) the port gets a new readable
  while (p.readable) {
    reader = p.readable.getReader()
    let done = false
    try {
      for (;;) {
        const result = await reader.read()
        if (result.done) {
          done = true
          break
        }
        onReceiveCallback(result.value)
      }
    } catch (e) {
      console.warn('reading from the serial port failed:', e)
    } finally {
      reader.releaseLock()
      reader = null
    }
    if (closing || port !== p) return
    if (done) break
  }
  onDeviceLost(p)
}

async function connect(interactive: boolean) {
  if (!serial) {
    setState({
      status: 'error',
      error: 'Web Serial is not available in this browser. Open the station in Chrome, Edge or Firefox 151+.',
    })
    return
  }
  if (port || state.status === 'connecting') return

  setState({ status: 'connecting', error: '' })
  try {
    // a port chosen before needs no picker (and the picker needs a click at the station)
    let p = state.autoconnect || !interactive ? (await serial.getPorts())[0] : null
    if (!p) {
      if (!interactive) {
        // auto-connect: a browser shows the port dialog only after a click
        throw new Error('no port chosen at the station yet. Click Connect at the station once and choose the Arduino')
      }
      p = await serial.requestPort()
    }

    await p.open({ baudRate: parseInt(state.baudrate) })
    port = p
    const current = ++connection
    p.addEventListener('disconnect', () => onDeviceLost(p))
    readLoop = readFromPort(p)
    setState({ connected: true, status: 'connected', error: '' })

    setTimeout(() => {
      if (port !== p || connection !== current) return
      clearRecording()
      sendArrayBuffer(prepareSerialFrame('!!'))
      sendHostInfo(true)
    }, ARDUINO_RESET_DELAY)
  } catch (e) {
    console.warn('could not connect:', e)
    setState({ connected: false, status: 'error', error: `Could not connect: ${(e as Error).message}` })
  }
}

async function closePort() {
  const p = port
  if (!p) return
  closing = true
  port = null
  sendHostInfo(false)
  try {
    await reader?.cancel()
  } catch (e) {}
  await readLoop?.catch(() => {})
  try {
    writer?.releaseLock()
  } catch (e) {}
  writer = null
  try {
    await p.close()
  } catch (e) {
    console.warn('closing the serial port failed:', e)
  }
  closing = false
}

async function disconnect() {
  await closePort()
  setState({ connected: false, status: 'idle', error: '' })
}

async function onDeviceLost(p: any) {
  if (port !== p) return
  await closePort()
  setState({
    connected: false,
    status: 'lost',
    error: state.autoconnect
      ? 'The Arduino was disconnected. It reconnects when it is plugged in again.'
      : 'The Arduino was disconnected.',
  })
}

function onConnectClicked() {
  if (isTeacher()) send(SUBJECT.connect, null, stationInRoom())
  else if (!isStation()) return
  else if (state.connected) disconnect()
  else connect(true)
}

// station (and teachers through it): ask the Arduino for its GUI again, for
// everyone; students: load the station's GUI again, only for themselves
function onReloadClicked() {
  if (isStation()) {
    reloadSandbox()
  } else if (isTeacher()) {
    send(SUBJECT.reload, null, stationInRoom())
  } else {
    askedStation = undefined
    requestState()
  }
}

// ---------------------------------------------------------------------------
// Edrys

Edrys.onReady(() => {
  ready = true
  translatePage()
  Edrys.onLanguage?.(() => {
    translatePage()
    render()
  })
  // the sandbox has most likely loaded by now
  helloSandbox()

  if (isStation()) {
    loadSettings()
    setState({})
    if (!serial) {
      connect(true) // reports that Web Serial is missing
    } else {
      if (state.autoconnect) connect(false)
      // auto-connect when the Arduino is plugged in again
      serial.addEventListener('connect', () => {
        if (state.autoconnect && !port) connect(false)
      })
    }
  } else {
    render()
    requestState()
  }
})

// the station may join or leave the room; when we see it (again), ask it for
// its state: it may not have been visible yet when we were ready
Edrys.onUpdate(() => {
  if (!isStation()) {
    if (!stationInRoom()) askedStation = undefined
    requestState()
  }
  render()
})

// body comes from other peers in several shapes; each branch checks it
Edrys.onMessage(({ from, subject, body }: { from: string; subject: string; body: any }) => {
  // edrys delivers our own messages back to us, we have handled them already
  if (from === Edrys.username) return

  const fromStation = roleOf(from) === 'station'

  if (isStation()) {
    switch (subject) {
      case SUBJECT.init:
        send(SUBJECT.update, state, from)
        send(SUBJECT.replay, replay(), from)
        break
      case SUBJECT.fromSandbox:
        receiveFromSandbox(body, false)
        break
    }

    // a teacher's clicks, carried out here; anyone else's are ignored
    if (roleOf(from) !== 'teacher') return
    switch (subject) {
      case SUBJECT.connect:
        if (state.connected) disconnect()
        else connect(false) // no port dialog: it needs a click at the station
        break
      case SUBJECT.reload:
        reloadSandbox()
        break
      case SUBJECT.settings:
        applySettings(body)
        break
    }
    return
  }

  switch (subject) {
    case SUBJECT.update:
      if (fromStation && body) {
        state = { ...state, ...body }
        render()
      }
      break
    case SUBJECT.replay:
      if (fromStation && body && Array.isArray(body.frames)) applyReplay(body)
      break
    case SUBJECT.receiveBuffer:
      // device output runs as HTML/JS in the sandbox: accept it only from the station
      if (fromStation && body instanceof Uint8Array) onReceiveCallback(body)
      break
    case SUBJECT.fromSandbox:
      receiveFromSandbox(body, false)
      break
  }
})

// ---------------------------------------------------------------------------

ui.connect.addEventListener('click', onConnectClicked)
ui.reload.addEventListener('click', onReloadClicked)
ui.baudrate.addEventListener('change', onSettingsChanged)
ui.autoconnect.addEventListener('change', onSettingsChanged)

window.addEventListener('message', (event) => {
  if (event.source !== sandboxWindow()) return
  if (event.data?.type === 'ready') onSandboxReady()
  else receiveFromSandbox(event.data, true)
})

// every (re)load of the sandbox, also its own on `!!`
ui.sandbox.addEventListener('load', helloSandbox)

render()
