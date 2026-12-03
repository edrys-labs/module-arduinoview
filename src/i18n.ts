declare const Edrys: any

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

export function t(key: string, vars: Record<string, string> = {}) {
  const texts = TEXTS[(Edrys.language || 'en').split('-')[0]] || TEXTS.en
  return (texts[key] || TEXTS.en[key] || key).replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? '')
}

// every language has every key
for (const lang of Object.keys(TEXTS)) {
  for (const key of Object.keys(TEXTS.en)) console.assert(!!TEXTS[lang][key], `i18n: ${lang}.${key} missing`)
}

// Fills every element marked data-i18n (text) or data-i18n-title (title).
export function translatePage() {
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = t(el.dataset.i18n!)
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle!)
}
