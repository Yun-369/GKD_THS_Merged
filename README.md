# GKD_THS_Merged

将 [Adpro-Team/GKD_THS_List](https://github.com/Adpro-Team/GKD_THS_List) 收录的全部 7 个第三方 GKD 订阅整合并深度去重为**单个可直接导入的 GKD 订阅链接**，并每日通过 GitHub Actions 自动同步上游更新。

## 订阅导入链接

在 GKD App 中点击「订阅」->「+」->「导入订阅」，任选以下任一链接即可（内置 `checkUpdateUrl` 会自动检查版本更新）：

- **GitHub Raw 源**（直连 GitHub）：
  ```text
  https://raw.githubusercontent.com/Yun-369/GKD_THS_Merged/main/dist/gkd.json5
  ```
- **jsDelivr CDN 源**（国内推荐）：
  ```text
  https://cdn.jsdelivr.net/gh/Yun-369/GKD_THS_Merged@main/dist/gkd.json5
  ```
- **Fastly jsDelivr 备用源**（国内备用）：
  ```text
  https://fastly.jsdelivr.net/gh/Yun-369/GKD_THS_Merged@main/dist/gkd.json5
  ```

## 去重与合并策略

1. **源优先级**：优先保留仍在维护（`active: true`）的订阅规则，其次补充已停更（`active: false`）订阅独有的应用与规则（优先级：`Mrlc` -> `甘霖` -> `梦念逍遥` -> `奥怪` -> `AIsouler` -> `九千院` -> `Adpro`）。
2. **统一 14 个标准分类（默认全部启用）**：清理不同作者的重复分类，统一映射为 `开屏广告`、`青少年模式`、`更新提示`、`评价提示`、`通知提示`、`权限提示`、`定位提示`、`局部广告`、`全屏广告`、`分段广告`、`综合广告`、`功能类`、`其他`、`未分类`，且全部 14 个分类、全部全局规则与应用规则默认均开启（可在 GKD「类别」中按需单独关闭如 `功能类` 等分类）；严格保持规则组名以分类名开头（仅同名冲突时在末尾附加 `(来源)`）。
3. **全局规则（globalGroups）去重**：相同或等价的全局规则只保留一份，并合并各来源的 `apps` 禁用名单（任一来源禁用即保持禁用）。
4. **应用规则（apps / groups / rules）深度去重**：
   - 按 `app.id` 聚合所有应用规则。
   - **独立规则**：基于规范化后的选择器（去除引号外多余空白）、`activityIds`（展开 `.Activity` 缩写）、`excludeActivityIds`、`fastQuery`、`matchRoot`、`action`、`position`、`swipeArg`、`versionCode/Names` 生成规范签名，逐条去除跨源/同源重复规则；空规则组自动剔除。
   - **链式规则组**（含 `preKeys` / `actionMaximumKey` / `actionCdKey` / `scopeKeys`）：以完整规则依赖图签名判定，自动丢弃重复或被包含的子集规则组，同时完整保留 `key` 引用关系。

## 致谢与协议

本仓库规则内容均整合自 [Adpro-Team/GKD_THS_List](https://github.com/Adpro-Team/GKD_THS_List) 所收录的以下订阅项目：

- `Mrlc的GKD订阅` (`mrlctate/gkd-mrlc`)
- `甘霖的GKD订阅` (`ganlinte/GKD-subscription`)
- `梦念逍遥の订阅` (`MengNianxiaoyao/gkd-subscription`)
- `奥怪的GKD订阅` (`aoguai/subscription`)
- `AIsouler的GKD订阅` (`AIsouler/GKD_subscription`)
- `九千院的GKD订阅` (`jiuqianyuan/GKD_subscription`)
- `AdproのGKD订阅` (`Adpro-Team/GKD_subscription`)

遵循原名录仓库相同的 **CC BY-NC-SA 4.0** 协议（署名-非商业性使用-相同方式共享 4.0）。
