/** How to post the event: Telegram's own picker, or the plain share page. */
export function shareRoute({ preparedId, link, text }, canShareMessage) {
  if (preparedId && canShareMessage) return { kind: "prepared", id: preparedId };
  const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text ?? "")}`;
  return { kind: "link", url };
}
