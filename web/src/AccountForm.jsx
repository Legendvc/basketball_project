import { useEffect, useRef, useState } from "react";
import { loginAccount, registerAccount } from "./account-api.js";

export default function AccountForm({ notice, onLogin }) {
  const [registering, setRegistering] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const submitting = useRef(false);
  const passwordInput = useRef(null);
  const heading = useRef(null);
  const action = registering ? "注册" : "登录";

  useEffect(() => {
    if (notice) heading.current?.focus();
  }, [notice]);

  function changeMode() {
    passwordInput.current.value = "";
    setShowPassword(false);
    setMessage("");
    setError("");
    setRegistering(!registering);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting.current) return;
    const form = new FormData(event.currentTarget);
    const credentials = { username: form.get("username").trim(), password: form.get("password") };
    if (!credentials.username) {
      setError("请输入用户名。");
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError("");
    setMessage("");

    try {
      if (registering) {
        await registerAccount(credentials);
        changeMode();
        setMessage("注册成功，请登录。");
        passwordInput.current?.focus();
      } else {
        onLogin(await loginAccount(credentials));
      }
    } catch (failure) {
      setError(failure instanceof TypeError ? "无法连接服务，请重试。" : failure.message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="account-panel" aria-labelledby="account-heading">
      <h2 id="account-heading" ref={heading} tabIndex="-1">{action}</h2>
      {notice && <p role="status">{notice}</p>}
      <form className="account-form" method="post" aria-labelledby="account-heading" onSubmit={handleSubmit}>
        <label htmlFor="account-username">用户名</label>
        <input id="account-username" name="username" autoComplete="username"
               autoCapitalize="none" spellCheck={false} maxLength={50} required />
        <label htmlFor="account-password">密码</label>
        <input id="account-password" ref={passwordInput} name="password"
               type={showPassword ? "text" : "password"}
               autoComplete={registering ? "new-password" : "current-password"}
               minLength={registering ? 8 : undefined} maxLength={128}
               aria-describedby={registering ? "password-help" : undefined} required />
        {registering && <p id="password-help">密码至少 8 个字符。</p>}
        <button type="button" className="secondary-button"
                onClick={() => setShowPassword(!showPassword)}>
          {showPassword ? "隐藏密码" : "显示密码"}
        </button>
        <div className="form-actions">
          <button type="submit" disabled={busy}>{busy ? `正在${action}…` : action}</button>
          <button type="button" disabled={busy} onClick={changeMode}>
            {registering ? "已有账号，去登录" : "没有账号，去注册"}
          </button>
        </div>
      </form>
      <p className="field-error" role="alert">{error}</p>
      <p role="status">{message}</p>
    </section>
  );
}
