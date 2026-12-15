# 发布标识与许可证策略

本文档记录 Electron 应用标识（`appId`）和项目许可证的约定，供后续发布与升级评估参考。

## 应用标识

- 正式 `appId`：`com.bugji.fontgenerate`
- 旧标识：`com.example.font-generate`（示例标识，已停止用于新构建）
- `productName`：`Font Generate`（保持不变）

### 兼容性处理

- **Windows（NSIS）**：electron-builder 默认根据 `appId` 推导卸载注册表键和升级识别 GUID。为避免已安装旧版本的用户被识别为全新应用，`build.nsis.guid` 显式固定为旧 `appId` 推导出的 `3ebbf0d6-52b0-5978-9972-f54d6fe0be35`，后续不得随意修改。
- **用户数据**：Electron 默认的 `userData` 目录由 `productName` / 应用名称决定，而非 `appId`；本次变更保持 `productName` 不变，因此工作区自动保存、窗口状态和字体缓存路径不受影响。
- **macOS**：`appId` 对应 `CFBundleIdentifier`。本次调整为正式标识后保持稳定；后续版本沿用同一标识。
- **Linux**：沿用同一 `appId` 生成桌面集成信息。

### 变更原则

`appId` 是发布身份的一部分，确定后应保持稳定。若未来确需变更，必须先评估各平台升级、安装路径、卸载、快捷方式和用户数据兼容性，并提供迁移或兼容方案后再修改。

## 许可证

- 项目采用 MIT License，仓库根目录的 `LICENSE`、`package.json` 的 `license` 字段以及各 README 的许可证声明保持一致。
- `LICENSE` 已加入 electron-builder 的 `files` 列表，随安装包一起分发。
