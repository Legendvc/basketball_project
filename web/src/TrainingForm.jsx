import { useId, useRef, useState } from "react";

export default function TrainingForm({ record, onSave, onCancel, isBusy, isSaving, message }) {
  const formId = useId();
  const [date, setDate] = useState(record?.date ?? "");
  const [shots, setShots] = useState(record ? String(record.shots) : "");
  const [made, setMade] = useState(record ? String(record.made) : "");
  const [countError, setCountError] = useState("");
  const madeInput = useRef(null);

  function validateCounts(shotValue, madeValue) {
    const exceedsShots = shotValue !== "" && madeValue !== "" && Number(madeValue) > Number(shotValue);
    const error = exceedsShots ? "命中次数不能大于投篮次数" : "";
    madeInput.current.setCustomValidity(error);
    setCountError(error);
    return !exceedsShots;
  }

  function handleShotsChange(event) {
    const value = event.currentTarget.value;
    setShots(value);
    if (countError) validateCounts(value, made);
  }

  function handleMadeChange(event) {
    const value = event.currentTarget.value;
    setMade(value);
    if (countError) validateCounts(shots, value);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!validateCounts(shots, made)) {
      madeInput.current.focus();
      return;
    }

    const saved = await onSave({
      training_date: date,
      shots: Number(shots),
      made: Number(made),
    });
    if (saved && !record) {
      setShots("");
      setMade("");
    }
  }

  return (
    <form className="training-form" aria-labelledby={`${formId}-heading`} onSubmit={handleSubmit}>
      <h2 id={`${formId}-heading`}>{record ? "编辑训练" : "新增训练"}</h2>
      <div className="training-fields">
        <div>
          <label htmlFor={`${formId}-date`}>训练日期（必填）</label>
          <input id={`${formId}-date`} name="training_date" type="date" value={date}
                 onChange={(event) => setDate(event.target.value)} readOnly={isSaving}
                 autoFocus={Boolean(record)} required />
        </div>
        <div>
          <label htmlFor={`${formId}-shots`}>投篮次数（必填）</label>
          <input id={`${formId}-shots`} name="shots" type="number" min="0" step="1" value={shots}
                 onChange={handleShotsChange} onBlur={() => validateCounts(shots, made)}
                 readOnly={isSaving} required />
        </div>
        <div>
          <label htmlFor={`${formId}-made`}>命中次数（必填）</label>
          <input ref={madeInput} id={`${formId}-made`} name="made" type="number" min="0" step="1" value={made}
                 onChange={handleMadeChange} onBlur={() => validateCounts(shots, made)}
                 aria-invalid={countError ? "true" : undefined}
                 aria-describedby={countError ? `${formId}-count-error` : undefined}
                 readOnly={isSaving} required />
          <p id={`${formId}-count-error`} className="field-error" aria-live="polite">{countError}</p>
        </div>
      </div>
      <div className="form-actions">
        <button type="submit" disabled={isBusy}>
          {isSaving ? "正在保存…" : record ? "保存修改" : "保存训练"}
        </button>
        {record && <button type="button" disabled={isSaving} onClick={onCancel}>取消编辑</button>}
      </div>
      <p role="status">{message}</p>
    </form>
  );
}
