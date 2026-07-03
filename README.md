# 桌宠

一个本地 Windows 桌宠应用，使用 Electron + Vue 实现。应用不需要自建服务器，图片、设置和生成资源都保存在本机。

## 功能

- 支持多个桌宠同时在桌面移动
- 每个桌宠可单独设置大小、透明度、显示、隐藏、删除
- 每个桌宠有 4 个标准动作：正面站立、侧面走路、弓腰拉伸、睡觉
- 支持 AI 根据用户照片生成桌宠动作
- 支持一次生成 2x2 四宫格动作表，并自动裁切成 4 个动作图
- 支持单个动作预览、保存、重新生成
- 支持拖拽上传图片
- 支持每个桌宠单独设置定时对话提醒
- 支持本地兜底大头贴桌宠

## 安装和启动

```bash
npm install
npm run dev
```

构建前端：

```bash
npm run build
```

打包 Windows 安装包：

```bash
npm run dist:win
```

## macOS 打包

macOS 包需要在 Mac 电脑或 GitHub Actions 的 macOS 环境中生成。

在 Mac 上执行：

```bash
npm ci
npm run dist:mac
```

生成结果在：

```text
release
```

会生成 macOS Apple Silicon（arm64）的 `.dmg`。

## GitHub Actions 自动打包

仓库已包含：

```text
.github/workflows/build-desktop.yml
```

推送到 `main` 或 `master` 后会自动构建：

- Windows：生成 `.exe`
- macOS：生成 Apple Silicon（arm64）的 `.dmg`

也可以在 GitHub 页面手动执行：

```text
Actions -> Build Desktop Apps -> Run workflow
```

构建完成后，在该 workflow run 的 `Artifacts` 里下载：

- `windows-release`
- `macos-release`

macOS 包目前未做 Apple Developer 签名和公证，别人电脑第一次打开时可能需要在“系统设置 -> 隐私与安全性”里允许打开。

## API 接入

在控制台左侧的“生成设置”里填写：

- 接口地址
- API Key
- 图片模型
- 图片质量
- 图片尺寸

### OpenAI 官方接口

接口地址填写：

```text
https://api.openai.com/v1
```

API Key 填写你的 OpenAI Key。填写后点击“刷新”，应用会从 `/models` 获取可用图片模型。

### 中转站接口

如果使用中转站，接口地址通常填写中转站提供的 `/v1` 地址，例如：

```text
https://example.com/v1
```

API Key 填写中转站提供的 Key。不同中转站支持的模型名称可能不同，建议先点击“测试接口”和“刷新”确认模型可见。

## 常见问题

### 接口测试失败

检查：

- API Key 是否正确
- 接口地址是否包含 `/v1`
- 中转站是否支持 `/models`
- 当前账号是否有图片模型权限

### 生成失败：额度不足

官方 OpenAI 可能返回额度不足、账单上限、硬限制等错误。需要充值、提高预算上限，或更换可用 Key。

### 模型不可用

点击“刷新”获取当前接口可见的图片模型。中转站可能只开放部分模型。

### 四个动作生成在一张图里

这是当前推荐方案。应用会要求 AI 生成 2x2 四宫格动作表，然后本地按四等分裁切：

- 左上：正面站立
- 右上：侧面走路
- 左下：弓腰拉伸
- 右下：睡觉

如果某个动作裁切效果不理想，可以在桌宠设置弹窗里单独重新生成该动作。

## 本地数据位置

数据保存在：

```text
%APPDATA%/zhuochong
```

主要包含：

- `settings.json`：接口和全局设置
- `pets/pets.json`：桌宠列表和每个桌宠的配置
- `pets/<宠物ID>/`：AI 生成动作图、四宫格动作表

## 说明

应用本身不提供服务器。AI 生成会直接从你的本机调用你填写的 OpenAI 或中转站接口。
