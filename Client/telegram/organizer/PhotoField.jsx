import { useEffect, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { tx } from "../../src/i18n/index.js";
import { imageUrl } from "../api.js";
import { Problem } from "../ui/Field.jsx";
import { preparePhoto } from "./photo.js";

export default function PhotoField({ photo, stored, error, onChange }) {
  const picker = useRef(null);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (!photo) return setPreview("");
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const choose = async (event) => {
    const file = event.target.files?.[0];
    // So choosing the same picture again is noticed.
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setProblem("");
    const ready = await preparePhoto(file);
    setBusy(false);
    if (ready.problem) return setProblem(tx(ready.problem));
    onChange(ready.file);
  };

  const shown = preview || (stored ? imageUrl(stored) : "");
  return (
    <div className="field">
      <input ref={picker} type="file" accept="image/*" hidden onChange={choose} />
      <button type="button" id="f-photo" className="photo" disabled={busy} onClick={() => picker.current.click()}>
        {shown ? <img src={shown} alt={tx("Event photo")} /> : <ImagePlus size={32} strokeWidth={1.75} aria-hidden="true" />}
        <span>{busy ? tx("Please wait…") : shown ? tx("Change photo") : tx("Add photo")}</span>
      </button>
      <Problem id="f-photo" error={problem || error} />
    </div>
  );
}
