import { useEffect, useRef } from "react";

export default function DeleteTrainingDialog({ record, onCancel, onConfirm }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.returnValue = "";
    dialog.showModal();
  }, []);

  function handleClose(event) {
    const dialog = event.currentTarget;
    const confirmed = dialog.returnValue === "delete";
    dialog.returnValue = "";
    if (confirmed) {
      onConfirm(record);
    } else {
      onCancel();
    }
  }

  return (
    <dialog ref={dialogRef} aria-labelledby="delete-title" aria-describedby="delete-description"
            onClose={handleClose}>
      <h2 id="delete-title">删除训练记录？</h2>
      <p id="delete-description">
        将删除 {record.date} 的记录（投篮 {record.shots} 次、命中 {record.made} 次）。
      </p>
      <form method="dialog" className="form-actions">
        <button type="submit" value="cancel" className="secondary-button" autoFocus>取消</button>
        <button type="submit" value="delete" className="delete-button">确认删除</button>
      </form>
    </dialog>
  );
}
