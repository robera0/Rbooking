// index.html asks for the event while the app's code is still downloading.
// The first page that wants that same event gets the answer; nobody else does.
export function takeEarlyEvent(path, holder = window) {
  const early = holder.__payssoEarly;
  if (!early || early.path !== path) return null;
  delete holder.__payssoEarly;
  return early.answer;
}
