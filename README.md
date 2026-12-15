<div align="center">

<img src="./apps/desktop/src-tauri/icons/128x128.png" alt="瞬言 ShunYan" width="84" />

# 瞬言 · ShunYan

**按住快捷键说话，松手即上屏。专为阿里云百炼打造的极简桌面语音输入工具。**

[![Build & Release](https://github.com/wangzhigang1999/shunyan/actions/workflows/release.yml/badge.svg)](https://github.com/wangzhigang1999/shunyan/actions/workflows/release.yml)
[![Latest Release](https://img.shields.io/github/v/release/wangzhigang1999/shunyan?include_prereleases&label=download&color=18181b)](https://github.com/wangzhigang1999/shunyan/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Windows%20x64%20%7C%20macOS%20ARM64-18181b)](https://github.com/wangzhigang1999/shunyan/releases/latest)
[![License](https://img.shields.io/badge/license-AGPL--3.0--or--later-52525b)](./LICENSE)

[下载安装](#下载安装) · [快速开始](#快速开始) · [核心特性](#核心特性) · [本地构建](#本地构建) · [开源协议](#致谢与开源协议)

</div>

<br />

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/overview-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/overview-light.png" />
    <img src="./docs/assets/overview-dark.png" alt="瞬言 · 概览界面" width="860" />
  </picture>
</div>

<details>
<summary>查看浅色 / 深色模式对比截图</summary>
<br />

| 深色模式（Dark） | 浅色模式（Light） |
| :---: | :---: |
| ![瞬言深色模式](./docs/assets/overview-dark.png) | ![瞬言浅色模式](./docs/assets/overview-light.png) |

</details>

---

## 核心特性

- **一按即说，松手上屏**：支持单键触发（如右 `Alt` / 右 `Ctrl` / 鼠标侧键）或组合快捷键，悬浮录音胶囊实时显示音量波形与识别状态，松手后自动将文字输入到当前光标处。
- **专注阿里云百炼（DashScope）**：深度保留百炼三大原生识别协议（`Qwen3-ASR-Flash`、`Fun-ASR`、`Paraformer v2` 实时流式）与千问大模型文本润色，同一把 API Key 共用，保存在系统凭据管理器 / 钥匙串中。
- **极简黑白界面**：重构为「概览 / 历史 / 设置」三标签页，支持浅色、深色与跟随系统，零视觉干扰。
- **清晰费用与用量账单**：概览页一眼掌握本月与今日预估费用（支持自定义各模型参考单价）、近 7 天费用/时长趋势图及最近听写记录。
- **彻底瘦身**：移除离线大模型引擎（ONNX / sherpa-onnx / Vulkan）、移动端、自托管服务及多余云厂商适配，无外部 DLL 依赖，启动迅速。

---

## 下载安装

前往 [**Releases 页面**](https://github.com/wangzhigang1999/shunyan/releases/latest) 直接下载最新版本：

| 平台 | 文件 | 说明 |
| :--- | :--- | :--- |
| **Windows x64** | `ShunYan-windows-x64-setup.exe` | 安装版（当前用户免管理员权限） |
| **Windows x64** | `ShunYan-windows-x64-portable.exe` | 单文件便携版，双击即用 |
| **macOS Apple Silicon** | `ShunYan-macos-arm64.dmg` | Apple Developer ID 签名与公证，拖入「应用程序」即可使用 |

> 每次推送到 `main` 分支都会通过 [GitHub Actions](./.github/workflows/release.yml) 自动构建并更新 `latest` Release；推送 `v*` 标签会自动创建对应版本号的正式 Release。

---

## 快速开始

1. 在 [阿里云百炼控制台](https://bailian.console.aliyun.com/) 创建一把 API Key（`sk-...`）。
2. 打开 **瞬言**，在概览页顶部或 **设置 › 百炼服务** 粘贴 Key 并点击「保存并启用」。
3. 在 **设置 › 听写** 选好顺手的触发键（推荐右 `Alt` 单键按住说话），即可在任意窗口随时语音输入。

---

## 项目结构

```text
.
├── apps/desktop        # Tauri 2 桌面壳（Rust）与 React + Tailwind v4 前端
├── crates/             # 核心管线、百炼 ASR/LLM 适配、全局快捷键、音频采集与文字注入
├── packages/
│   ├── shared          # IPC 类型契约（Zod）、多语言词典与开发态 Mock
│   └── ui              # 基础组件与悬浮录音胶囊
└── .github/workflows/  # Windows x64 + macOS ARM64 自动构建与签名发布流水线
```

---

## 本地构建

环境要求：Node.js 22+、`pnpm 9.15+`、Rust `1.98.0`（见 `rust-toolchain.toml`）。

```bash
# 安装前端依赖
pnpm install --frozen-lockfile

# 前端类型检查与生产构建
pnpm --filter @voltip/desktop typecheck
pnpm --filter @voltip/desktop build

# 打包当前平台 Release 安装包（Windows NSIS / macOS DMG）
pnpm --filter @voltip/desktop tauri build --ci
```

---

## 致谢与开源协议

本项目基于开源项目 [**Voltip**](https://github.com/sunerpy/voltip) 深度精简与重新设计界面，遵循原项目的 **GNU Affero General Public License v3.0 or later（AGPL-3.0-or-later）** 协议开源。完整协议文本见 [LICENSE](./LICENSE)。
