<div align="center">
  <img src="./src-tauri/icons/128x128.png" alt="Gelato Logo" width="76" height="76" />
  <h1>Gelato</h1>
  <p>类 Bazaar 风格的现代化 Windows Scoop 应用商店与工具箱</p>
  <p>
    <strong>Tauri v2</strong> · <strong>React 19</strong> · <strong>Rust</strong> · <strong>Tailwind CSS v4</strong> · <strong>Portable</strong>
  </p>
</div>

---

## 核心优势

- **轻量极速**：基于 Tauri v2（复用系统 WebView2）+ Rust `rayon` 并行扫描，单文件体积约 **10 MB**；直接解析本地 Bucket JSON，秒级检索数千个软件清单，无需忍受慢速 PowerShell `scoop search`。
- **零 AppData 污染**：应用设置、操作日志、缓存及 WebView2 运行数据全部集中存储在程序同级 `data/` 目录下，不向 `%APPDATA%` / `%LOCALAPPDATA%` 写入数据，天然适配 Scoop 清单 `"persist": "data"`。
- **Bazaar 现代美学**：借鉴 GNOME Bazaar 的圆润卡片层级、一体式顶部导航栏与右侧滑出任务抽屉，原生支持 **浅色 / 深色 / 跟随系统** 主题切换。
- **安全可信赖**：旧版本留存清理前会安全解绑 NTFS Junction（如 `persist` 软链），始终保留 `current` 版本且绝不触碰持久化用户数据。

---

## 核心特性

- **环境与存储桶自动识别**
  - 自动识别本机 Scoop 根目录、`global_path`、缓存目录、`config.json` 与 `aria2` / `sudo` 状态。
  - 同时兼容标准 `bucket/*.json` 与多层 `buckets/<category>/*.json` 聚合桶，自动提取子分类标签。
- **应用商店探索与详情**
  - 基于 `@tanstack/react-virtual` 的虚拟滚动大列表，流畅承载 6,900+ 清单，支持网格/列表视图、按桶/子分类/状态即时检索与 `Ctrl+K` 快捷命令面板。
  - 详情页展示版本、许可证、架构、Notes、`bin` / `shortcuts` / `persist` 属性与原始 Manifest JSON，并支持一键 `scoop reset <app>@<version>` 切换本地多版本及 `hold` 锁定更新。
- **已安装管理 & 后台批量更新队列**
  - 支持区分本地 / 全局安装、筛选可更新与多版本应用、多选批量入队更新。
  - 右侧滑出式任务队列抽屉实时渲染 PowerShell / Scoop 的 ANSI 彩色终端输出，不阻塞浏览，支持取消、重试与清理记录。
- **存储桶管理（Buckets）**
  - 一览各桶 Git 源地址、清单数量、子分类与最近同步时间，支持单桶 Git 拉取更新、全部更新、移除，以及一键接入官方已知桶或自定义 Git 仓库。
- **Scoop 工具箱（Toolbox）**
  - **下载缓存清理**：统计缓存占用与过期 / `.download` 未完成残留，支持一键清理过期缓存、勾选明细删除或清空全部。
  - **版本留存数量策略**：可设定每个应用保留最新 `N` 个版本（`1 / 2 / 3 / 5 / 不限制` 或自定义），支持预览释放空间、立即安全清理及更新后自动修剪。
  - **Aria2 加速配置**：直观切换 `aria2-enabled` 与 `aria2-warning-enabled` 开关，调节 `aria2-split`、连接数与分片大小并原子化写回 Scoop `config.json`。

---

## 界面预览

### 1. 探索商店（虚拟滚动大列表 + 存储桶/子分类筛选）
![探索商店](./img/Snipaste_2026-11-28_03-43-07.png)

### 2. 已安装管理 & 后台批量更新队列（实时终端日志）
![已安装管理与后台任务队列](./img/Snipaste_2026-11-28_03-43-22.png)

### 3. 存储桶管理
![存储桶管理](./img/Snipaste_2026-11-28_03-43-40.png)

### 4. Scoop 工具箱（缓存清理、版本留存策略、Aria2 配置）
![Scoop 工具箱](./img/Snipaste_2026-11-28_03-43-51.png)

---

## 便携数据目录与 Scoop 持久化

程序运行时仅在可执行文件同级创建并使用 `data/` 目录（调试模式使用工作区根目录 `data/`）：

```text
gelato/
├── gelato.exe
└── data/
    ├── settings.json     # 主题、版本留存数量、界面偏好等设置
    ├── webview2/         # WebView2 独立运行数据与缓存
    ├── cache/            # 应用缓存
    └── logs/             # 操作日志 (operations.log)
```

仓库内已附带可直接用于 Scoop 仓库的清单模板 [scoop/gelato.json](./scoop/gelato.json)，已配置 `"persist": "data"`。

---

## 本地开发与构建

### 环境要求

- Windows 10 / 11（内置 WebView2 Runtime）
- [Node.js](https://nodejs.org/) / [Bun](https://bun.sh/)
- [Rust](https://www.rust-lang.org/)（MSVC 工具链）与 Visual Studio C++ Build Tools

### 常用命令

```powershell
# 安装前端依赖
bun install

# 启动开发模式
bun run tauri:dev

# 前端类型检查与生产构建
bun run build

# 运行 Rust 后端单元测试
cargo test --manifest-path src-tauri/Cargo.toml

# 编译单文件正式版 (输出至 src-tauri/target/release/gelato.exe 与 gelato-x64.zip)
bun run tauri:build
```

---

## 开源许可

本项目基于 [MIT License](./LICENSE) 开源。
