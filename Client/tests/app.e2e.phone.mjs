// Stands in for the phone's side of Capacitor: what the app asks of its plugins
// is answered here and written down, so the native paths run in Chromium. The
// keychain is kept apart from everything the app itself stores.
export function fakePhone() {
  const calls = [];
  const listeners = {};
  const key = (options) => `fake-keychain:${options.prefixedKey}`;
  const phone = {
    calls,
    scan: "",
    scanBroken: false,
    emit: (event, data) => listeners[event]?.(data ?? {}),
  };
  const answers = {
    "SecureStorage.internalGetItem": (o) => ({ data: localStorage.getItem(key(o)) }),
    "SecureStorage.internalSetItem": (o) => localStorage.setItem(key(o), o.data),
    "SecureStorage.internalRemoveItem": (o) => ({ success: localStorage.removeItem(key(o)) ?? true }),
    "CapacitorBarcodeScanner.scanBarcode": () =>
      phone.scanBroken ? Promise.reject(Object.assign(new Error("no camera"), { code: "OS-PLUG-BARC-0004" })) : { ScanResult: phone.scan },
  };
  const plugin = (name, methods) => ({
    name,
    methods: [
      ...methods.map((method) => ({ name: method, rtype: "promise" })),
      { name: "addListener", rtype: "callback" },
      { name: "removeListener", rtype: "promise" },
    ],
  });
  Object.assign(window, { __phone: phone, androidBridge: { postMessage: () => {} } });
  window.Capacitor = {
    PluginHeaders: [
      plugin("SecureStorage", ["internalGetItem", "internalSetItem", "internalRemoveItem"]),
      plugin("App", ["exitApp"]),
      plugin("Browser", ["open"]),
      plugin("Haptics", ["notification"]),
      plugin("CapacitorBarcodeScanner", ["scanBarcode"]),
      plugin("Share", ["share"]),
      plugin("SplashScreen", ["hide"]),
      plugin("StatusBar", ["setStyle"]),
      plugin("Keyboard", []),
      plugin("Network", ["getStatus"]),
      plugin("KeepAwake", ["keepAwake", "allowSleep"]),
    ],
    nativePromise: async (name, method, options) => {
      if (method === "removeListener") return {};
      calls.push({ call: `${name}.${method}`, options });
      return (await answers[`${name}.${method}`]?.(options)) ?? {};
    },
    nativeCallback: (name, _method, options, callback) => {
      listeners[`${name}.${options.eventName}`] = callback;
      return `${name}.${options.eventName}`;
    },
  };
}
