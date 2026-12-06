# Basketball Training System

A Python project for managing basketball player training data.

## Features

- Player information management
- Shooting statistics
- Training history recording
- Shooting evaluation system
- Overall shooting percentage for the most recent effective training days

## Recent Effective Training Days

The API calculates the overall shooting percentage for the most recent effective training days from SQLite. It defaults to five days. `training_summary.py` also provides the same calculation for the older `Player` methods.

Rules:

- Training records are sorted by their actual ISO date values.
- Records from the same date are merged before deciding whether that date is effective.
- A training day is effective only when merged `shots >= 5`.
- The overall percentage is calculated as total made shots divided by total shots, then rounded to 1 decimal place.
- If fewer effective training days exist than the requested limit, available data is used and the result is marked as reference only.
- Missing dates, invalid dates, and illegal shooting data are skipped with user-facing messages.

Related methods:

- `Player.get_recent_effective_training_days(limit=5)`
- `Player.get_recent_effective_training_days_summary(limit=5)`
- `Player.show_recent_effective_training_days(limit=5)`

## Project Structure

```text
basketball_project/
├── main.py              # 命令行入口
├── api.py               # 旧版 API 和 /v2 的挂载入口
├── api_orm_demo.py      # /v2 的训练接口
├── schemas.py           # API 请求和响应模型
├── database.py          # SQLite 路径与 SQLAlchemy Session
├── models.py            # ORM 表结构
├── training_repository.py # 训练记录查询和写入
├── training_service.py  # 从数据库读取记录并计算汇总
├── training_summary.py  # 有效训练日统计规则
├── player.py            # 球员资料、投篮计数和旧统计入口
├── player.json          # 本地球员资料与原始历史
├── migrations/          # Alembic 表结构迁移
├── web/                 # React 训练页面源码与构建脚本
├── tests/               # 自动化测试
├── practice/            # 原有 SQLite 学习脚本及使用说明
├── backups/             # 原有 .backup 历史文件及说明
├── requirements.txt
└── README.md
```

## How to Run

使用 Python 3.14。在项目根目录创建虚拟环境并安装依赖。已有 `.venv` 时可以直接执行安装命令。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

将完成迁移的 `basketball_live.db` 放到项目根目录，并确认库中的用户名与 `player.json` 的球员姓名一致。下面两条命令分别在项目根目录的两个 PowerShell 窗口执行。

```powershell
.\.venv\Scripts\python.exe -m uvicorn api:app --port 8003
```

```powershell
.\.venv\Scripts\python.exe main.py
```

API 和命令行默认共用 `basketball_live.db`。需要切到演练副本时，在对应窗口启动程序前设置 `$env:BASKETBALL_DB_FILE = "basketball_api_trial.db"`。使用 `Remove-Item Env:\BASKETBALL_DB_FILE -ErrorAction SilentlyContinue` 恢复默认。

启动 API 后，可打开 [旧版接口文档](http://127.0.0.1:8003/docs)或 [新版接口文档](http://127.0.0.1:8003/v2/docs)。两版训练接口都要求 Bearer 令牌，并按登录用户确定训练记录的归属。可通过 `POST /v2/auth/login` 获取令牌。两版 `GET /training-summary` 的 `limit` 默认是 5，最小值为 1。

命令行的选项 6 显示每次训练命中率的平均值。API 汇总按有效训练日计算总命中次数除以总投篮次数。

## React 训练网页

安装 Node.js 和 npm 后，在项目根目录构建页面。准备一个已完成迁移、包含用户 ID 1 的独立 SQLite 练习库，并将其放到项目根目录，命名为 `basketball_api_trial.db`。

```powershell
npm --prefix web ci
npm --prefix web run build
$env:BASKETBALL_DB_FILE = "basketball_api_trial.db"
.\.venv\Scripts\python.exe -m uvicorn api:app --host 127.0.0.1 --port 8003
```

打开 [训练网页](http://127.0.0.1:8003/training-web)。页面和 API 由同一个本地服务提供，支持新增、按日期查询、编辑、确认删除、最近有效训练日汇总和每日命中率趋势。保持 Uvicorn 窗口开启，修改前端源码后重新构建并刷新页面。

打开 React 页面后可注册或登录。刷新页面时，浏览器通过会话 Cookie 恢复登录状态。接口参数和验收步骤见 [训练 API 与网页联调](docs/training-api.md)。

## Data and Practice Files

- `basketball_live.db` 保存当前训练记录。使用正式库前，请先备份已迁移的数据库。Git 忽略项目根目录的训练数据库及其 SQLite 辅助文件。
- `player.json` 保存球员资料与原始训练历史。缺少日期的旧记录继续保留在 JSON 中。旧结构的 `basketball.db` 可用作迁移来源。
- `practice/` 中的脚本仍按当前工作目录寻找 `basketball.db`，其中包含写入、更新和删除操作。练习前先阅读 [练习说明](practice/README.md)，使用单独的练习目录与数据库。
- 原有备份见 [备份说明](backups/README.md)。

## Tests

```powershell
.\.venv\Scripts\python.exe -m pytest tests -q
```

测试用临时 SQLite 数据库验证查询、写入、回滚和接口行为。在项目根目录执行，`tests/test_json.py` 会读取当前的 `player.json`。

## GitHub Actions

`Project checks` 会在提交到 `master`、创建或更新 Pull Request 时运行，也可从 Actions 页面手动启动。后端任务使用 Python 3.14 在 Windows 和 Linux 上运行测试，前端任务使用 Node.js 24 按锁文件安装依赖并构建 React。CI 不依赖本地练习库或正式库。

## Technologies
- Python
- JSON
- Git
- GitHub

## Future Improvements

## Version History

## Author
Richard
