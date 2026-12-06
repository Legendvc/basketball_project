import { useEffect, useRef, useState } from "react";
import { requireSession, SessionExpiredError, WEB_REQUEST_HEADER } from "./account-api.js";

const EMPTY_DRAFT = { title: "", content: "" };

export default function KnowledgeSection({ canEdit, onSessionExpired }) {
  const [open, setOpen] = useState(false);

  return (
    <section aria-label="公共知识资料">
      <button type="button" className="secondary-button" aria-expanded={open}
              aria-controls="knowledge-panel" onClick={() => setOpen(!open)}>
        公共知识资料
      </button>
      <div id="knowledge-panel" hidden={!open}>
        {open && <KnowledgePanel canEdit={canEdit} onSessionExpired={onSessionExpired} />}
      </div>
    </section>
  );
}

function KnowledgePanel({ canEdit, onSessionExpired }) {
  const [articles, setArticles] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const pending = useRef(false);
  const titleInput = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    async function loadArticles() {
      try {
        const response = await fetch("/v2/knowledge", { signal: controller.signal });
        requireSession(response);
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!controller.signal.aborted) setArticles(result);
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (failure instanceof SessionExpiredError) onSessionExpired();
        else setLoadFailed(true);
      }
    }
    void loadArticles();
    return () => controller.abort();
  }, [attempt, onSessionExpired]);

  function chooseArticle(article) {
    setEditingId(article?.id ?? null);
    setDraft(article ? { title: article.title, content: article.content } : EMPTY_DRAFT);
    setError("");
    setMessage("");
    titleInput.current?.focus();
  }

  async function saveArticle(event) {
    event.preventDefault();
    if (pending.current) return;
    const article = { title: draft.title.trim(), content: draft.content.trim() };
    if (!article.title || !article.content) {
      setError("标题和正文都需要填写。");
      setMessage("");
      return;
    }

    pending.current = true;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const path = editingId === null ? "/v2/admin/knowledge" : `/v2/admin/knowledge/${editingId}`;
      const response = await fetch(path, {
        method: editingId === null ? "POST" : "PUT",
        headers: { ...WEB_REQUEST_HEADER, "Content-Type": "application/json" },
        body: JSON.stringify(article),
      });
      requireSession(response);
      if (response.status === 403) throw new Error("当前账号没有管理员权限。");
      if (response.status === 404) throw new Error("这条资料已不存在。");
      if (response.status === 422) throw new Error("请检查标题和正文的长度。");
      if (!response.ok) throw new Error();
      const saved = await response.json();
      setArticles((current) => editingId === null
        ? [saved, ...current]
        : current.map((item) => item.id === editingId ? saved : item));
      setEditingId(null);
      setDraft(EMPTY_DRAFT);
      setMessage("资料已保存。");
    } catch (failure) {
      if (failure instanceof SessionExpiredError) onSessionExpired();
      else setError(failure instanceof TypeError || !failure.message
        ? "无法确认是否已保存。请重新打开资料列表核对。" : failure.message);
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  if (loadFailed) {
    return <div>
      <p role="alert">无法读取公共知识资料。</p>
      <button type="button" onClick={() => { setLoadFailed(false); setAttempt(attempt + 1); }}>重试</button>
    </div>;
  }

  if (!articles) return <p role="status">正在读取公共知识资料…</p>;

  return (
    <>
      {canEdit && (
        <form className="knowledge-form" method="post" aria-labelledby="knowledge-form-heading" onSubmit={saveArticle}>
          <h2 id="knowledge-form-heading">{editingId === null ? "新增资料" : "编辑资料"}</h2>
          <label htmlFor="knowledge-title">标题（必填）</label>
          <input id="knowledge-title" ref={titleInput} name="title" maxLength={120}
                 value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                 readOnly={saving} required />
          <label htmlFor="knowledge-content">正文（必填）</label>
          <textarea id="knowledge-content" name="content" rows={5} maxLength={5000}
                    value={draft.content} onChange={(event) => setDraft({ ...draft, content: event.target.value })}
                    readOnly={saving} required />
          <div className="form-actions">
            <button type="submit" disabled={saving}>{saving ? "正在保存…" : "保存资料"}</button>
            {editingId !== null && <button type="button" disabled={saving} onClick={() => chooseArticle(null)}>取消编辑</button>}
          </div>
          <p className="field-error" role="alert">{error}</p>
          <p role="status">{message}</p>
        </form>
      )}
      {articles.length === 0 && <p>暂无公共知识资料。</p>}
      {articles.map((article) => (
        <article key={article.id} className="knowledge-article">
          <h2>{article.title}</h2>
          <p>{article.content}</p>
          {canEdit && (
            <button type="button" className="secondary-button" aria-label={`编辑资料 ${article.title}`}
                    disabled={saving} onClick={() => chooseArticle(article)}>编辑资料</button>
          )}
        </article>
      ))}
    </>
  );
}
