import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createTraining, deleteTraining, getTrainingByDate, getTrainingSummary, updateTraining } from "./training-api.js";
import { getCurrentUser, logoutAccount, SessionExpiredError } from "./account-api.js";
import AccountForm from "./AccountForm.jsx";
import KnowledgeSection from "./KnowledgeSection.jsx";
import TrainingForm from "./TrainingForm.jsx";
import DeleteTrainingDialog from "./DeleteTrainingDialog.jsx";
import TrainingTrend from "./TrainingTrend.jsx";

const DEFAULT_SUMMARY_LIMIT = 5;

function TrainingQuery({ date, onDateChange, onQuery, dateInput }) {
  function handleSubmit(event) {
    event.preventDefault();
    onQuery(date);
  }

  return (
    <search aria-labelledby="query-heading">
      <h2 id="query-heading">按日期查询</h2>
      <form aria-labelledby="query-heading" onSubmit={handleSubmit}>
        <label htmlFor="query-date">查询日期（必填）</label>
        <input ref={dateInput} id="query-date" name="training_date" type="date" value={date}
               onChange={(event) => onDateChange(event.target.value)} required />
        <button type="submit">查询记录</button>
      </form>
    </search>
  );
}

function TrainingList({ date, records, onEdit, onDelete, isBusy }) {
  return (
    <table>
      <caption>{date} 的训练记录</caption>
      <thead>
        <tr>
          <th scope="col">日期</th>
          <th scope="col">投篮次数</th>
          <th scope="col">命中次数</th>
          <th scope="col">操作</th>
        </tr>
      </thead>
      <tbody>
        {records.map((record) => (
          <tr key={record.id}>
            <td>{record.date}</td>
            <td>{record.shots}</td>
            <td>{record.made}</td>
            <td className="row-actions">
              <button type="button" aria-label={`编辑训练记录 ${record.id}`} disabled={isBusy}
                      onClick={(event) => onEdit(record, event.currentTarget)}>编辑</button>
              <button type="button" aria-label={`删除训练记录 ${record.id}`} disabled={isBusy}
                      className="secondary-button" onClick={() => onDelete(record)}>删除</button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function SummaryFilter({ onApply }) {
  const [draftLimit, setDraftLimit] = useState(String(DEFAULT_SUMMARY_LIMIT));

  function handleSubmit(event) {
    event.preventDefault();
    onApply(Number(draftLimit));
  }

  return (
    <search aria-label="训练汇总筛选">
      <form className="summary-filter" aria-labelledby="summary-filter-label" onSubmit={handleSubmit}>
        <label id="summary-filter-label" htmlFor="summary-limit">最近几个有效训练日</label>
        <input id="summary-limit" name="limit" type="number" min="1" step="1"
               max={Number.MAX_SAFE_INTEGER} value={draftLimit}
               onChange={(event) => setDraftLimit(event.target.value)} required />
        <button type="submit">应用筛选</button>
      </form>
    </search>
  );
}

function TrainingSummary({ summary }) {
  return (
    <dl>
      <div><dt>有效训练日</dt><dd>{summary.training_days} 天</dd></div>
      <div><dt>总投篮</dt><dd>{summary.shots} 次</dd></div>
      <div><dt>总命中</dt><dd>{summary.made} 次</dd></div>
      <div><dt>命中率</dt><dd>{summary.percentage.toFixed(1)}%</dd></div>
    </dl>
  );
}

function TrainingWorkspace({ onSessionExpired }) {
  const [summaryResult, setSummaryResult] = useState({ status: "loading" });
  const [queryResult, setQueryResult] = useState({ status: "idle" });
  const [queryDate, setQueryDate] = useState("2026-10-15");
  const [summaryLimit, setSummaryLimit] = useState(DEFAULT_SUMMARY_LIMIT);
  const [summaryRefresh, setSummaryRefresh] = useState(0);
  const [saveResult, setSaveResult] = useState(null);
  const [editRecord, setEditRecord] = useState(null);
  const [deleteRecord, setDeleteRecord] = useState(null);
  const [deleteResult, setDeleteResult] = useState(null);
  const activeQuery = useRef(null);
  const mounted = useRef(false);
  const saving = useRef(false);
  const editButton = useRef(null);
  const queryDateInput = useRef(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadSummary() {
      try {
        const summary = await getTrainingSummary({
          limit: summaryLimit,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setSummaryResult({ status: "success", summary });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof SessionExpiredError) {
          onSessionExpired();
          return;
        }
        setSummaryResult({ status: "error" });
      }
    }

    void loadSummary();
    return () => controller.abort();
  }, [summaryLimit, summaryRefresh, onSessionExpired]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      activeQuery.current?.abort();
    };
  }, []);

  async function handleQuery(date) {
    activeQuery.current?.abort();
    const controller = new AbortController();
    activeQuery.current = controller;
    setQueryResult({ status: "loading" });

    try {
      const records = await getTrainingByDate({
        date,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setQueryResult({ status: "success", date, records });
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof SessionExpiredError) {
        onSessionExpired();
        return;
      }
      setQueryResult({ status: "error" });
    }
  }

  function handleEdit(record, button) {
    editButton.current = button;
    setEditRecord(record);
    setSaveResult(null);
  }

  function cancelEdit() {
    setEditRecord(null);
    setSaveResult(null);
    const returnFocus = editButton.current?.isConnected ? editButton.current : queryDateInput.current;
    returnFocus?.focus();
  }

  function refreshSummary() {
    setSummaryResult({ status: "loading" });
    setSummaryRefresh((version) => version + 1);
  }

  function applySummaryLimit(limit) {
    setSummaryLimit(limit);
    refreshSummary();
  }

  function refreshTrainingViews(date) {
    setQueryDate(date);
    void handleQuery(date);
    refreshSummary();
  }

  async function handleSave(fields, recordToEdit = null) {
    if (saving.current) return false;
    saving.current = true;
    const kind = recordToEdit ? "edit" : "create";
    setSaveResult({ kind, status: "saving", message: "" });

    try {
      const record = recordToEdit
        ? await updateTraining({ trainingId: recordToEdit.id, fields })
        : await createTraining(fields);
      if (!mounted.current) return false;
      setSaveResult({ kind, status: "success", message: recordToEdit ? "训练已更新。" : "训练已保存。" });
      if (recordToEdit) {
        setEditRecord(null);
        queryDateInput.current?.focus();
      }
      refreshTrainingViews(record.date);
      return true;
    } catch (error) {
      if (!mounted.current) return false;
      if (error instanceof SessionExpiredError) onSessionExpired();
      else setSaveResult({ kind, status: "error", message: error.message });
      return false;
    } finally {
      saving.current = false;
    }
  }

  async function handleDelete(record) {
    setDeleteRecord(null);
    if (saving.current) return;
    saving.current = true;
    queryDateInput.current?.focus();
    setDeleteResult({ pending: true, message: "正在删除训练记录…" });
    try {
      const deleted = await deleteTraining({ trainingId: record.id });
      if (!mounted.current) return;
      setDeleteResult({ message: deleted ? "训练已删除。" : "训练记录已不存在。" });
      if (editRecord?.id === record.id) setEditRecord(null);
      refreshTrainingViews(record.date);
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof SessionExpiredError) onSessionExpired();
      else setDeleteResult({ message: error.message });
    } finally {
      saving.current = false;
    }
  }

  const isBusy = saveResult?.status === "saving" || Boolean(deleteResult?.pending);
  const createResult = saveResult?.kind === "create" ? saveResult : null;
  const editResult = saveResult?.kind === "edit" ? saveResult : null;
  const summary = summaryResult.status === "success" ? summaryResult.summary : null;

  let summaryMessage = "";
  if (summaryResult.status === "error") {
    summaryMessage = "无法读取训练汇总，请重新应用筛选。";
  } else if (summary) {
    summaryMessage = summary.has_data
      ? summary.messages.join(" ") || `已载入 ${summary.training_days} 个有效训练日。`
      : "暂无训练数据。";
  }

  let queryMessage = "";
  if (queryResult.status === "success") {
    queryMessage = queryResult.records.length > 0
      ? `找到 ${queryResult.records.length} 条训练记录。`
      : "这一天没有训练记录。";
  } else if (queryResult.status === "error") {
    queryMessage = "无法读取训练记录，请重试。";
  }

  return (
    <>
      <section aria-labelledby="summary-heading">
        <h2 id="summary-heading">训练汇总</h2>
        <SummaryFilter onApply={applySummaryLimit} />
        <p>当前统计范围为最近 {summaryLimit} 个有效训练日。</p>
        {summaryResult.status === "loading" && <p>正在加载训练汇总…</p>}
        {summary?.has_data && <TrainingSummary summary={summary} />}
        <p role="status">{summaryMessage}</p>
        {summary?.days.length > 0 && <TrainingTrend days={summary.days} />}
      </section>
      <section>
        <TrainingForm onSave={handleSave} isBusy={isBusy}
                      isSaving={createResult?.status === "saving"} message={createResult?.message} />
      </section>
      <TrainingQuery date={queryDate} onDateChange={setQueryDate} onQuery={handleQuery} dateInput={queryDateInput} />
      {queryResult.status === "loading" && <p>正在查询训练记录…</p>}
      <p role="status">{queryMessage}</p>
      {queryResult.status === "success" && queryResult.records.length > 0 && (
        <TrainingList date={queryResult.date} records={queryResult.records} onEdit={handleEdit}
                      onDelete={setDeleteRecord} isBusy={isBusy} />
      )}
      <p role="status">{editResult?.status === "success" && editResult.message}</p>
      <p role="status">{deleteResult?.message}</p>
      {editRecord && (
        <TrainingForm key={editRecord.id} record={editRecord}
                      onSave={(fields) => handleSave(fields, editRecord)} onCancel={cancelEdit}
                      isBusy={isBusy} isSaving={editResult?.status === "saving"}
                      message={editResult?.message} />
      )}
      {deleteRecord && (
        <DeleteTrainingDialog record={deleteRecord} onCancel={() => setDeleteRecord(null)} onConfirm={handleDelete} />
      )}
    </>
  );
}

function App() {
  const [session, setSession] = useState({ status: "checking" });
  const [checkVersion, setCheckVersion] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const heading = useRef(null);
  const logoutPending = useRef(false);
  const user = session.user;

  useEffect(() => {
    const controller = new AbortController();
    async function restoreSession() {
      try {
        const currentUser = await getCurrentUser(controller.signal);
        if (controller.signal.aborted) return;
        setSession(currentUser ? { status: "signed-in", user: currentUser } : { status: "signed-out" });
      } catch {
        if (!controller.signal.aborted) setSession({ status: "error" });
      }
    }
    void restoreSession();
    return () => controller.abort();
  }, [checkVersion]);

  useEffect(() => {
    if (session.focusHeading) heading.current?.focus();
  }, [session.focusHeading]);

  const endExpiredSession = useCallback(() => {
    setSession((current) => current.user === user
      ? { status: "signed-out", notice: "登录已失效，请重新登录。" }
      : current);
  }, [user]);

  async function handleLogout() {
    if (logoutPending.current) return;
    logoutPending.current = true;
    setLoggingOut(true);
    setLogoutError("");
    try {
      await logoutAccount();
      setSession((current) => current.user === user
        ? { status: "signed-out", notice: "已退出登录。" }
        : current);
    } catch {
      setLogoutError("无法退出登录，请重试。");
    } finally {
      logoutPending.current = false;
      setLoggingOut(false);
    }
  }

  function retrySessionCheck() {
    setSession({ status: "checking" });
    setCheckVersion((version) => version + 1);
  }

  return (
    <main>
      <h1 ref={heading} tabIndex="-1">篮球训练记录</h1>
      {session.status === "checking" && <p role="status">正在检查登录状态…</p>}
      {session.status === "error" && (
        <section>
          <p role="alert">无法检查登录状态。</p>
          <button type="button" onClick={retrySessionCheck}>重试</button>
        </section>
      )}
      {session.status === "signed-out" && (
        <AccountForm notice={session.notice}
                     onLogin={(currentUser) => {
                       setLogoutError("");
                       setSession({ status: "signed-in", user: currentUser, focusHeading: true });
                     }} />
      )}
      {session.status === "signed-in" && (
        <>
          <section className="account-bar" aria-label="当前账号">
            <p>{user.username}{user.role === "admin" && "（管理员）"}</p>
            <button type="button" className="secondary-button" disabled={loggingOut} onClick={handleLogout}>
              {loggingOut ? "正在退出…" : "退出登录"}
            </button>
            {logoutError && <p role="alert">{logoutError}</p>}
          </section>
          <KnowledgeSection key={`knowledge-${user.id}`} canEdit={user.role === "admin"} onSessionExpired={endExpiredSession} />
          <TrainingWorkspace key={user.id} onSessionExpired={endExpiredSession} />
        </>
      )}
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
