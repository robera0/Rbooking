// A phone can fill in a saved email and password without telling the page, so
// what is really in the boxes is read when the button is pressed.
export function filledIn(form, typed, read = (from) => Object.fromEntries(new FormData(from))) {
  const inBoxes = read(form);
  return Object.fromEntries(
    Object.entries(typed).map(([name, value]) => [name, typeof value === "string" && typeof inBoxes[name] === "string" && inBoxes[name] ? inBoxes[name] : value]),
  );
}
